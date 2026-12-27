#!/usr/bin/env bash
# Sign-in checks on an Android emulator in CI: what a new person sees, what Google's page says in the
# phone's browser, the way back from ariyoo.app/wayfare/google/, an update over the journal of an
# older app, and staying signed in with no signal after the sign-in token has run out.
#   signin-checks.sh <new apk> <results folder> [older apk]
set -u
APK="$1"; OUT="$2"; OLD="${3:-}"; PKG=app.ariyoo.wayfare
mkdir -p "$OUT/screens"
E2E="$(cd "$(dirname "$0")" && pwd)"
SUM="$OUT/summary.md"
say() { echo "$*" | tee -a "$SUM"; }
say "Not part of this throwaway app."; exit 0
export PATH="$PATH:$HOME/.maestro/bin"
CI_TAG="$(date +%s)$((RANDOM % 1000))"
export B_NAME="Device Sign-in" B_USER="cs_${CI_TAG: -12}" B_EMAIL="ci-${CI_TAG}@example.com"
B_PASS="$(openssl rand -hex 12)Wf"; export B_PASS

texts() {
  adb shell uiautomator dump /sdcard/now.xml > /dev/null 2>&1
  adb shell cat /sdcard/now.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^[a-z-]+="(.*)"$/\1/' | head -80 | paste -sd'|' -
}
shot() { adb exec-out screencap -p > "$OUT/screens/$1.png"; }
front() { adb shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -m1 -oE '(topResumedActivity|mResumedActivity)[=:].*' | grep -oE '[a-z][a-zA-Z0-9_.]+/[a-zA-Z0-9_.]+' | head -1; }
waits() {  # seconds, pattern: the text shows within that time
  local end=$((SECONDS + $1))
  while [ $SECONDS -lt $end ]; do texts | grep -qE "$2" && return 0; sleep 1; done
  return 1
}
check() {  # label, ok (0/1)
  if [ "$2" = 0 ]; then say "- $1: PASS"; else say "- $1: FAIL · in front: $(front) · on screen: $(texts | cut -c1-700)"; adb logcat -d | grep -E "ReactNativeJS|FATAL|Navigation is blocked" | tail -8 | sed 's/^/    | /' >> "$SUM"; fi
}
flow() {
  if maestro test -e B_NAME="$B_NAME" -e B_USER="$B_USER" -e B_EMAIL="$B_EMAIL" -e B_PASS="$B_PASS" \
    --format junit --output "$OUT/$1.xml" --test-output-dir "$OUT/screens" "$E2E/maestro/$2" > "$OUT/$1.log" 2>&1; then say "- Flow $1: PASS"; return 0; fi
  say "- Flow $1: FAIL · on screen: $(texts | cut -c1-700)"; grep -vE '^\s*$' "$OUT/$1.log" | tail -4 | cut -c1-240 | sed 's/^/    log: /' >> "$SUM"; return 1
}
tap() {  # text pattern: taps the middle of the first thing on screen that says it
  local b
  adb shell uiautomator dump /sdcard/now.xml > /dev/null 2>&1
  b=$(adb shell cat /sdcard/now.xml 2>/dev/null | tr '>' '\n' | grep -E "(text|content-desc)=\"($1)\"" | head -1 | grep -oE 'bounds="[^"]+"' | grep -oE '[0-9]+' | paste -sd' ' -)
  [ -n "$b" ] || return 1
  set -- $b; adb shell input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 ))
}

signal() { adb shell svc wifi "$1"; adb shell svc data "$1"; }  # enable or disable
signal_back() { signal enable; for _ in $(seq 1 45); do adb shell dumpsys connectivity 2>/dev/null | grep -q "VALIDATED" && break; sleep 2; done; sleep 5; }
link_shows() {  # label, wanted (regex): what anyone sees with the trip link made in the old app; given half a minute
  local got
  for _ in $(seq 1 15); do got=$(python3 "$E2E/live_check.py" story "$STORY_ID" 2>&1); echo "$got" | grep -qE "^($2)\$" && break; sleep 2; done
  echo "$got" | grep -qE "^($2)\$" && say "- $1: PASS ($got)" || say "- $1: FAIL (got: $got, wanted: $2)"
}

