#!/usr/bin/env bash
# Runs on a Mac in CI (.github/workflows/wayfare-ios-check.yml): installs the real app on an iPhone simulator, built to talk
# to a stand-in for Supabase (ios/fake-supabase.mjs), goes through the screens the way a new traveller and a reviewer from
# Apple do, and looks for crashes. Writes summary.md; a line with FAIL fails the run.
#
#   bash e2e/ios-checks.sh Wayfare.app results-folder
#   DEVICE="iPhone 17 Pro Max" bash e2e/ios-checks.sh Wayfare.app results-folder
set -u
APP="$1"; OUT="$2"; PKG=app.ariyoo.wayfare; DEVICE="${DEVICE:-iPhone 17}"
E2E="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/screens"
OUT="$(cd "$OUT" && pwd)"
SUM="$OUT/summary.md"; : > "$SUM"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=1
# These machines are sometimes slow to start the part of Maestro that taps (it gives up after two minutes otherwise).
export MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
CRASHES="$HOME/Library/Logs/DiagnosticReports"; mkdir -p "$CRASHES"
touch "$OUT/start"

node "$E2E/ios/fake-supabase.mjs" 4020 "$OUT" > "$OUT/fake-supabase.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT

# What Apple's upload check and the widget need inside the app.
if [ -d "$APP/PlugIns" ] && ls "$APP/PlugIns" | grep -q appex; then say "- The widget is inside the app: PASS"; else say "- The widget is inside the app: FAIL"; fi
if [ -f "$APP/PrivacyInfo.xcprivacy" ]; then say "- The privacy manifest is inside the app: PASS"; else say "- The privacy manifest is inside the app: FAIL"; fi

# The newest iOS that has this iPhone.
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    version = re.search(r"iOS-([\d-]+)$", runtime)
    found += [([int(n) for n in version[1].split("-")], d["udid"]) for d in devices if version and d["name"] == sys.argv[1]]
print(max(found)[1] if found else "")' "$DEVICE")
[ -n "$UDID" ] || { say "- There is no $DEVICE on this machine: FAIL"; exit 0; }
xcrun simctl boot "$UDID" 2>/dev/null; xcrun simctl bootstatus "$UDID" -b > /dev/null
# Links into the app open without iOS asking first, and the clock always says 9:41.
xcrun simctl spawn "$UDID" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->wayfare" -string "$PKG"
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
say "## Wayfare on $DEVICE, iOS $(xcrun simctl getenv "$UDID" SIMULATOR_RUNTIME_VERSION)"
if xcrun simctl install "$UDID" "$APP" 2> "$OUT/install.txt"; then say "- Installs: PASS"; else say "- Installs: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 0; fi

picture() { xcrun simctl io "$UDID" screenshot "$OUT/screens/$1.png" > /dev/null 2>&1; }
crashed() {  # after what: says so when the app (or its widget) left a crash report since the last look
  sleep 1
  local new; new=$(find "$CRASHES" \( -name 'Wayfare*.ips' -o -name 'ExpoWidgets*.ips' \) -newer "$OUT/start" 2>/dev/null | head -1)
  touch "$OUT/start"
  [ -n "$new" ] || return 1
  cp "$new" "$OUT/"
  say "- $(basename "$new" | sed 's/-20.*//') closed by itself ($1): FAIL"
  python3 - "$new" <<'PY' | tee -a "$SUM"
import json, sys
head, _, body = open(sys.argv[1]).read().partition('\n')
report = json.loads(body)
print('    |', report.get('exception', {}).get('type'), report.get('termination', {}).get('indicator', ''), str(report.get('asi', ''))[:400])
images = report.get('usedImages', [])
thread = next((t for t in report.get('threads', []) if t.get('triggered')), {})
for frame in thread.get('frames', [])[:10]:
    print('    |', images[frame['imageIndex']].get('name', '?') if images else '?', frame.get('symbol', frame.get('imageOffset')))
PY
}
tap() {  # name, file: runs one file of taps; once more when Maestro itself did not start (nothing was tapped then)
  local try
  for try in 1 2; do
    maestro --device "$UDID" test --format junit --output "$OUT/$1.xml" --test-output-dir "$OUT/screens" "$2" > "$OUT/$1.log" 2>&1 && return 0
    grep -qE "driver not ready|IOSDriverTimeoutException" "$OUT/$1.log" || return 1
  done
  return 1
}
flow() {  # what it shows, file (in e2e/ios)
  local name="$2"
  if tap "$name" "$E2E/ios/$name.yaml"; then
    say "- $1: PASS"; crashed "$1"; return 0
  fi
  say "- $1: FAIL"
  grep -E '\[Failed\]|FAILED|Assertion|not found|not visible' "$OUT/$name.log" | head -4 | cut -c1-240 | sed 's/^/    /' >> "$SUM"
  picture "FAILED-$name"
  maestro --device "$UDID" hierarchy 2>/dev/null | grep -oE '"(accessibilityText|text)" *: *"[^"]+"' | sed -E 's/.*: *"(.*)"/\1/' | awk '!seen[$0]++' | head -50 | paste -sd'|' - | cut -c1-900 | sed 's/^/    on screen: /' >> "$SUM"
  crashed "$1"
  return 1
}
sent() { grep -c "\"call\":\"$1\"" "$OUT/requests.jsonl" 2>/dev/null; }

# A cold start, without anything that taps in between.
xcrun simctl launch "$UDID" "$PKG" > "$OUT/launch.txt" 2>&1; sleep 12; picture 00-first-start
if xcrun simctl spawn "$UDID" launchctl list | grep -q "$PKG"; then say "- Opens and stays open: PASS"; else say "- Opens and stays open: FAIL"; fi
crashed "first start"

flow "Welcome, with Apple's button beside Google's" 01-welcome
flow "Sign in with email" 02-sign-in
flow "Start a journey" 03-journey
flow "Write a moment, keyboard open" 04-moment
flow "Add an expense, keyboard open" 05-expense

# A walk in Bengaluru while the route records.
xcrun simctl privacy "$UDID" grant location "$PKG"
xcrun simctl location "$UDID" start --speed=6 --interval=1 12.9716,77.5946 12.9790,77.5990 12.9850,77.6050 > /dev/null 2>&1
if flow "Record a route" 06-route; then
  sleep 15; picture 06-dynamic-island
  flow "The recording goes on in the background, and stops when asked" 07-route-stop
fi
xcrun simctl location "$UDID" clear > /dev/null 2>&1

flow "Settings, dark and light" 08-settings
flow "Delete the account" 09-delete-account
n=$(sent "POST /rest/v1/rpc/delete_my_account")
if [ "$n" = 1 ]; then say "- The account was deleted once: PASS"; else say "- The account was deleted once: FAIL (the server got $n)"; fi