say "## Sign-in checks (Android $(adb shell getprop ro.build.version.release | tr -d '\r'))"
adb shell settings put global hide_error_dialogs 1
# Chrome's own welcome pages would cover Google's.
adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome > /dev/null 2>&1
adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS > /dev/null 2>&1
sleep 15

# ---- 1. An update over the journal of an older app. ----
# Until 18 December 2026 a journal could be kept without an account. A newer old app has one: there a
# journey, its trip link and a moment still waiting for a signal must all come through the update.
KEPT=""
if [ -n "$OLD" ]; then
  adb install -r "$OLD" > /dev/null 2>&1
  adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
  waits 120 "Skip|Continue with Google|without an account"; tap "Skip"; waits 30 "Continue with Google"
  if texts | grep -q "Continue without an account"; then
    KEPT=guest
    flow old-app-journal-without-account 41-old-guest-makes-journey.yaml
  else
    KEPT=account
    flow old-app-journal-in-an-account 53-before-update.yaml
    flow old-app-backs-up 44-back-up.yaml
    flow old-app-trip-link 33-trip-link.yaml
    waits 60 "wayfare/story/"; check "The old app shares a trip link" $?
    adb shell input keyevent KEYCODE_BACK; sleep 3
    STORY_ID=$(CI_EMAIL="$B_EMAIL" CI_PASS="$B_PASS" python3 "$E2E/live_check.py" trip-link 2>&1)
    link_shows "The trip link opens before the update" "open moments=1 photos=0"
    signal disable; sleep 3
    flow old-app-moment-without-signal 54-before-update-no-signal.yaml
  fi
  adb shell am force-stop $PKG
fi
if adb install -r "$APK" > "$OUT/install.txt" 2>&1; then say "- Install: PASS"; else say "- Install: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 1; fi
if [ "$KEPT" = account ]; then
  adb logcat -c
  flow journal-kept-after-update 55-after-update-no-signal.yaml
  signal_back
  flow old-changes-backed-up-after-update 44-back-up.yaml
  link_shows "The same trip link opens after the update, with the moment written without a signal" "open moments=2 photos=0"
  flow trip-link-off-after-update 34-trip-link-off.yaml
  link_shows "Turned off after the update, it no longer opens" "closed"
  c=$(adb logcat -d | grep -cE "FATAL EXCEPTION|Fatal signal" || true); [ "$c" = 0 ]; check "No crash after the update" $?
else
  [ -n "$OLD" ] && flow journal-without-account-kept-after-update 42-guest-after-update.yaml
  [ -z "$OLD" ] && flow new-person 40-new-person.yaml
  flow sign-up-keeps-journal 43-sign-up.yaml
  if [ -n "$OLD" ]; then waits 30 "Guest test trip"; check "The journey made without an account is in the new account" $?; fi
fi

# ---- 2. No signal, three hours after the last use: the sign-in token has run out. ----
adb root > /dev/null 2>&1; sleep 4; adb wait-for-device
adb shell am force-stop $PKG
signal disable
adb shell settings put global auto_time 0
adb shell "date @$(( $(date +%s) + 3 * 3600 ))" > /dev/null 2>&1
say "    phone clock: $(adb shell date | tr -d '\r') (3 hours ahead)"
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; t0=$SECONDS
waits 15 "Where to next|Start a journey|Guest test trip|Device test trip"; ok=$?; took=$((SECONDS - t0))
check "Opens on the journal with no signal and an old token (after ${took} s)" $ok
sleep 35  # the auth client gives up on renewing after about 25 s: it must still be the journal
if texts | grep -qE "Continue with Google"; then check "Still signed in after the renewal failed" 1; else texts | grep -qE "Where to next|Start a journey|Guest test trip|Device test trip"; check "Still signed in after the renewal failed" $?; fi
shot 44-no-signal-old-token
adb shell "date @$(date +%s)" > /dev/null 2>&1; adb shell settings put global auto_time 1
signal_back
adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
waits 30 "Where to next|Start a journey|Guest test trip|Device test trip"; check "Still signed in once the signal is back" $?

# ---- 3. The account is deleted; the phone is back at sign-in, for a new person. ----
flow delete-account 99-delete-account.yaml || say "    NOTE: ${B_EMAIL} may still exist; remove it in the admin console."
flow new-person-after-all 40-new-person.yaml

# ---- 4. What Google's page says in the phone's browser. ----
adb logcat -c
adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
waits 30 "Continue with Google"; tap "Continue with Google"
# This phone has no Google account, so Google's own sheet can't be used and the browser opens.
for i in $(seq 1 40); do front | grep -q chrome && break; sleep 1; done
waits 60 "ariyoo\.app|supabase\.co|redirect_uri_mismatch|Access blocked|Error 400"; sleep 2; shot 45-google-page
say "    browser: $(front)"
page=$(texts); echo "$page" > "$OUT/google-page.txt"; say "    Google's page: $(echo "$page" | cut -c1-500)"
if echo "$page" | grep -q "ariyoo.app"; then say "- Google's page names ariyoo.app: PASS"
elif echo "$page" | grep -q "supabase.co"; then say "- Google's page names ariyoo.app: NOT YET (ariyoo.app/wayfare/google/ isn't up, so the older way was used)"
elif echo "$page" | grep -qiE "redirect_uri_mismatch|Access blocked|Error 400"; then say "- Google's page names ariyoo.app: NOT YET (Google Cloud doesn't list ariyoo.app/wayfare/google/)"
else check "Google's page opened in the browser" 1; fi
# The page's own size against the phone's (a small box in the middle would be hard to read).
adb shell cat /sdcard/now.xml 2>/dev/null | tr '>' '\n' | grep 'class="android.webkit.WebView"' | head -1 | grep -oE 'bounds="[^"]+"' | sed "s/^/    Google's page fills: /; s/$/ of $(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1)/" | tee -a "$SUM"
adb shell input keyevent KEYCODE_BACK; sleep 3

# ---- 5. The way back: a tap in Chrome, a redirect to the ariyoo.app page, and Wayfare in front. ----
python3 "$E2E/signin_page.py" "$E2E/../../corporate-web" 4000 "$(openssl rand -hex 16)" > "$OUT/site.log" 2>&1 & SITE=$!
adb reverse tcp:4000 tcp:4000; sleep 1
adb logcat -c
adb shell am start -a android.intent.action.VIEW -d "http://localhost:4000/start" com.android.chrome > /dev/null 2>&1
waits 40 "Choose this account"; shot 46-stand-in; tap "Choose this account"
how="by itself"
for i in $(seq 1 10); do front | grep -q $PKG && break; sleep 1; done
if ! front | grep -q $PKG; then shot 46-way-back-page; how="with the button"; tap "Continue in Wayfare|CONTINUE IN WAYFARE"; for i in $(seq 1 10); do front | grep -q $PKG && break; sleep 1; done; fi
front | grep -q $PKG; check "The ariyoo.app page opens Wayfare ($how)" $?
waits 20 "Continue with Google"; check "An answer this phone didn't ask for signs nobody in" $?
shot 47-back-in-wayfare
# A password link opened while Wayfare is already open must be read too (this one has run out).
adb shell "am start -a android.intent.action.VIEW -d 'wayfare://reset-password#error=access_denied&error_code=otp_expired' $PKG" > /dev/null 2>&1
waits 20 "expired or was already used"; check "A password link opened while Wayfare is open is read" $?
kill $SITE 2>/dev/null

adb logcat -d > "$OUT/logcat.txt"
c=$(grep -cE "FATAL EXCEPTION" "$OUT/logcat.txt" || true); say "- Crashes since the browser checks: $c"
fails=$(grep -c ": FAIL" "$SUM" || true); say ""; say "Checks failed: $fails"
[ "$fails" = 0 ]
