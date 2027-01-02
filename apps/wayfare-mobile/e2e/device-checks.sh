#!/usr/bin/env bash
# Runs on an Android emulator in CI: install the real APK, scripted flows (Maestro), keyboard
# geometry, cold start, Google's monkey stress test, crash/ANR scan, memory. Writes summary.md.
# CHECKS=live-end runs only the checks that move the phone's clock: a live link that runs out by itself, and
# the clock set back by hand (plus sign-up and delete);
# CHECKS=live-away only the one that ends while the app is off the screen;
# CHECKS=dead-line only the connection that dies without a word, twice (DEAD_WAIT: how many seconds it may take);
# CHECKS=dead-line-away only the one that dies while the app is off the screen;
# CHECKS=dead-line-ways-out what helps a version without the second line: closing the app, flight mode on and off;
# CHECKS=clock-route only a route that is being recorded while the phone's clock is set back by hand;
# CHECKS=allowance only a long route without a charger: what it uses of the time Android 16 allows (DEAD_WAIT: seconds without signal);
# CHECKS=rows only the rows of labels inside a panel: the days of a moment, kinds of expense, labels of a note;
# CHECKS=leaving only pages left on purpose while they hold something unsaved: Cancel, a moment deleted, a journey deleted;
# CHECKS=open-route only the Route page of a journey with a route, opened from a closed app again and again (DEAD_WAIT: rounds of six);
# CHECKS=ended only a route and a live link that go on after Android has ended the app off the screen, twice;
# CHECKS=widgets only the home-screen widgets, added and updated while the app isn't running (no account, about 10 minutes);
# CHECKS=typing only words typed quickly, again and again: into boxes on a page, in panels and in a question;
#   CHECKS=typing-busy only in a panel on a phone that has other work to do, a hundred times (about 40 minutes);
# CHECKS=permission only Android's question for the location, answered with "Approximate" and "Only this time", and taken back;
# CHECKS=first-time only Android's questions at somebody's first voice note, first photo and first reminder, with a no and a yes.
# CHECKS=photos only photos chosen in Android's own picker, the camera on Android 7 to 9, a photo shared without its type, a big clip made smaller and played;
# CHECKS=shortcuts only what opens Wayfare from outside: shortcuts, widget buttons, shares and notifications, fresh ones and used ones (about 10 minutes);
# CHECKS=moment-box only a journey without an end date, a moment with a photo, a clip, money, a place and a voice note, and a cover that is moved
#   (DEAD_WAIT: size of the text and the screen, as for large-text);
# CHECKS=sorting only photos of several times that become several moments: moved by a tap and with a finger, added to, kept after a restart;
# CHECKS=long-voice only a voice note that is longer than the screen stays on, and one during which the app is left and ended.
# CHECKS=pocket only a route and a live link with the phone in a pocket: no charger, screen off, Android asleep, Battery Saver;
# CHECKS=new-version only the line "A new version is ready. Restart" (about 20 minutes): needs a build made with test_updates, and
#   as the third argument the folder with the updates it is offered; CHECKS=new-version-wait the same with launch_wait;
# CHECKS=text-size only the phone's text and display size changed while Wayfare is open, on the sign-in page, again and again (no account;
#   DEAD_WAIT: how many times); CHECKS=text-size-journeys the same on Journeys, signed in;
# CHECKS=two-accounts only two accounts on one phone (about 15 minutes; the server allows five test accounts at a time, this takes two);
# CHECKS=introduction only the first pages, turned by several kinds of finger (no account, about 5 minutes);
# CHECKS=large-text only everyday things on a small phone with very large text (DEAD_WAIT: the size, 2.0 if left out; also with a screen, 1.0@720x1280).
# TIME_ZONE=Asia/Kolkata with the phone's clock there: between 18:30 and midnight UTC its day is already the next one.
# UPDATE=01a2b576 (the first signs of an update's number) with an app that asks for updates, as the one from Google Play
# does: it first gets that update over the air, and everything after that is checked with the update's code.
set -u
# Two helpers with one name: the second takes over, and what was written for the first stops the whole check half-way.
twice=$(grep -oE '^ *[a-z_]+\(\)' "$0" | tr -d ' ' | sort | uniq -d); [ -z "$twice" ] || { echo "Two helpers are called $twice"; exit 1; }
CHECKS="${CHECKS:-all}"
APK="$1"; OUT="$2"; UPDATES="${3:-}"; PKG=app.ariyoo.wayfare
mkdir -p "$OUT/screens"
E2E="$(cd "$(dirname "$0")" && pwd)"
SUM="$OUT/summary.md"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin"

say "## Device checks ($(adb shell getprop ro.build.version.release | tr -d '\r') / API $(adb shell getprop ro.build.version.sdk | tr -d '\r'), $(adb shell wm size | tr -d '\r'))"
say "- Memory the phone allows one app: $(adb shell getprop dalvik.vm.heapgrowthlimit | tr -d '\r'), at most $(adb shell getprop dalvik.vm.heapsize | tr -d '\r')"
# The emulator's own home app sometimes freezes on slow CI machines and its "isn't responding"
# pop-up covers the screen. Hide those system pop-ups (app crashes are still caught in logcat) and
# give the phone a moment to settle after boot.
adb shell settings put global hide_error_dialogs 1
sleep 20
if [ -n "${TIME_ZONE:-}" ]; then
  adb shell settings put global auto_time_zone 0; adb shell service call alarm 3 s16 "$TIME_ZONE" > /dev/null 2>&1; sleep 2
  if [ "$(adb shell getprop persist.sys.timezone | tr -d '\r')" = "$TIME_ZONE" ]; then say "- The phone's clock is in $TIME_ZONE: PASS ($(adb shell date '+%F %R' | tr -d '\r') there)"; else say "- The phone's clock is in $TIME_ZONE: FAIL"; fi
fi
adb logcat -c
if adb install -r "$APK" > "$OUT/install.txt" 2>&1; then say "- Install: PASS"; else say "- Install: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 0; fi
# Android now and then refuses a call to the diary, and the app makes it again (src/lib/refusedCall.ts). Counted
# for the whole run; the log is taken up again after the phone's connection to this computer has restarted.
# So is a fault that Android doesn't call a crash: React Native ends everything inside the app, and the screen stays blank.
( while :; do adb wait-for-device; adb logcat -v time -T 1 -e 'asked again|handleHostException'; sleep 1; done >> "$OUT/asked-again.txt" 2> /dev/null ) & ASKED_PID=$!
# What still runs beside the check would keep the test machine busy until its time is up, long after the check stopped.
trap 'for beside in $(jobs -p); do kill "$beside" $(pgrep -P "$beside") 2>/dev/null; done' EXIT
went_blank() { grep -aoE 'handleHostException\(message = ".*"\)' "$1" | grep -v "broken on purpose" | sed -E 's/^handleHostException\(message = "(.*)"\)$/\1/' | sort | uniq -c | sed -E 's/^ *([0-9]+) (.*)$/\1 x \2/' | paste -sd';' -; }
asked_again() {
  say "- Calls to the diary that Android refused and the app made again: $(grep -a "asked again" "$OUT/asked-again.txt" | sort -u | grep -c .)"
  local blank; blank=$(went_blank "$OUT/asked-again.txt")
  if [ -z "$blank" ]; then say "- The app never went blank (React Native ended inside it): PASS"; else say "- The app went blank (React Native ended inside it): FAIL ($blank)"; fi
}

phone_here() {  # the virtual phone itself can switch off; "adb logcat" then waits for it until the run's time is up
  [ "$(timeout 20 adb get-state 2>/dev/null | tr -d '\r')" = device ] && return
  say "- The virtual phone switched itself off, so nothing after this was checked. Run it again: FAIL"
  say "    NOTE: ${CI_EMAIL:-the test account} may still exist; remove it in the admin console."
  kill "${GPS_PID:-}" 2>/dev/null; exit 1
}
crashlog() {  # after a failed step: why the app died or misbehaved (native crash, JS error), from logcat
  phone_here
  adb logcat -d > "$OUT/logcat-$1.txt" 2>/dev/null
  if grep -qE "FATAL EXCEPTION|ReactNativeJS.*(Error|Exception)|AndroidRuntime: Process: $PKG|Force finishing activity $PKG|Process $PKG.*has died" "$OUT/logcat-$1.txt"; then
    grep -B2 -A14 -E "FATAL EXCEPTION|ReactNativeJS.*(Error|Exception)" "$OUT/logcat-$1.txt" | head -50 | sed 's/^/    | /' | tee -a "$SUM" > /dev/null
    grep -E "Process $PKG.*has died|Force finishing activity $PKG" "$OUT/logcat-$1.txt" | tail -3 | sed 's/^/    | /' | tee -a "$SUM" > /dev/null
    # No Java crash? Then say what closed it: a native crash, the system, or the app finishing itself.
    grep -B40 -m1 "Force finishing activity $PKG" "$OUT/logcat-$1.txt" \
      | grep -E "Fatal signal|libc|DEBUG|ActivityTaskManager|ActivityManager|ReactNativeJS|BiometricPrompt|KeyguardManager|$PKG" \
      | grep -v "Force finishing" | tail -15 | sed 's/^/    | before: /' | tee -a "$SUM" > /dev/null
  elif grep -qa "handleHostException" "$OUT/logcat-$1.txt"; then
    say "    | The app went blank: React Native ended inside it ($(went_blank "$OUT/logcat-$1.txt"))"
  else
    say "    (no crash in logcat)"
  fi
  adb logcat -c
}

# Cold start: three launches from scratch.
times=""
for i in 1 2 3; do
  adb shell am force-stop $PKG; sleep 2
  t=$(adb shell am start -W -n $PKG/.MainActivity 2>/dev/null | tr -d '\r' | awk -F': ' '/TotalTime/ {print $2}')
  times="$times ${t:-?}"; sleep 6
done
say "- Cold start (ms, 3 launches):$times"
crashlog cold-start

updates() {  # now: the code the app's last start ran; has <number>: is that update on the phone, complete
  local at f; at=$(mktemp -d)
  for f in updates.db updates.db-wal updates.db-shm; do adb pull "/data/data/$PKG/databases/$f" "$at/" > /dev/null 2>&1; done
  unzip -p "$APK" assets/app.manifest > "$at/installed.json" 2> /dev/null
  python3 - "$at/updates.db" "$@" <<'PY'
import json, os, sqlite3, sys, time
READY = 1  # expo-updates, db/Converters.kt
try: installed = json.load(open(os.path.join(os.path.dirname(sys.argv[1]), 'installed.json')))['id'].replace('-', '').lower()
except (OSError, ValueError, KeyError): installed = '?'
try: rows = sqlite3.connect(sys.argv[1]).execute('SELECT lower(hex(id)), status, last_accessed FROM updates ORDER BY last_accessed DESC').fetchall()
except sqlite3.Error: rows = []
if sys.argv[2] == 'has': print('yes' if any(number.startswith(sys.argv[3]) and status == READY for number, status, _ in rows) else 'no')
elif not rows: print('unknown')
else: print('as installed' if rows[0][0] == installed else f'update {rows[0][0][:8]}', time.strftime('(started %H:%M:%S)', time.localtime(rows[0][2] / 1000)))
PY
  rm -rf "$at"
}
if [ -n "${UPDATE:-}" ]; then
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  say "    Installed, it runs this code: $(updates now)"
  for i in $(seq 1 40); do [ "$(updates has "$UPDATE")" = yes ] && break; sleep 6; done
  sleep 5; adb shell am force-stop $PKG; sleep 2; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 15
  now=$(updates now)
  case "$now" in "update $UPDATE"*) say "- The update came over the air and runs: PASS ($now)";; *) say "- The update came over the air and runs: FAIL ($now)";; esac
fi

# A finger, point by point. "input swipe" (Maestro's swipes too) can't stand in for one: it waits for the app after every
# step, and on a busy phone it lifts the finger far from where it last was, and nothing moves.
# Android 9 has no "input motionevent": there the finger comes through the virtual phone's own touch screen.
# With a pause at each place: without one the whole movement takes 20 thousandths of a second, and nothing on the screen follows.
POINTS=yes; [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -ge 30 ] || adb shell input 2>&1 | grep -q motionevent || POINTS=no
finger() {  # height, then each place (x) it passes: down at the first, lifted at the last
  local y="$1" x="$2" way="input motionevent DOWN $2 $1"; shift
  if [ $POINTS = no ]; then
    for x in "$@"; do adb emu event mouse "$x" "$y" 0 1 >> "$OUT/finger.txt" 2>&1; sleep 0.04; done
    adb emu event mouse "$x" "$y" 0 0 >> "$OUT/finger.txt" 2>&1; return
  fi
  shift
  for x in "$@"; do way="$way; input motionevent MOVE $x $y"; done
  adb shell "$way; input motionevent UP $x $y"
}
screen() {  # name: Android's list of what is on screen now. It can't make one while a page keeps moving; then nothing, never the list from before
  local i; for i in 1 2 3; do
    if adb shell uiautomator dump "/sdcard/$1.xml" 2>&1 | grep -q 'dumped to'; then adb shell cat "/sdcard/$1.xml"; return; fi
    sleep 1
  done
  return 1
}
texts() {  # what is on screen now, for the log when a step fails
  screen now | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^[a-z-]+="(.*)"$/\1/' | head -80 | paste -sd'|' -
}

last_touches() {  # what the phone sent the app last: action, place and time, the newest ten
  adb shell dumpsys input 2>/dev/null | sed -n '/RecentQueue/,/PendingEvent/p' | grep 'MotionEvent' |
    sed -E -e 's/.*eventTime=([0-9]+).*action=([A-Z_]+).*pointers=\[[0-9]+: \(([0-9.]+), ([0-9.]+)\).*/\2 \3 at \1/' \
      -e 's/.*action=([A-Z_0-9]+),.*pointers=\[[0-9]+: \(([0-9.]+), ([0-9.]+)\).*age=([0-9.]+)ms.*/\1 \2 \4 ago/' | paste -sd'|' - | cut -c1-900
}
if [ "$CHECKS" = introduction ]; then
  # Which finger turns the introduction's first page? Each one twice, on the picture and on the words, from a fresh start.
  turned=0; tried=0
  for how in steps slow-steps swipe-300 swipe-700 steps slow-steps swipe-300 swipe-700; do
    for y in 1000 1750; do
      adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 7
      case "$how" in
        steps) finger $y 900 880 780 640 500 360 240 150 ;;
        slow-steps) finger $y 900 890 870 840 800 750 700 640 580 520 460 400 340 280 220 180 150 ;;
        swipe-*) adb shell input swipe 900 $y 150 $y "${how#swipe-}" ;;
      esac
      sleep 3; now=$(texts); tried=$((tried + 1))
      if echo "$now" | grep -q "A page for every day" && ! echo "$now" | grep -q "Every trip, kept as it happened"; then turned=$((turned + 1)); say "    $how at $y: turned"
      else say "    $how at $y: NOT turned (the phone sent: $(last_touches))"; adb exec-out screencap -p > "$OUT/screens/not-turned-$tried.png"; fi
    done
  done
  say "- The introduction turned its page: $turned of $tried"
  adb shell uiautomator dump /sdcard/now.xml > /dev/null 2>&1; adb shell cat /sdcard/now.xml > "$OUT/introduction.xml" 2>/dev/null
  adb shell dumpsys activity top > "$OUT/views.txt" 2>/dev/null; adb logcat -d > "$OUT/logcat-introduction.txt" 2>/dev/null
  asked_again; exit 0
fi

# The first two pages a new person sees: small pictures of these go into the run's log.
adb exec-out screencap -p > "$OUT/screens/00-first-page.png"
finger 1100 900 880 780 640 500 360 240 150; sleep 3
adb exec-out screencap -p > "$OUT/screens/00-second-page.png"
now=$(texts)
if echo "$now" | grep -q "A page for every day" && ! echo "$now" | grep -q "Every trip, kept as it happened"; then say "- The introduction turns its page under a finger: PASS"; else say "- The introduction turns its page under a finger: FAIL (on screen: $now)"; fi

# The release build is shrunk (unused code and resources removed): the two home-screen widgets and
# the long-press shortcuts (set when the app opens) must still be there.
adb shell dumpsys appwidget 2>/dev/null | tr -d '\r' > "$OUT/appwidget.txt"
PKG_RE=$(printf '%s' "$PKG" | sed 's/\./\\./g')
nw=$(grep -oE "$PKG_RE/$PKG_RE\.widget\.Wayfare(Trip|Actions)" "$OUT/appwidget.txt" | sort -u | wc -l | tr -d ' ')
if [ "$nw" = 2 ]; then say "- Home-screen widgets offered (2): PASS"; else say "- Home-screen widgets offered: FAIL (found $nw of 2)"; fi
adb shell dumpsys shortcut 2>/dev/null | tr -d '\r' > "$OUT/shortcuts.txt"
ns=$(awk -v pkg="Package: $PKG" '/Package: / { inpkg = (index($0, pkg " ") > 0 || substr($0, length($0) - length(pkg) + 1) == pkg) } inpkg && /ShortcutInfo \{/ { n++ } END { print n + 0 }' "$OUT/shortcuts.txt")
if [ "$ns" -ge 4 ]; then say "- Long-press shortcuts set ($ns): PASS"; else say "- Long-press shortcuts set: FAIL (found $ns, wanted 4)"; fi
how_it_went() {  # the last lines, and the end of the run
  asked_again
  fails=$(grep -c ": FAIL" "$SUM" || true); say ""; say "Checks failed: $fails"
  [ "$fails" = 0 ]; exit
}

open_wayfare() { adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; }
start_again() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; }
alive() { adb shell pidof $PKG > /dev/null 2>&1 && echo yes || echo no; }
closed_by_android() {  # the app goes to the background and Android closes it; no if it would not
  adb shell input keyevent KEYCODE_HOME; sleep 3
  for _ in 1 2 3 4 5; do adb shell am kill $PKG; sleep 2; [ "$(alive)" = yes ] || return 0; done
  return 1
}
waitnet() {  # network back on and really online (Android's own internet check passed); one retry
  adb shell svc wifi enable; adb shell svc data enable
  for attempt in 1 2; do
    for i in $(seq 1 45); do
      if adb shell dumpsys connectivity 2>/dev/null | grep -q "VALIDATED"; then sleep 3; return 0; fi
      sleep 2
    done
    echo "    (network not back after 90 s; switching Wi-Fi off and on)" >> "$SUM"
    adb shell svc wifi disable; sleep 3; adb shell svc wifi enable
  done
  say "    WARNING: the phone may still be offline"
}
unstick() {  # tap "Wait" on any system "isn't responding" pop-up
  adb shell uiautomator dump /sdcard/now.xml > /dev/null 2>&1
  b=$(adb shell cat /sdcard/now.xml 2>/dev/null | grep -oE 'text="Wait"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | grep -oE '[0-9]+' | tail -4 | paste -sd' ' -)
  if [ -n "$b" ]; then set -- $b; adb shell input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 )); echo "    (dismissed a system 'isn't responding' pop-up)" >> "$SUM"; sleep 2; fi
}
run_flow() {  # name, file
  maestro test -e CI_NAME="$CI_NAME" -e CI_USER="$CI_USER" -e CI_EMAIL="$CI_EMAIL" -e CI_PASS="$CI_PASS" \
    -e B_NAME="$B_NAME" -e B_USER="$B_USER" -e B_EMAIL="$B_EMAIL" -e B_PASS="$B_PASS" \
    --format junit --output "$OUT/$1.xml" --test-output-dir "$OUT/screens" "$E2E/maestro/$2" > "$OUT/$1.log" 2>&1
}
flow() {  # name, file (the run's account details are passed to every flow)
  unstick
  run_flow "$1" "$2"; ok=$?
  # Failed in under a second: Maestro never got the app going (its first step, launching, failed
  # with no reason given). Try once more, and say so: a real failure takes longer than that.
  if [ $ok -ne 0 ] && grep -qE '\[Failed\].*\([0-9]+ms\)' "$OUT/$1.log"; then
    cp "$OUT/$1.log" "$OUT/$1-first-try.log"
    say "- Flow $1: didn't start ($(grep -oE '\([0-9]+ms\)' "$OUT/$1.log" | head -1)); trying once more"
    sleep 5; unstick
    run_flow "$1" "$2"; ok=$?
  fi
  if [ $ok -eq 0 ]; then
    say "- Flow $1: PASS"
  else
    say "- Flow $1: FAIL"; grep -E '\[Failed\]|Assertion|not found' "$OUT/$1.log" | head -5 | sed 's/^/    /' | tee -a "$SUM" > /dev/null
    grep -vE '^\s*$' "$OUT/$1.log" | tail -4 | cut -c1-240 | sed 's/^/    log: /' | tee -a "$SUM" > /dev/null
    say "    on screen: $(texts) · app running: $(alive)"
    crashlog "$1"
  fi
}
keyboard() {  # label, button regex
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/$1-ui.xml" > /dev/null 2>&1
  adb shell dumpsys window windows > "$OUT/$1-window.txt" 2>&1
  adb shell dumpsys window >> "$OUT/$1-window.txt" 2>&1
  adb shell dumpsys input_method >> "$OUT/$1-window.txt" 2>&1
  adb exec-out screencap -p > "$OUT/screens/$1-keyboard.png"
  r=$(python3 "$E2E/keyboard_check.py" "$OUT/$1-ui.xml" "$OUT/$1-window.txt" "$2" "$1")
  say "- $r"
  case "$r" in *UNKNOWN*) grep -iE "type=ime|ITYPE_IME|InputMethod" "$OUT/$1-window.txt" | head -6 | cut -c1-220 | sed 's/^/    /' | tee -a "$SUM" > /dev/null;; esac
}
expect() {  # label, actual, wanted (regex)
  if echo "$2" | grep -qE "^($3)\$"; then say "- $1: PASS ($2)"; else
    say "- $1: FAIL (got: $2, wanted: $3)"
    case "$2" in running|stopped) grep -iE "ServiceRecord|isForeground|startRequested" "$OUT/services-now.txt" | head -6 | cut -c1-200 | sed 's/^/    svc: /' | tee -a "$SUM" > /dev/null;; esac
  fi
}

# ---- Rows of labels inside a panel (docs/state-machines/WAYFARE.md, "Rows inside a panel"). Until December 2026 the
# panel took every sideways movement on Android for itself, so an older day was out of reach, and "Other" never showed as
# chosen in a new note. The finger moves along the row itself here: Maestro's own swipes go by the whole screen.
DAYS='^Day [0-9]+ · '; KINDS='^(Food|Stay|Transport|Others|Permits|Activities)$'; LABELS='^(Wi-Fi password|Address|Check-in|Phone|Other)$'
row() {  # row | chosen | at, labels (regex), one of them: what row_check.py reads from the screen as it is now
  for _ in 1 2 3; do
    screen row > "$OUT/row.xml"
    grep -q "<node" "$OUT/row.xml" && break; sleep 2
  done
  python3 "$E2E/row_check.py" "$1" "$OUT/row.xml" "$2" "${3:-}"
}
press() {  # labels, one of them (regex)
  local at; at=$(row at "$1" "$2")
  if [ -n "$at" ]; then adb shell input tap $at; sleep 1; else say "    (not in sight, so not tapped: $2)"; fi
}
swipe_row() {  # what it is, its labels (regex), the label that a finger must bring into sight (regex)
  local before at found="" i
  before=$(row row "$2")
  for i in 1 2 3 4 5; do
    at=$(row at "$2"); [ -n "$at" ] || break
    finger "${at#* }" 900 880 780 680 580 480 380 300 250; sleep 1
    found=$(row at "$2" "$3"); [ -n "$found" ] && break
  done
  if [ -n "$found" ]; then say "- $1 move under a finger: PASS ($before -> $(row row "$2"))"
  else say "- $1 move under a finger: FAIL ($before -> $(row row "$2"))"; fi
}
picture() { adb exec-out screencap -p > "$OUT/screens/$1.png"; }

# ---- Android also starts the app without any screen for its home-screen widgets: when somebody adds one, and every three
# hours. Then index.js alone sees to it that they are drawn.
place() { row at "$1" "$1"; }  # a label (regex): where it can be tapped
drag() {  # from x y, to x y: held until the phone picks it up, moved in steps, let go
  if [ $POINTS = no ]; then adb shell input draganddrop "$1" "$2" "$3" "$4" 2500; return; fi
  local i way="input motionevent DOWN $1 $2; sleep 1.5"
  for i in 1 2 3 4 5 6 7 8; do way="$way; input motionevent MOVE $(($1 + ($3 - $1) * i / 8)) $(($2 + ($4 - $2) * i / 8))"; done
  adb shell "$way; sleep 1; input motionevent UP $3 $4"
}
drawn() {  # WayfareTrip or WayfareActions: its number on the home screen and what Android has of it; nothing until it is drawn
  adb shell dumpsys appwidget 2>/dev/null | tr -d '\r' | awk -v mine="widget.$1}" '
    /^ *\[[0-9]+\] id=/ {sub(/.* id=/, ""); id = $1; here = 0} /^ *provider=/ {here = index($0, mine) > 0}
    here && /^ *views=/ {sub(/.*views=/, ""); print id, $0; exit}'
}
is_drawn() {  # label, WayfareTrip or WayfareActions, what Android had of it before
  local i now="" log="$OUT/logcat-widget-$2-${3:+again}.txt"
  for i in $(seq 1 25); do now=$(drawn "$2"); [ -n "$now" ] && [ "$now" != "$3" ] && break; now=""; sleep 2; done
  if [ -n "$now" ]; then say "- $1: PASS ($now)"; else say "- $1: FAIL (after 50 s Android still has: ${3:-nothing})"; fi
  adb logcat -d > "$log" 2>/dev/null
  say "    starts with a screen since Wayfare was ended: $(grep -c 'ReactNativeJS.*Running "main"' "$log" || true)"
  grep -E "Start proc [0-9]+:$PKG/|No task registered|FATAL EXCEPTION|E ReactNativeJS" "$log" | cut -c1-230 | head -6 | sed 's/^/      /' | tee -a "$SUM" > /dev/null
}
widget_alone() {  # WayfareTrip or WayfareActions, its name in the phone's list
  local at i has home menu=""
  # A home screen as on a new phone: beside another widget there is no room for the second one.
  home=$(adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tr -d '\r' | tail -1 | cut -d/ -f1)
  adb shell pm clear "$home" > /dev/null 2>&1; adb shell input keyevent KEYCODE_HOME; sleep 10
  adb shell input swipe 540 1700 540 400 250; sleep 3  # all apps
  for i in 1 2 3 4 5; do at=$(place '^Wayfare$'); [ -n "$at" ] && break; adb shell input swipe 540 1700 540 1000 400; sleep 2; done
  # Its icon, held. Just after the reset the phone's home app can miss that (Wayfare isn't running yet), so up to three times.
  for i in 1 2 3; do adb shell input swipe $at $at 1200; sleep 2; menu=$(place '^Widgets$'); [ -n "$menu" ] && break; sleep 3; done
  picture "60-$1-menu"; [ -n "$menu" ] && adb shell input tap $menu; sleep 4
  for i in 1 2 3; do at=$(place "^$2"); [ -n "$at" ] && break; adb shell input swipe 540 1900 540 1400 400; sleep 2; done
  picture "61-$1-list"
  if [ -z "$at" ]; then say "- The widget \"$2\" is in the phone's list: FAIL (on screen: $(texts))"; return; fi
  adb shell "kill -9 \$(pidof $PKG)" 2>/dev/null; sleep 2; adb logcat -c
  say "    Wayfare is $([ "$(alive)" = no ] && echo ended || echo "still running")"
  drag "${at% *}" "$((${at#* } - 110))" 540 800; sleep 3
  is_drawn "\"$2\", added while Wayfare isn't running, is drawn" "$1" ""; adb shell input keyevent KEYCODE_HOME; sleep 2; picture "62-$1-added"
  has=$(drawn "$1"); [ -n "$has" ] || return
  adb shell "kill -9 \$(pidof $PKG)" 2>/dev/null; sleep 2; adb logcat -c
  adb shell am broadcast -a android.appwidget.action.APPWIDGET_UPDATE -n "$PKG/$PKG.widget.$1" --eia appWidgetIds "${has%% *}" > /dev/null 2>&1
  is_drawn "... and drawn again when Android asks for it, with Wayfare ended once more" "$1" "$has"
}
if [ "$CHECKS" = widgets ]; then
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  widget_alone WayfareActions 'Wayfare quick actions'
  widget_alone WayfareTrip 'Wayfare journey'
  adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 12; picture 63-opened-afterwards
  now=$(texts)
  if echo "$now" | grep -qE "Every trip, kept as it happened|A page for every day|Continue with Google"; then say "- Opened after a start for a widget, Wayfare shows its first page: PASS"; else say "- Opened after a start for a widget, Wayfare shows its first page: FAIL (on screen: $now)"; fi
  how_it_went
fi
rows_in_panels() {
  local today start end
  today=$(adb shell date +%F | tr -d '\r'); start=$(date -d "$today -9 days" +%F); end=$(date -d "$today +5 days" +%F)
  adb shell am force-stop $PKG
  adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=Long%20test%20trip&startsOn=$start&endsOn=$end' $PKG" > /dev/null 2>&1
  flow older-moment 46-older-moment.yaml
  expect "The days of a moment begin with today" "$(row row "$DAYS")" 'Day 10 · Today( \|.*)?'
  swipe_row "The days of a moment" "$DAYS" '^Day 3 · '
  press "$DAYS" '^Day 3 · '
  expect "An older day shows as chosen" "$(row chosen "$DAYS")" 'Day 3 · .*'
  picture 46-older-day
  flow older-moment-saved 47-older-moment-saved.yaml
  expect "Changing it, the panel opens with that day in sight" "$(row row "$DAYS")" '(.* \| )?Day 3 · .*'
  expect "... and chosen" "$(row chosen "$DAYS")" 'Day 3 · .*'
  picture 47-older-day-again
  flow expense-kinds 48-expense-kinds.yaml
  expect "The kinds of an expense begin with Food" "$(row row "$KINDS")" 'Food \| Stay( \|.*)?'
  swipe_row "The kinds of an expense" "$KINDS" '^Activities$'
  press "$KINDS" '^Activities$'
  expect "A kind from further along shows as chosen" "$(row chosen "$KINDS")" 'Activities'
  picture 48-expense-kind
  flow expense-kind-saved 49-expense-kind-saved.yaml
  expect "Changing it, the panel opens with that kind in sight" "$(row row "$KINDS")" '(.* \| )?Activities'
  flow note-labels 50-note-labels.yaml
  press '^Address$' '^Address$'
  expect "A note's label shows as chosen" "$(row chosen "$LABELS")" 'Address'
  press '^Other$' '^Other$'
  expect "... and so does Other" "$(row chosen "$LABELS")" 'Other'
  picture 50-note-other
  flow note-own-title 51-note-own-title.yaml
  flow kind-while-typing 80-kind-while-typing.yaml
  flow tab-while-typing 81-tab-while-typing.yaml
  flow delete-long-trip 52-delete-long-trip.yaml
}

back_leaves() {  # after what: on Journeys, Back leaves the app. With more than one Journeys open, the next one comes up instead.
  local pages=0
  while [ $pages -lt 6 ]; do
    adb shell input keyevent KEYCODE_BACK; pages=$((pages + 1)); sleep 3
    adb shell dumpsys activity activities 2>/dev/null | grep ResumedActivity | grep -q "$PKG" || break
    picture "back-$pages"
  done
  if [ $pages = 1 ]; then say "- Back on Journeys leaves the app, $1: PASS"; else say "- Back on Journeys leaves the app, $1: FAIL ($((pages - 1)) more page$([ $pages = 2 ] || echo s) came first)"; fi
}
leaving_on_purpose() {  # Cancel, a moment deleted, a journey deleted: each while the page holds something that isn't saved
  local today; today=$(adb shell date +%F | tr -d '\r')
  new_journey() {  # its title: "New journey", filled in
    adb shell am force-stop $PKG
    adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=$1&startsOn=$today&endsOn=$(date -d "$today +2 days" +%F)' $PKG" > /dev/null 2>&1
  }
  new_journey Short%20test%20trip
  flow short-journey 85-short-journey.yaml
  flow cover-cancel 86-cover-cancel.yaml; picture 86-after-cancel
  flow changed-moment-deleted 87-changed-moment-deleted.yaml; picture 87-after-deleting
  flow journey-deleted-half-written 88-journey-deleted-half-written.yaml; picture 88-after-deleting
  back_leaves "after a journey was deleted"
  # A widget's button that leads to Journeys, twice.
  for _ in 1 2; do
    adb shell am start -W -a android.intent.action.VIEW -d wayfare://quick/trip $PKG > /dev/null 2>&1; sleep 5; adb shell input keyevent KEYCODE_HOME; sleep 2
  done
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n $PKG/.MainActivity > /dev/null 2>&1; sleep 4
  back_leaves "after a widget was tapped twice"
  new_journey Lighthouse%20trip
  flow deleted-from-search 89-deleted-from-search.yaml; picture 89-search-again
}

plain() {  # picture: a page of one colour makes a small file. Once the page was there and only the screen reader could not see it.
  if [ "$(wc -c < "$1")" -lt 60000 ]; then echo "the picture is plain"; else echo "the picture shows a page"; fi
}
# The stand-in for Expo's update server ("A new version is ready. Restart", below), and a small phone with larger text.
serve_updates() {  # ready only once it says so: on a busy machine that has taken 8 seconds, and the app asks at its start
  local i; node "$E2E/update-server.mjs" 4010 "$OUT" "$UPDATES" > "$OUT/update-server.log" 2>&1 &
  UPDATES_PID=$!; for i in $(seq 1 60); do grep -q "offers updates" "$OUT/update-server.log" && return; sleep 1; done
  say "    the stand-in update server did not start: $(tail -1 "$OUT/update-server.log" | cut -c1-200)"
}
offers() { if [ -n "${1:-}" ]; then echo "$1" > "$OUT/offer"; else rm -f "$OUT/offer"; fi; }
small_phone() { adb shell wm size 720x1280; adb shell wm density 320; adb shell settings put system font_scale 1.3; sleep 2; }
usual_phone() { adb shell wm size reset; adb shell wm density reset; adb shell settings put system font_scale 1.0; sleep 2; }
# ---- Text or display size changed in the phone's settings: Android then builds the app's window again while its code goes on, and
# Wayfare starts at its first page, which sends people on. In front, as with the tile in quick settings (text alone, or both at once),
# and while the app is off the screen.
somewhere() {  # pattern: waits up to about half a minute for a page with words
  local i; for i in $(seq 1 12); do texts | grep -qE "$1" && return 0; sleep 1; done; return 1
}
stands_still() {  # did React Native begin to open the last window, and never get to it? Then it hangs, whatever the page's own code does.
  adb logcat -d | grep -oE "(start|stop)Surface\(surfaceId = [0-9]+\): (Schedule|Execute)" | awk '/startSurface/ { s += /Schedule/ ? 1 : -1 } END { exit !(s > 0) }'
}
text_size() {  # the page's words, how often. "2@80": only the last kind, 80 times, with a fresh app after each failure: to compare two apps
  local words="$1" times="${2%@*}" only="" how i empty tried=0 big before early seen hung=0 why
  case "$2" in *@*) only=${2#*@} ;; esac
  adb logcat -G 16M
  # The last two are more than a person can: that is when Android closes a window that React Native has not started yet.
  for how in "text in front" "text and display in front" "text while away" "screen, display and text at once" "display, then text at once, eight times"; do
    if [ -n "$only" ]; then case "$how" in display*) ;; *) continue ;; esac; fi
    empty=0; early=0; big=no; case "$how" in screen*) times=$((times * 3)) ;; display*) times=${only:-40} ;; esac
    for i in $(seq 1 "$times"); do
      tried=$((tried + 1)); adb logcat -c; before=$SECONDS
      [ $big = no ] && big=yes || big=no
      case "$how" in "text while away") adb shell input keyevent KEYCODE_HOME; sleep 2 ;; esac
      case "$how" in "text and display in front") if [ $big = yes ]; then adb shell wm density 360; else adb shell wm density reset; fi ;; esac
      case "$how" in
        screen*) if [ $big = yes ]; then small_phone; else usual_phone; fi ;;
        display*) adb shell 'for n in 1 2 3 4; do wm density 360; sleep 0.0$((RANDOM % 10)); settings put system font_scale 1.3; sleep 0.$((5 + RANDOM % 5)); wm density reset; sleep 0.0$((RANDOM % 10)); settings put system font_scale 1.0; sleep 0.$((5 + RANDOM % 5)); done' ;;
        *) if [ $big = yes ]; then adb shell settings put system font_scale 1.15; else adb shell settings put system font_scale 1.0; fi ;;
      esac
      case "$how" in "text while away") sleep 2; adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n $PKG/.MainActivity > /dev/null 2>&1 ;; esac
      sleep 2
      somewhere "$words"; seen=$?; before=$((SECONDS - before))
      # The moment that once left the page empty: Android has closed a window that React Native has not started yet. It comes by chance.
      adb logcat -d | grep -q "Trying to stop surface that hasn't started yet" && early=$((early + 1))
      # Ten times are enough; without that moment, a pass says little.
      [ $seen = 0 ] && [ $early = 10 ] && [ -z "$only" ] && { times=$i; break; }
      [ $seen = 0 ] && continue
      empty=$((empty + 1)); picture "text-size-$tried"; adb logcat -d > "$OUT/logcat-text-size-$tried.txt"
      why="React Native opened the window"; if stands_still; then hung=$((hung + 1)); why="React Native stands still"; fi
      say "    $how, change $i: nothing after $before s (the app runs: $(alive); on screen: $(texts); $(plain "$OUT/screens/text-size-$tried.png"); $why)"
      if [ $empty = 1 ] || { [ $hung = 1 ] && [ "$why" = "React Native stands still" ]; }; then  # what every part of the app waits for; and Android's own notes, if it ended the app because it hung
        adb root > /dev/null 2>&1; sleep 2; adb wait-for-device
        adb shell "debuggerd -b \$(pidof $PKG)" > "$OUT/threads-$tried.txt" 2>&1
        adb shell 'f=$(ls -t /data/anr/* 2> /dev/null | head -1); [ -n "$f" ] && cat "$f"' < /dev/null > "$OUT/hung-$tried.txt" 2>&1
      fi
      if [ -n "$only" ]; then start_again; somewhere "$words" || say "      closing the app does not help"; continue; fi
      adb shell am start -W -a android.intent.action.VIEW -d wayfare://login $PKG > /dev/null 2>&1; sleep 4; say "      after a link: $(texts | cut -c1-120)"
      adb shell input keyevent KEYCODE_HOME; sleep 2; open_wayfare; if somewhere "$words"; then say "      leaving the app and coming back helps"; else say "      leaving the app and coming back does not help"; start_again; somewhere "$words" || say "      nor does closing it"; fi
      # Seen often enough: the next ones only cost time.
      [ $empty = 5 ] && { times=$i; break; }
    done
    usual_phone; sleep 1
    if [ $empty = 0 ]; then say "- $how: Wayfare shows its page each time: PASS ($times of $times; a window closed before it had started: $early times)"; else say "- $how: Wayfare shows its page each time: FAIL (empty $empty of $times times, in $hung of all of them React Native stood still; a window closed before it had started: $early times)"; fi
    somewhere "$words" || start_again
  done
}
if [ "$CHECKS" = text-size ]; then
  # With an app that asks for updates: a new version waits meanwhile, as it did when a page once stayed empty.
  if [ -n "$UPDATES" ]; then serve_updates; offers last; fi
  start_again; if somewhere "Skip"; then adb shell input tap $(row at '^Skip$' '^Skip$'); fi; sleep 3
  if [ -n "$UPDATES" ]; then if somewhere "A new version is ready"; then say "    a new version waits"; else say "    no new version arrived"; fi; fi
  if somewhere "Continue with Google"; then text_size "Continue with Google" "${DEAD_WAIT:-15}"; else say "- The sign-in page opens: FAIL (on screen: $(texts))"; fi
  kill "${UPDATES_PID:-}" 2> /dev/null; how_it_went
fi

# Journeys need an account: each run signs up with a throwaway account made here (never stored, the
# password never printed) and deletes it at the end through Settings, which tests both screens.
CI_TAG="$(date +%s)$((RANDOM % 1000))"
export CI_NAME="Device Test"
export CI_USER="ci_${CI_TAG: -12}"
export CI_EMAIL="ci-${CI_TAG}@example.com"
CI_PASS="$(openssl rand -hex 12)Wf"
export CI_PASS
say "- Test account for this run: ${CI_EMAIL} (deleted at the end)"
# A second throwaway account (B) for the account-switching checks; deleted inside them.
export B_NAME="Device Second"
export B_USER="cb_${CI_TAG: -12}"
export B_EMAIL="ci-${CI_TAG}9@example.com"  # ci-<digits>: the sign-up service makes only these confirmed
B_PASS="$(openssl rand -hex 12)Wf"
export B_PASS
# The sign-up service only makes these test addresses confirmed once this run approves them, with a
# secret kept in GitHub (WAYFARE_CI_SIGNUP_SECRET) and Supabase (CI_SIGNUP_SECRET), never in the app.
approve_test_accounts() {
  local cfg="$E2E/../../../docs/wayfare-config.js" url key code
  url=$(sed -n "s/^ *supabaseUrl: '\([^']*\)'.*/\1/p" "$cfg")
  key=$(sed -n "s/^ *supabaseAnonKey: '\([^']*\)'.*/\1/p" "$cfg")
  if [ -z "${CI_SIGNUP_SECRET:-}" ]; then
    say "- WARNING: CI_SIGNUP_SECRET is not set, so the test accounts can't be approved and sign-up will fail."
    return
  fi
  code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$url/functions/v1/signup" \
    -H "apikey: $key" -H "Authorization: Bearer $key" -H 'content-type: application/json' \
    -H "x-wayfare-ci-secret: $CI_SIGNUP_SECRET" \
    -d "{\"approve_ci\":[\"$CI_EMAIL\",\"$B_EMAIL\"]}" || echo 000)
  if [ "$code" = 200 ]; then say "- Test accounts approved for this run"
  else say "- WARNING: approving the test accounts failed (HTTP $code): check the two secrets match."; fi
}
approve_test_accounts
# ---- A small phone with the largest text Android offers (200%): 360 x 800 dp, as the cheaper phones sold in India have.
# Also "1.0@720x1280": normal text on an older small phone, 360 x 640 dp, which has little room above the keyboard.
# Everyday things must still get everywhere with it. Buttons that fall off the edge fail a flow; the pictures are to be looked at.
in_view() { adb shell uiautomator dump /sdcard/view.xml > /dev/null 2>&1; adb shell cat /sdcard/view.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | md5sum; }
whole_page() {  # name: pictures of the page that is open, from top to bottom
  local i last now=""
  for i in 1 2 3 4 5 6 7; do
    last="$now"; now=$(in_view); [ "$now" = "$last" ] && break
    picture "large-$1-$i"; adb shell input swipe 30 $((TALL * 78 / 100)) 30 $((TALL * 28 / 100)) 500; sleep 1.5
  done
}
open_page() { adb shell am start -W -a android.intent.action.VIEW -d "wayfare://$1" $PKG > /dev/null 2>&1; sleep 5; whole_page "${2:-$1}"; }
if [ "$CHECKS" = large-text ] || { [ "$CHECKS" = moment-box ] && [ -n "${DEAD_WAIT:-}" ]; }; then
  LETTERS=${DEAD_WAIT:-2.0}; SCREEN=720x1600; case "$LETTERS" in *@*) SCREEN=${LETTERS#*@}; LETTERS=${LETTERS%@*} ;; esac; TALL=${SCREEN#*x}
  say "    a screen of $SCREEN with $LETTERS times the usual size of text"
  adb shell wm size "$SCREEN"; adb shell wm density 320; adb shell settings put system font_scale "$LETTERS"; sleep 3
  adb shell pm clear $PKG > /dev/null 2>&1; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 12; picture large-first-page
  for p in second third; do finger 600 620 600 520 420 320 220 120; sleep 2; picture large-$p-page; done
fi
flow sign-up 00-signup.yaml
short_run_ends() {  # only some of the checks were wanted: delete the account and say how it went
  flow delete-account 99-delete-account.yaml
  if grep -q "Flow delete-account: FAIL" "$SUM"; then say "    NOTE: ${CI_EMAIL} may still exist; remove it in the admin console."; fi
  kill "${GPS_PID:-}" 2>/dev/null; how_it_went
}
if grep -q "Flow sign-up: FAIL" "$SUM"; then
  say "    Without an account nothing after this can work, so the run ends here. The server makes at most five of these"
  say "    accounts at a time (supabase/functions/signup): are too many phone checks running at once?"
  short_run_ends
fi
# ---- Release checks 2 and 3 (store/DEVICE_ACCEPTANCE.md): two accounts on one phone. ----
# A backs up and signs out keeping its journeys; B signs in and must see them covered, with
# "Sign out" double-tapped; A comes back (A -> B -> A); B then chooses "Start fresh" (A's journeys
# leave the phone) and is deleted; A signs in on the emptied phone and gets its journeys back
# from the cloud backup.
two_accounts() {
  flow sign-out-keep 10-sign-out-keep.yaml
  flow b-sees-a-covered 11-account-b-sees-cover.yaml
  if grep -q "Too many test accounts" "$SUM"; then
    say "    The server has five of these accounts already and made none for B, so the steps with B say nothing about the app. Run CHECKS=two-accounts by itself."
  fi
  flow a-back-no-conflict 12-sign-in-a.yaml
  flow sign-out-keep-again 10-sign-out-keep.yaml
  flow b-starts-fresh 13-account-b-starts-fresh.yaml
  flow delete-account-b 99-delete-account.yaml
  if grep -q "Flow delete-account-b: FAIL" "$SUM"; then say "    NOTE: ${B_EMAIL} may still exist; remove it in the admin console."; fi
  flow a-restored-from-backup 12-sign-in-a.yaml
}
if [ "$CHECKS" = two-accounts ]; then flow plan 01-plan.yaml; flow second-journey 03-second-journey.yaml; two_accounts; short_run_ends; fi
if [ "$CHECKS" = rows ]; then rows_in_panels; short_run_ends; fi
if [ "$CHECKS" = leaving ]; then leaving_on_purpose; short_run_ends; fi
if [ "$CHECKS" = text-size-journeys ]; then text_size "Where to next\?|Start a journey" "${DEAD_WAIT:-15}"; short_run_ends; fi
# ---- Typing: every letter has to arrive, in a panel just as on a page. One key press for each letter, as a quick person
# types, again and again; then what the box holds is read from the screen.
box() {  # at, a label (regex): where that text box can be tapped | text: what is in the box being typed in
  adb shell uiautomator dump /sdcard/box.xml > /dev/null 2>&1; adb shell cat /sdcard/box.xml > "$OUT/box.xml" 2>/dev/null
  python3 - "$OUT/box.xml" "$1" "${2:-}" <<'PY'
import re, sys, xml.etree.ElementTree as ET
try: boxes = [n for n in ET.parse(sys.argv[1]).getroot().iter('node') if n.get('class') == 'android.widget.EditText']
except (ET.ParseError, OSError): sys.exit()
if sys.argv[2] == 'text':
    print(next((n.get('text') for n in boxes if n.get('focused') == 'true'), '(no box)'))
else:
    here = [n for n in boxes if any(re.search(sys.argv[3], n.get(k) or '') for k in ('content-desc', 'text', 'hint'))]
    if here:
        x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', here[0].get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
PY
}
types() {  # what it is, the box's label (regex), what to type, seconds between two letters, how often
  local at i c keys="" got wrong=0 words="" pace="" empty="input keycombination 113 29; sleep 0.3; input keyevent 67"
  # Older ones know no two keys at once: to the end of the text, and back over all of it.
  if [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -lt 31 ]; then empty="input keyevent 123$(printf ' 67%.0s' $(seq 40)); sleep 1"; fi
  at=$(box at "$2")
  if [ -z "$at" ]; then say "- $1: FAIL (no such box on screen: $(texts))"; return; fi
  adb shell input tap $at; sleep 3; adb logcat -c
  for ((i = 0; i < ${#3}; i++)); do c="${3:i:1}"; [ "$c" = " " ] && c=%s; keys="$keys input text $c; sleep $4;"; done
  for i in $(seq 1 "$5"); do
    # All of it chosen and deleted, then typed anew.
    pace="$pace $(adb shell "$empty; sleep 0.7; a=\$(date +%s%3N); $keys b=\$(date +%s%3N); sleep 1; echo \$(((b - a) / ${#3}))" | tr -d '\r')"
    got=$(box text)
    [ "$got" = "$3" ] || { wrong=$((wrong + 1)); words="$words \"$got\""; }
  done
  if [ "$wrong" = 0 ]; then say "- $1: PASS (\"$3\" right $5 times of $5)"
  else say "- $1: FAIL (\"$3\" wrong $wrong times of $5:$words)"; fi
  say "    a letter every $(echo "$pace" | awk '{for (i = 1; i <= NF; i++) s += $i; printf "%d", s / NF}') ms; the keyboard began anew $(adb logcat -d | grep -c "InputMethodService.onStartInput()") times"
}
types_all() {  # where, the box's label (regex): at an easy pace, quickly, and on a phone that has other work to do
  types "Typed $1" "$2" "Taxi to the fort" 0.1 15
  types "Typed quickly $1" . "Taxi to the fort" 0 15
  adb shell "for i in 1 2 3 4 5 6; do timeout 150 sh -c 'while :; do :; done' > /dev/null 2>&1 & done"
  types "Typed $1 on a busy phone" . "Taxi to the fort" 0.1 15
  adb shell "pkill -f 'while :; do :; done'" > /dev/null 2>&1; sleep 5
}
a_trip() {  # "Long test trip", under way since nine days ago
  local today; today=$(adb shell date +%F | tr -d '\r')
  adb shell am force-stop $PKG
  adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=Long%20test%20trip&startsOn=$(date -d "$today -9 days" +%F)&endsOn=$(date -d "$today +5 days" +%F)' $PKG" > /dev/null 2>&1
  flow older-moment 46-older-moment.yaml
}
typing_busy() {  # a letter that goes wrong once in 15 words needs many words to be seen, and more to be seen gone
  a_trip
  flow note-labels 50-note-labels.yaml
  press '^Other$' '^Other$'
  adb shell "for i in 1 2 3 4 5 6; do timeout 3000 sh -c 'while :; do :; done' > /dev/null 2>&1 & done"
  types "Typed in a panel on a busy phone, many times" '^Title$' "Taxi to the fort" 0.1 100
  picture 50-typed-in-a-panel
  adb shell "pkill -f 'while :; do :; done'" > /dev/null 2>&1; sleep 5
}
typing() {
  a_trip
  flow packing-list 59-packing-list.yaml
  types_all "on a page" '^Add to '
  flow note-labels 50-note-labels.yaml
  press '^Other$' '^Other$'
  types_all "in a panel" '^Title$'
  picture 50-typed-in-a-panel
  # The box for a place looks for places at every letter, so the phone has more to do there.
  flow place-panel 105-place-panel.yaml
  types "A place typed in a panel" '^Place$' Bengaluru 0.1 20
  adb shell "for i in 1 2 3 4 5 6; do timeout 150 sh -c 'while :; do :; done' > /dev/null 2>&1 & done"
  types "A place typed in a panel on a busy phone" . Bengaluru 0.1 20
  adb shell "pkill -f 'while :; do :; done'" > /dev/null 2>&1; sleep 5
  flow expense-kinds 48-expense-kinds.yaml
  types "An amount typed in a panel" '^Amount' 12.345 0.1 15
  flow delete-question 60-delete-question.yaml
  types "Typed in a question" '^Type ' KOZHIKODE 0.1 15
}
if [ "$CHECKS" = typing ]; then typing; short_run_ends; fi
if [ "$CHECKS" = typing-busy ]; then typing_busy; short_run_ends; fi
flow plan 01-plan.yaml
# ---- Android's own questions. Maestro's launchApp allows an app everything, so no flow that uses it ever sees one: for these
# checks the script opens Wayfare. Everybody's first voice note, first photo and first route comes with such a question.
may_use() { adb shell dumpsys package $PKG | tr -d '\r' | grep -oE "ACCESS_(FINE|COARSE)_LOCATION: granted=(true|false)" | sort -u | paste -sd' ' -; }
take_back() {  # permissions: taken back, and Android forgets what was answered. This ends the app
  local p
  for p in "$@"; do
    adb shell pm revoke $PKG "android.permission.$p" > /dev/null 2>&1
    adb shell pm clear-permission-flags $PKG "android.permission.$p" user-set user-fixed > /dev/null 2>&1
  done
  sleep 5; say "    taken back: $*; its process runs: $(alive)"
}
notice() {  # words, label: a message that shows for a few seconds after opening. Looked for on the phone itself, which is quicker
  local seen; seen=$(adb shell "for i in 1 2 3 4 5 6 7 8 9 10 11 12; do uiautomator dump /sdcard/notice.xml > /dev/null 2>&1; if grep -q '$1' /sdcard/notice.xml; then echo seen; break; fi; done" | tr -d '\r')
  adb exec-out screencap -p > "$OUT/screens/notice-$(date +%H%M%S).png"
  expect "$2" "${seen:-not seen}" seen
}
microphone() {  # on | off: does Android say that Wayfare is listening right now? (the green dot at the top)
  adb shell dumpsys appops --package $PKG | tr -d '\r' > "$OUT/appops-now.txt"
  awk '/^ +[A-Z_]+ \(/ { mic = /RECORD_AUDIO/ } mic && /Running/ { on = 1 } END { print on ? "on" : "off" }' "$OUT/appops-now.txt"
}
media_kept() {  # what the diary on the phone has: kind and size of every file of a moment
  local at f line; at=$(mktemp -d)  # not beside the results: those can be downloaded
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb pull "/data/data/$PKG/files/SQLite/$f" "$at/" > /dev/null 2>&1; done
  python3 - "$at/wayfare.db" > "$at/files.txt" <<'PY'
import sqlite3, sys
try:
    for kind, uri in sqlite3.connect(sys.argv[1]).execute('SELECT mime_type, local_uri FROM entry_media ORDER BY updated_at'): print(kind, uri)
except sqlite3.Error as e: print('no answer:', e)
PY
  while read -r kind uri; do
    f="${uri#file://}"; case "$f" in /*) ;; *) f="/data/data/$PKG/files/$f" ;; esac
    echo "$kind $(adb shell stat -c %s "$f" 2>/dev/null < /dev/null | tr -d '\r') bytes"
  done < "$at/files.txt"
  rm -rf "$at"
}
voice_length() {  # how long the newest voice note is, in seconds, by its own header
  local at uri; at=$(mktemp -d)
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb pull "/data/data/$PKG/files/SQLite/$f" "$at/" > /dev/null 2>&1; done
  uri=$(python3 -c "import sqlite3, sys
for r in sqlite3.connect(sys.argv[1]).execute(\"SELECT local_uri FROM entry_media WHERE mime_type LIKE 'audio%' ORDER BY updated_at DESC LIMIT 1\"): print(r[0])" "$at/wayfare.db" 2>/dev/null)
  uri="${uri#file://}"; case "$uri" in /*) ;; *) uri="/data/data/$PKG/files/$uri" ;; esac
  adb pull "$uri" "$at/note.m4a" > /dev/null 2>&1
  python3 "$E2E/voice_length.py" "$at/note.m4a"; rm -rf "$at"
}
screen_is() { adb shell dumpsys power | tr -d '\r' | grep -oE 'mWakefulness=[A-Za-z]+' | head -1 | cut -d= -f2; }
goes_dark() { adb shell settings put system screen_off_timeout 15000; adb shell settings put global stay_on_while_plugged_in 0; }  # as a phone left alone
stays_lit() {  # as every other check needs it: Maestro alone takes longer than 15 seconds to start
  adb shell settings put system screen_off_timeout 2147483647; adb shell settings put global stay_on_while_plugged_in 7
  adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; sleep 2
}
long_voice() {  # a voice note longer than the phone lets its screen on without a touch. Nobody touches the phone while speaking
  local from to said
  adb shell am force-stop $PKG; open_wayfare
  flow voice-long 73-voice-long.yaml; goes_dark
  from=$(date +%s); sleep 75; say "    75 seconds later, untouched: the screen is $(screen_is), the microphone $(microphone)"; picture 73-untouched
  stays_lit
  flow voice-long-kept 74-voice-long-kept.yaml
  to=$(date +%s); said=$(voice_length)
  say "    about $((to - from)) seconds between start and save; the voice note kept is $said seconds long"
  expect "A voice note of more than a minute is kept whole, without anyone touching the phone" "$([ "${said%%.*}" -ge 74 ] 2>/dev/null && echo whole || echo "$said seconds")" whole
  # Listening is the same: nobody touches the phone meanwhile. Afterwards the screen has to go dark by itself as ever.
  flow voice-long-play 79-voice-long-play.yaml; goes_dark
  sleep 40; expect "The screen stays on while a voice note plays" "$(screen_is)" Awake
  sleep "${said%%.*}" 2> /dev/null || sleep 90
  expect "... and goes dark by itself once it has ended" "$(screen_is)" "Asleep|Dozing"
  stays_lit
  # Left for another app while recording; then Android needs the memory and ends Wayfare.
  adb shell am force-stop $PKG; open_wayfare
  flow voice-long-2 73-voice-long.yaml
  sleep 20; adb shell input keyevent KEYCODE_HOME; sleep 5
  if closed_by_android; then flow voice-came-back 75-voice-came-back.yaml
  else say "- Note: Android would not close the app, so a voice note that was cut off wasn't checked"; fi
}
camera_takes() {  # the phone's own camera app: its first questions, the shutter, then the tick
  local i at
  CAMERA_BROKE=no; adb logcat -c
  for i in $(seq 1 25); do
    adb shell uiautomator dump /sdcard/cam.xml > /dev/null 2>&1; adb shell cat /sdcard/cam.xml > "$OUT/cam.xml" 2>/dev/null
    if grep -q "package=\"$PKG\"" "$OUT/cam.xml"; then
      say "    back in Wayfare after $i looks at the camera"; picture 71-after-the-camera; adb logcat -d > "$OUT/logcat-camera.txt" 2>/dev/null
      # A camera app that broke hands nothing over: that isn't Wayfare's doing (Android 14's does so every time after a clip,
      # a NullPointerException in its own VideoModule.saveVideo; Android 16's doesn't).
      grep -q "AndroidRuntime: Process: com.android.camera2" "$OUT/logcat-camera.txt" && CAMERA_BROKE=yes
      grep -E "FATAL EXCEPTION|Fatal signal|ANR in|MediaRecorder.*(rror|ailed)|CAM_.*(rror|ailed)" "$OUT/logcat-camera.txt" | tail -8 | cut -c1-220 | sed 's/^/    camera log: /' | tee -a "$SUM"
      return
    fi
    # Android 9's virtual phone now and then has no camera for its own camera app. Closed, and Wayfare gets nothing back.
    if grep -qi "can.\{1,6\}t connect to the camera" "$OUT/cam.xml"; then
      say "    camera: the virtual phone's own camera app can't connect to its camera"; CAMERA_BROKE=yes; picture 71-no-camera
      adb shell am force-stop com.android.camera2; sleep 2; open_wayfare; return
    fi
    at=$(python3 "$E2E/camera_check.py" "$OUT/cam.xml")
    say "    camera: ${at:-nothing to tap}"
    [ $i = 1 ] && picture 70-camera
    if [ -n "$at" ]; then adb shell input tap ${at%% :*}; fi
    sleep 3
  done
}
gallery_id() {  # the phone's number for the photo or clip with this name in its gallery
  local kind=images; case "$1" in *.mp4) kind=video ;; esac
  adb shell content query --uri content://media/external/$kind/media --projection _id:_display_name 2>/dev/null | tr -d '\r' | grep "_display_name=$1" | grep -oE '_id=[0-9]+' | head -1 | cut -d= -f2
}
places_afresh() {  # Android 7 to 11: the file browser remembers which places of the phone hold pictures. On a phone that never had one it
  # remembers "none", and may miss the very first that comes in: "Images" and "Videos" then never show. It asks again after this.
  [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -lt 31 ] || return
  adb shell am broadcast -a android.intent.action.LOCALE_CHANGED > /dev/null 2>&1; adb shell am force-stop com.android.documentsui; sleep 2
  adb shell content query --uri content://com.android.providers.media.documents/root --projection title:flags 2>&1 | tr -d '\r' | cut -c1-120 | sed 's/^/    places with pictures: /' | tee -a "$SUM"
}
kept_photos() { adb shell "su 0 sh -c 'md5sum /data/data/$PKG/files/journal/*'" 2>/dev/null | tr -d '\r' | sort; }
into_gallery() {  # a file, or one in e2e/fixtures/photos, its name in the phone's gallery: says its number once the gallery knows it
  local id file="$1"; [ -f "$file" ] || file="$E2E/fixtures/photos/$1"
  adb push "$file" "/sdcard/Pictures/$2" > /dev/null 2>&1
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
    -d "file:///sdcard/Pictures/$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1]))' "$2")" > /dev/null 2>&1
  for _ in $(seq 1 15); do
    id=$(gallery_id "$2"); [ -n "$id" ] && break; sleep 1
  done
  echo "$id"
}
in_the_picker() { adb shell uiautomator dump /sdcard/pick.xml > /dev/null 2>&1; adb shell cat /sdcard/pick.xml > "$OUT/pick.xml" 2>/dev/null; ! grep -q "package=\"$PKG\"" "$OUT/pick.xml"; }
finger_at() {  # x, y, how many thousandths of a second. Android 11's file browser takes no notice of "input tap" (13 taps on a
  # folder, and nothing opened): there the finger comes through the virtual phone's own touch screen.
  if [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -eq 30 ]; then
    adb emu event mouse "$1" "$2" 0 1 >> "$OUT/finger.txt" 2>&1; sleep "$(awk "BEGIN {print $3 / 1000}")"
    adb emu event mouse "$1" "$2" 0 0 >> "$OUT/finger.txt" 2>&1
  elif [ "$3" -gt 500 ]; then adb shell input swipe "$1" "$2" "$1" "$2" "$3"
  else adb shell input tap "$1" "$2"; fi
}
two_chosen() {  # two photos (or $1) in Android's own picker, then the button that hands them over
  local i step chosen=0 wanted=${1:-2}
  for i in $(seq 1 15); do in_the_picker && break; sleep 1; done
  picture 82-gallery
  for i in $(seq 1 15); do
    if ! in_the_picker; then say "    back in Wayfare after $i looks at the gallery"; return; fi
    step=$(python3 "$E2E/gallery_check.py" "$OUT/pick.xml" $chosen $wanted); say "    gallery: ${step:-nothing to tap}"
    set -- $step
    case "${1:-}" in
      go) finger_at "$2" "$3" 100 ;;
      tap) finger_at "$2" "$3" 100; chosen=$((chosen + 1)) ;;
      hold) finger_at "$2" "$3" 1200; chosen=$((chosen + 1)) ;;
    esac
    sleep 3
  done
  picture 82-gallery-stuck
}
from_the_gallery() {  # "Choose from library", the way most photos come in: two at once, each its own file in the diary
  local new
  say "    in the phone's gallery: $(into_gallery camera-portrait.jpg wf-gallery-1.jpg), $(into_gallery screenshot.png wf-gallery-2.png)"
  places_afresh
  kept_photos > "$OUT/kept-before.txt"
  flow photos-from-the-gallery 82-photos-from-the-gallery.yaml
  two_chosen
  flow photos-from-the-gallery-kept 83-photos-from-the-gallery-kept.yaml
  kept_photos > "$OUT/kept-after.txt"; new=$(comm -13 "$OUT/kept-before.txt" "$OUT/kept-after.txt")
  expect "Two photos from the gallery are in the journal, each its own picture" \
    "$(echo "$new" | grep -c .) files, $(echo "$new" | awk 'NF {print $1}' | sort -u | grep -c .) different" "2 files, 2 different"
}
cover_kept() {  # journey: how its cover is kept in the diary on the phone
  local at f; at=$(mktemp -d)
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb pull "/data/data/$PKG/files/SQLite/$f" "$at/" > /dev/null 2>&1; done
  python3 -c "import sqlite3, sys; print(*[r[0] for r in sqlite3.connect(sys.argv[1]).execute('SELECT cover_layout FROM trips WHERE title = ?', [sys.argv[2]])])" "$at/wayfare.db" "$1" 2>&1 | tail -1
}
too_long_said() {  # the message goes away by itself after some seconds: Android's list of what is on screen is read at once
  local i
  for i in 1 2 3 4; do
    if grep -q "Clips can be up to 60 seconds" "$OUT/pick.xml"; then picture 104-clip-too-long; echo "it says so"; return; fi
    in_the_picker
  done
  picture 104-clip-too-long; echo "not a word"
}
differ() { if cmp -s "$OUT/screens/$1.png" "$OUT/screens/$2.png"; then echo "the same picture"; else echo "another picture"; fi; }
save_shared() {  # name for the pictures and logs, what to call it: saves what was just shared as a moment
  unstick
  if maestro test -e PHOTO="$1" --format junit --output "$OUT/share-$1.xml" --test-output-dir "$OUT/screens" "$E2E/maestro/27-shared-photo.yaml" > "$OUT/share-$1.log" 2>&1; then
    say "- Shared $2 saved as a moment: PASS"; return 0
  fi
  say "- Shared $2 saved as a moment: FAIL"
  grep -E '\[Failed\]|Assertion|not found' "$OUT/share-$1.log" | head -3 | sed 's/^/    /' | tee -a "$SUM" > /dev/null
  say "    on screen: $(texts) · app running: $(alive)"
  adb exec-out screencap -p > "$OUT/screens/share-$1-failed.png" 2>/dev/null
  # Refused, only slow, or stuck? The app says why for a few seconds after a tap, so it is tapped once more. Then a look after a minute.
  say "    room on the phone: $(adb shell df -h /data | tail -1 | tr -s ' ')"
  local at; at=$(row at '^Save moment$' '^Save moment$'); [ -n "$at" ] && { adb shell input tap $at; say "    tapped once more: $(texts | cut -c1-900)"; }
  sleep 60; say "    a minute later: $(texts | cut -c1-120)"
  crashlog "share-$1"
  # How far it came: the newest files of the diary, and what lies in the cache.
  adb shell "su 0 sh -c 'cd /data/data/$PKG; ls -lat files/video files/journal 2>/dev/null | head -12; ls -la cache cache/VideoThumbnails cache/Clips 2>/dev/null | grep -v ^total'" 2>/dev/null | tr -d '\r' | head -40 | sed 's/^/    files: /' | tee -a "$SUM"
  # A clip's still picture comes from the phone's own video part: does that one answer?
  grep -iE "MetadataRetriever|FrameDecoder|CCodec|VideoThumbnails|MediaCodec.*(rror|ailed)|codec.*time" "$OUT/logcat-share-$1.txt" | tail -12 | cut -c1-220 | sed 's/^/    phone: /' | tee -a "$SUM"
  return 1
}
# A gallery app's share puts the photo in the intent's clip data with read access for Wayfare; `am
# start` can't, so the photo also goes in as the intent's data, which the read grant then covers.
send_photo() {  # its number there, its type: shares it to Wayfare
  local kind=images; case "$2" in video/*) kind=video ;; esac
  # Android lets root hand over no right to read a file ("the system cannot issue a Uri permission grant"): Wayfare would be shown a file
  # that it may not open. An ordinary shell may.
  [ "$(adb shell id -u | tr -d '\r')" = 0 ] && { adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device; }
  local uri="content://media/external/$kind/media/$1"
  adb shell am start -a android.intent.action.SEND -d "$uri" -t "$2" --eu android.intent.extra.STREAM "$uri" \
    --grant-read-uri-permission -n $PKG/.MainActivity 2>&1
}
test_gallery() {  # a small gallery app made for these checks: "two" photos of one name, or a "nameless" one. Says whether it is there
  [ -f "$OUT/test-gallery.apk" ] && return 0
  bash "$E2E/test-gallery/build.sh" "$OUT/test-gallery.apk" > "$OUT/test-gallery.txt" 2>&1 && adb install -r "$OUT/test-gallery.apk" >> "$OUT/test-gallery.txt" 2>&1
}
test_gallery_shares() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n app.wayfare.testgallery/.Gallery --es what "$1" >> "$OUT/test-gallery.txt" 2>&1; }
nameless_photo() {  # some apps hand a photo over without its type, name or size. Before 1.1.0 the share then led nowhere
  if ! test_gallery; then say "- A photo without a type: FAIL (the test's own gallery app couldn't be made: $(tail -1 "$OUT/test-gallery.txt"))"; return 1; fi
  kept_photos > "$OUT/kept-before.txt"
  test_gallery_shares nameless; save_shared nameless "photo that comes without its type, name or size," || return 1
  kept_photos > "$OUT/kept-after.txt"
  expect "It is in the journal" "$(comm -13 "$OUT/kept-before.txt" "$OUT/kept-after.txt" | grep -c .) file" "1 file"
}
newest_clip() {  # copies the newest clip of the diary to $1
  local at uri; at=$(mktemp -d); rm -f "$1"  # "su 0", because most of the full run talks to the phone without root, where "adb pull" gets nothing
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb exec-out "su 0 cat /data/data/$PKG/files/SQLite/$f 2>/dev/null" > "$at/$f"; [ -s "$at/$f" ] || rm -f "$at/$f"; done
  uri=$(python3 -c "import sqlite3, sys
for r in sqlite3.connect(sys.argv[1]).execute(\"SELECT local_uri FROM entry_media WHERE mime_type LIKE 'video%' ORDER BY updated_at DESC LIMIT 1\"): print(r[0])" "$at/wayfare.db" 2>/dev/null)
  uri="${uri#file://}"; case "$uri" in /*) ;; *) uri="/data/data/$PKG/files/$uri" ;; esac
  adb exec-out "su 0 cat '$uri' 2>/dev/null" > "$1"; [ -s "$1" ] || rm -f "$1"; rm -rf "$at"
}
clip_is() {  # as it is shown: phones, and the smaller copies too, often keep an upright clip lying on its side, with a note to turn it
  ffprobe -v error -select_streams v -show_streams -show_format -of json "$1" 2>/dev/null | python3 -c "import json, sys
try: clip = json.load(sys.stdin); v = clip['streams'][0]
except (ValueError, KeyError, IndexError): print('no clip'); sys.exit()
turned = [d['rotation'] for d in v.get('side_data_list', []) if 'rotation' in d] + [v.get('tags', {}).get('rotate', 0)]
sides = (v['width'], v['height'])
if int(float(turned[0])) % 180: sides = sides[::-1]
print('%s %dx%d, %.0f s' % (v['codec_name'], *sides, float(clip['format']['duration'])))"
}
big_clip() {  # a clip with as many bits as phones record comes in by the share menu, and is made smaller once it is saved
  local id was now i
  command -v ffmpeg > /dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq ffmpeg; } > "$OUT/ffmpeg.txt" 2>&1
  ffmpeg -v error -y -f lavfi -i "testsrc2=size=1080x1920:rate=30,noise=alls=30:allf=t" -f lavfi -i "sine=frequency=440" -t 6 -c:v libx264 -preset veryfast \
    -b:v 18M -maxrate 20M -bufsize 20M -pix_fmt yuv420p -c:a aac "$OUT/wf-big-clip.mp4" >> "$OUT/ffmpeg.txt" 2>&1
  was=$(stat -c %s "$OUT/wf-big-clip.mp4" 2>/dev/null || echo 0); id=$(into_gallery "$OUT/wf-big-clip.mp4" wf-big-clip.mp4)
  if [ -z "$id" ] || [ "$was" -lt 5000000 ]; then say "- A big clip is made smaller: FAIL (the test's own clip couldn't be made: $was bytes, number ${id:-none})"; return 1; fi
  adb shell am force-stop $PKG; sleep 1
  send_photo "$id" video/mp4 > "$OUT/share-big-clip-start.txt"; save_shared big-clip "a video clip" || return 1
  newest_clip "$OUT/clip-kept.mp4"; say "    kept: $(stat -c %s "$OUT/clip-kept.mp4" 2>/dev/null) bytes ($(clip_is "$OUT/clip-kept.mp4"))"
  if [ ! -s "$OUT/clip-kept.mp4" ]; then say "- A big clip is made smaller: FAIL (the test couldn't read the saved clip from the phone)"; return 1; fi
  adb logcat -c; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
  # Without a video chip a virtual phone makes a few pictures a second. The copy that is being written says whether it still works.
  local copy before=-1 still=0 gave=""
  for i in $(seq 1 60); do
    sleep 10; newest_clip "$OUT/clip-now.mp4"; now=$(stat -c %s "$OUT/clip-now.mp4" 2>/dev/null || echo 0)
    [ "$now" -gt 0 ] && [ $((now * 10)) -lt $((was * 8)) ] && break
    gave=$(adb logcat -d 2>/dev/null | grep "WayfareClip" | grep -o "Given up.*" | tail -1); [ -n "$gave" ] && break
    copy=$(adb shell "su 0 sh -c 'cat /data/data/$PKG/cache/Clips/*.mp4 2>/dev/null | wc -c'" | tr -d '\r ')
    if [ "$copy" = "$before" ]; then still=$((still + 1)); else still=0; fi
    before=$copy; [ $((i % 6)) = 0 ] && say "    after $((i * 10)) seconds the copy has $copy bytes; in front: $(adb shell dumpsys activity activities 2>/dev/null | grep -m1 -oE '(mResumedActivity|topResumedActivity).*' | cut -c1-120 | tr -d '\r')"
    [ $still -ge 12 ] && break
  done
  say "    after $((i * 10)) seconds: $now bytes instead of $was"
  adb logcat -d 2>/dev/null | grep -iE "WayfareClip|Transformer|ExportException" | grep -v " V " | tail -6 | cut -c1-200 | sed 's/^/    /' | tee -a "$SUM"
  # A virtual phone's video part may give nothing at all. Then Wayfare has to give up, and the clip has to be as it was.
  if [ -n "$gave" ]; then
    say "- A big clip is made smaller by the phone after it is saved: NOT CHECKED (this virtual phone's video part gives nothing back)"
    expect "Wayfare gives up by itself, and the clip is as it was" "$(cmp -s "$OUT/clip-kept.mp4" "$OUT/clip-now.mp4" && echo "the same file" || echo "another file")" "the same file"
    [ "$(alive)" = yes ] || { say "- Wayfare closed while it tried to make the clip smaller: FAIL"; crashlog big-clip; }
    return
  fi
  expect "A big clip is made smaller by the phone after it is saved" "$([ "$now" -gt 0 ] && [ $((now * 10)) -lt $((was * 8)) ] && echo smaller || echo "as big as before")" smaller
  expect "... and is still the whole clip, just as large" "$(clip_is "$OUT/clip-now.mp4")" "h264 1080x1920, 6 s"
  [ "$(alive)" = yes ] || { say "- Wayfare closed while it made the clip smaller: FAIL"; crashlog big-clip; }
}
different_pictures() {  # of these pictures: how many show something else in the clip's upper part (black ones don't count)
  local one part
  for one in "$@"; do
    part="crop=iw:ih*0.15:0:ih*0.18"
    [ "$(ffmpeg -v error -i "$one" -vf "$part,scale=1:1:flags=area,format=gray" -f rawvideo - 2>/dev/null | od -An -tu1 | tr -d ' ')" -gt 24 ] 2>/dev/null || continue
    ffmpeg -v error -i "$one" -vf "$part" -f md5 - 2>/dev/null
  done | sort -u | wc -l
}
clip_plays() {  # after big_clip: a tap opens the clip full screen, and it moves
  # The clip takes 6 seconds and an old virtual phone 2 to 3 for one picture, so two different pictures are enough. Its orientation isn't
  # judged: a virtual phone with Android 9 shows any clip with a "turn me" note on its side when the player gets its surface late (a bare
  # Media3 player does the same there, also with a clip that ffmpeg made; Android 14 shows both upright).
  local i
  flow clip-in-sight 110-clip-in-sight.yaml
  adb logcat -c; press '^Video clip 1 of 1' '^Video clip 1 of 1'
  for i in 1 2 3 4 5; do picture "110-clip-plays-$i"; done
  expect "A clip opens full screen" "$(texts | grep -q "Close photo" && echo yes || echo "no: $(texts | cut -c1-200)")" yes
  expect "... and plays" "$([ "$(different_pictures "$OUT"/screens/110-clip-plays-[1-5].png)" -ge 2 ] && echo "it moves" || echo "it stands still")" "it moves"
  [ "$(alive)" = yes ] || { say "- Wayfare closed while it played a clip: FAIL"; crashlog clip-plays; }
  adb logcat -d 2>/dev/null | grep -E "ExoPlaybackException|NoClassDefFound|ExoPlayerImplInternal.*rror" | head -4 | cut -c1-200 | sed 's/^/    /' | tee -a "$SUM"
  adb shell input keyevent 4; sleep 1
}
moment_box() {  # an open-ended journey, a moment with everything in it, clips, and a cover that is moved
  local today day zone
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  adb shell pm grant $PKG android.permission.RECORD_AUDIO; adb shell pm grant $PKG android.permission.CAMERA
  today=$(adb shell date +%F | tr -d '\r'); zone=$(adb shell date +%z | tr -d '\r'); day=$(date -d "$today -2 days" +%F)
  adb shell am force-stop $PKG
  adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=Open%20end%20trip&startsOn=$(date -d "$today -4 days" +%F)' $PKG" > /dev/null 2>&1
  flow open-end-journey 93-open-end-journey.yaml
  # The photo is two minutes older than the clip: the moment gets the earlier time of the two.
  python3 "$E2E/dated.py" "$E2E/fixtures/photos/two-people.jpg" "$OUT/wf-gallery-1.jpg" "${day}T22:38" "$zone"
  python3 "$E2E/dated.py" "$E2E/fixtures/photos/clip.mp4" "$OUT/wf-clip-2.mp4" "${day}T22:40" "$zone"
  say "    in the phone's gallery: $(into_gallery "$OUT/wf-gallery-1.jpg" wf-gallery-1.jpg), $(into_gallery "$OUT/wf-clip-2.mp4" wf-clip-2.mp4)"
  places_afresh
  flow photo-and-clip 94-photo-and-clip.yaml; two_chosen
  flow everything-in-sight 95-everything-in-sight.yaml
  flow clip-kept 96-clip-kept.yaml
  python3 "$E2E/dated.py" "$E2E/fixtures/photos/long-clip.mp4" "$OUT/wf-clip-0.mp4" "${today}T$(adb shell date +%H:%M | tr -d '\r')" "$zone"
  say "    in the phone's gallery: $(into_gallery "$OUT/wf-clip-0.mp4" wf-clip-0.mp4)"
  flow a-long-clip 94-photo-and-clip.yaml; two_chosen 1
  expect "A clip of 75 seconds isn't taken, and the app says why" "$(too_long_said)" "it says so"
  flow record-a-clip 97-record-a-clip.yaml; camera_takes
  if [ $CAMERA_BROKE = yes ]; then say "- A recorded clip in the moment box: NOT CHECKED (this virtual phone's own camera app crashed while it saved the clip)"
  else flow recorded-clip-kept 98-recorded-clip-kept.yaml; fi
  flow cover-page 100-cover-page.yaml; picture 100-cover-page
  adb shell input swipe 540 420 540 1000 800; sleep 1; picture 100-cover-pulled-down
  expect "A finger moves the cover's photo" "$(differ 100-cover-page 100-cover-pulled-down)" "another picture"
  flow cover-moved 101-cover-moved.yaml
  expect "Where it was moved to is kept" "$(cover_kept 'Open end trip')" '.*"focus":\{"[^"]+":\[50,0\]\}.*'
  adb shell am force-stop $PKG
  adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=Cover%20trip&startsOn=$today' $PKG" > /dev/null 2>&1
  flow new-journey-cover 102-new-journey-cover.yaml; two_chosen 1; sleep 4; picture 102-new-journey-cover
  adb shell input swipe 540 330 540 40 800; sleep 1; picture 102-new-journey-cover-pushed-up
  expect "A finger moves a new journey's cover" "$(differ 102-new-journey-cover 102-new-journey-cover-pushed-up)" "another picture"
  flow new-journey-cover-moved 103-new-journey-cover-moved.yaml
  expect "... and that is kept too" "$(cover_kept 'Cover trip')" '.*"focus":\{"[^"]+":\[50,[0-9]+(\.[0-9])?\]\}.*'
}
moments_kept() {  # the moments with photos in the diary on the phone, by time: 10:30 2 photos | 12:00 1 photo 1 voice 240
  local at f; at=$(mktemp -d)
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb pull "/data/data/$PKG/files/SQLite/$f" "$at/" > /dev/null 2>&1; done
  python3 - "$at/wayfare.db" <<'PY'
import sqlite3, sys
q = """SELECT strftime('%H:%M', e.recorded_at), sum(m.mime_type LIKE 'image%') AS photos, sum(m.mime_type LIKE 'audio%'),
  (SELECT group_concat(CAST(x.amount AS INTEGER)) FROM expenses x WHERE x.entry_id = e.id), e.mood, e.place_name
  FROM entries e JOIN entry_media m ON m.entry_id = e.id GROUP BY e.id HAVING photos > 0 ORDER BY e.recorded_at"""
try: print(' | '.join(' '.join(str(x) for x in row if x not in (None, 0, '')) for row in sqlite3.connect(sys.argv[1]).execute(q)))
except sqlite3.Error as e: print('no answer:', e)
PY
  rm -rf "$at"
}
keyboard_stays() {  # typing the first words of a new journey, again and again: the keyboard stays open until Back closes it
  local rounds=${DEAD_WAIT:-$1} n today watch from since bad=0 left=0 placed=0 changes gps; today=$(adb shell date +%F | tr -d '\r')
  # The phone needs to know where it is. (In the full set a slow walk is fed already.)
  if [ -z "${GPS_PID:-}" ]; then ( while :; do adb emu geo fix 77.5946 12.9716 12 > /dev/null 2>&1; sleep 4; done ) & gps=$!; fi
  for n in $(seq "$rounds"); do
    adb shell am force-stop $PKG; since=$(adb shell "date '+%m-%d %H:%M:%S.000'" | tr -d '\r')
    adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=Typing%20$n&startsOn=$today&endsOn=$today' $PKG" > /dev/null 2>&1
    from=$(date +%s)
    adb shell 'while :; do echo "$(date +%s.%N | cut -c1-12) $(dumpsys input_method | grep -oE "mInputShown=[a-z]+" | head -1)"; sleep 0.3; done' > "$OUT/keyboard-$n.txt" 2>/dev/null & watch=$!
    run_flow "typing-$n" 110-typing-a-first-moment.yaml || say "    round $n: the words could not be typed: $(grep -E '\[Failed\]' "$OUT/typing-$n.log" | head -1 | cut -c1-200)"
    sleep 4; kill $watch 2>/dev/null; wait $watch 2>/dev/null
    changes=$(tr -d '\r' < "$OUT/keyboard-$n.txt" | awk -v from="$from" 'NF > 1 { sub("mInputShown=", "", $2); if ($2 != was) printf "%s%s at %.1f s", (n++ ? ", " : ""), ($2 == "true" ? "open" : "closed"), $1 - from; was = $2 }')
    # What a person sees: is it open now, a few seconds after the last letter?
    picture "110-typing-$n"
    case "$changes" in *open*closed*) bad=$((bad + 1)) ;; *open*) ;; *) bad=$((bad + 1)) ;; esac
    # Meanwhile the place came by itself: that is what used to close the keyboard, so a round without it says nothing.
    if somewhere "Remove place"; then placed=$((placed + 1)); else changes="$changes; no place came by itself"; fi
    picture "110-placed-$n"
    adb logcat -d -v time -T "$since" 2>/dev/null | tr -d '\r' | grep -E "ImeTracker|InputMethodManager_LC" > "$OUT/keyboard-$n-why.txt"
    adb shell input keyevent KEYCODE_BACK; sleep 2
    if adb shell dumpsys activity activities 2>/dev/null | grep ResumedActivity | grep -q "$PKG"; then changes="$changes; Back stayed in Wayfare"; else changes="$changes; Back LEFT Wayfare"; left=$((left + 1)); fi
    say "    round $n: keyboard $changes"
    grep -iE "hide|cancel|fail" "$OUT/keyboard-$n-why.txt" | cut -c1-200 | head -6 | sed 's/^/      /' | tee -a "$SUM"
  done
  if [ $bad = 0 ] && [ $left = 0 ]; then say "- The keyboard stays open while the first words of a journey are typed: PASS ($rounds times)"
  else say "- The keyboard stays open while the first words of a journey are typed: FAIL ($bad of $rounds times it closed or never opened; $left times Back left Wayfare)"; fi
  if [ $placed = "$rounds" ]; then say "- ... and the place came by itself all the same: PASS ($rounds times)"; else say "- ... and the place came by itself all the same: FAIL ($placed of $rounds times)"; fi
  if [ -n "${gps:-}" ]; then kill "$gps" 2>/dev/null; wait "$gps" 2>/dev/null; fi
}
sorting() {  # photos of three times become three moments: by a tap, dragged with a finger, added to, and kept when Android closes the app
  local today day zone i=0 at from
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  adb shell pm grant $PKG android.permission.RECORD_AUDIO; adb shell pm grant $PKG android.permission.CAMERA
  today=$(adb shell date +%F | tr -d '\r'); zone=$(adb shell date +%z | tr -d '\r'); day=$(date -d "$today -2 days" +%F)
  adb shell am force-stop $PKG
  adb shell "am start -W -a android.intent.action.VIEW -d 'wayfare://trip/new?title=Open%20end%20trip&startsOn=$(date -d "$today -4 days" +%F)' $PKG" > /dev/null 2>&1
  flow open-end-journey 93-open-end-journey.yaml
  for at in 10:30 10:32 11:30 12:00; do
    i=$((i + 1)); python3 "$E2E/dated.py" "$E2E/fixtures/photos/two-people.jpg" "$OUT/wf-gallery-$i.jpg" "${day}T$at" "$zone"
    say "    in the phone's gallery: $at is $(into_gallery "$OUT/wf-gallery-$i.jpg" wf-gallery-$i.jpg)"
  done
  places_afresh
  flow four-photos 106-four-photos.yaml; two_chosen 4
  flow sorted-by-time 107-sorted-by-time.yaml
  # A finger holds the photo of 10:32 and takes it to the moment of 11:30. A quick movement only scrolls the page.
  from=$(place '^Photo 2, 10:32'); (sleep 4; picture 107-dragging) & drag $from $(place '^Photo 1, 11:30'); wait $!; sleep 1
  expect "A photo dragged to another moment" "$(screen now | grep -oE 'Moved to 11:30' | head -1)" "Moved to 11:30"
  from=$(place '^Photo 1, 10:32'); at=$(place '^Join 12:00'); drag $from 540 "${at#* }"; sleep 1; picture 107-dropped-between
  expect "... and between two moments, where it becomes one of its own" "$(screen now | grep -oE 'New moment at 10:32|Save 4 moments' | sort -u | paste -sd' ' -)" "New moment at 10:32 Save 4 moments"
  flow the-floating-menu 108-the-floating-menu.yaml
  sleep 2; adb shell am force-stop $PKG
  flow sorted-after-a-restart 109-sorted-after-a-restart.yaml
  # The journey's own zone is the phone's; the emulator goes by world time unless it is told otherwise.
  expect "The diary has the four moments, each with its photo, the last one with everything added" "$(moments_kept)" \
    "10:30 1 \| 10:32 1 \| 11:30 1 \| 12:00 1 1 240 .*Wow Bengaluru"
}
camera_old_android() {  # Android 7 to 9: "Take photo" opens the camera there too (before 1.1.0 it couldn't), and the photo is kept
  [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -lt 29 ] || return
  adb shell pm revoke $PKG android.permission.CAMERA > /dev/null 2>&1; adb shell pm revoke $PKG android.permission.WRITE_EXTERNAL_STORAGE > /dev/null 2>&1
  kept_photos > "$OUT/kept-before.txt"
  flow camera-old-android 84-camera-old-android.yaml
  camera_takes
  if [ $CAMERA_BROKE = yes ]; then say "- Android 7 to 9: a photo taken with the camera is in the journal: NOT CHECKED (Wayfare opened the camera; this virtual phone's own camera app broke)"; return; fi
  flow camera-old-android-kept 71-photo-kept.yaml
  kept_photos > "$OUT/kept-after.txt"
  expect "Android 7 to 9: a photo taken with the camera is in the journal" "$(comm -13 "$OUT/kept-before.txt" "$OUT/kept-after.txt" | grep -c .) file" "1 file"
}
first_time() {
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  take_back RECORD_AUDIO CAMERA POST_NOTIFICATIONS; open_wayfare
  flow voice-refused 65-voice-refused.yaml
  flow voice-note 66-voice-note.yaml
  sleep 6; expect "While a voice note records, the microphone is on" "$(microphone)" on
  flow voice-note-kept 67-voice-note-kept.yaml
  expect "... and off again afterwards" "$(microphone)" off
  adb shell am force-stop $PKG; open_wayfare
  flow voice-left 68-voice-left.yaml
  sleep 3; expect "Left while recording: the microphone goes off" "$(microphone)" off
  adb shell am force-stop $PKG; open_wayfare
  flow camera-refused 69-camera-refused.yaml
  flow camera-allowed 70-camera-allowed.yaml
  camera_takes
  flow photo-kept 71-photo-kept.yaml
  adb shell am force-stop $PKG; open_wayfare
  flow reminder-asks 72-reminder-asks.yaml
  media_kept > "$OUT/media-kept.txt"; sed 's/^/    kept: /' "$OUT/media-kept.txt" | tee -a "$SUM"
  expect "The diary keeps one voice note and one photo, each with its file" \
    "$(awk '$2 > 500 { print $1 }' "$OUT/media-kept.txt" | cut -d/ -f1 | sort | paste -sd' ' -)" "audio image"
  long_voice
}
if [ "$CHECKS" = large-text ]; then
  keyboard plan-sheet '^Add plan$'
  flow expense 02-expense.yaml; keyboard expense-sheet '^Add ₹'
  flow budget-edit 22-budget-edit.yaml; flow moment-when 24-moment-when.yaml
  flow pack 23-pack.yaml; flow plan-move 25-plan-move.yaml
  flow large-text-panels 76-large-text-panels.yaml
  open_page "" home
  for p in find safety settings journal profile passport badges wrapped trip/new feedback guidelines; do open_page "$p" "$(echo $p | tr / -)"; done
  adb shell pm grant $PKG android.permission.ACCESS_FINE_LOCATION; adb shell pm grant $PKG android.permission.ACCESS_COARSE_LOCATION
  flow large-text-journey 77-large-text-journey.yaml
  adb shell wm size reset; adb shell wm density reset; adb shell settings put system font_scale 1.0; sleep 3
  short_run_ends
fi
if [ "$CHECKS" = first-time ]; then first_time; short_run_ends; fi
if [ "$CHECKS" = moment-box ]; then moment_box; short_run_ends; fi
if [ "$CHECKS" = sorting ]; then sorting; short_run_ends; fi
if [ "$CHECKS" = keyboard-stays ]; then keyboard_stays 10; short_run_ends; fi
if [ "$CHECKS" = photos ]; then
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  # The camera last: an Android 9 virtual phone can switch itself off while its camera is open.
  from_the_gallery; nameless_photo; big_clip; clip_plays; camera_old_android; short_run_ends
fi
# When Android reopens an app it closed, it first repeats what the app was opened with the last time: a
# used link, share, shortcut, widget tap or notification must then be a normal start. What was tapped just
# now comes right after that, before the app's own code runs, and must arrive. Both are the start screen's
# work (withFreshStart in app.config.ts).
shows() {  # pattern: waits up to about half a minute for it
  for _ in $(seq 1 10); do texts | grep -qE "$1" && return 0; sleep 1; done
  return 1
}
icon() {  # opens Wayfare the way its icon does
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n $PKG/.MainActivity > /dev/null 2>&1
}
journeys_and_not() {  # pattern: Journeys is open, and a few seconds later still
  shows "Device test trip" || return 1
  sleep 4; local now; now=$(texts)
  echo "$now" | grep -q "Device test trip" && ! echo "$now" | grep -qE "$1"
}
mark() { adb shell dumpsys shortcut 2>/dev/null | tr -d '\r' | grep -oE '/quick/moment\?k=[0-9a-f]+' | head -1 | sed 's/.*k=//'; }
link() { adb shell am force-stop $PKG; adb shell am start -W -a android.intent.action.VIEW -d "$1" $PKG > /dev/null 2>&1; }
old_tap() {  # what, pattern of the page it opened: closed by Android and opened from the icon
  if ! shows "$2"; then say "- $1: FAIL (a fresh tap did not open its page) · on screen: $(texts)"; crashlog old-tap; return; fi
  if ! closed_by_android; then say "- Note: Android would not close the app, so this wasn't checked: $1"; return; fi
  icon
  if journeys_and_not "$2"; then say "- $1: PASS"; else say "- $1: FAIL · on screen: $(texts)"; crashlog old-tap; fi
}
arrives() {  # what, pattern of the page it opens, command: Android has just closed the app when this comes in
  local what="$1" page="$2"; shift 2
  adb shell am force-stop $PKG; icon
  if ! shows "Device test trip" || ! closed_by_android; then say "- Note: Android would not close the app, so this wasn't checked: $what"; return; fi
  "$@" > /dev/null 2>&1
  if shows "$page"; then say "- $what: PASS"; else say "- $what: FAIL · on screen: $(texts)"; crashlog arrives; fi
}
# "New moment" goes to the journey that is on the road, its box ready to write in; with none, to today's page of the diary.
DIARY="My diary|rename your diary"
WRITE="What happened\? Sights"
taps_from_outside() {
  link "wayfare://quick/moment"
  old_tap "A used link is a normal start later" "$WRITE"
  adb shell am force-stop $PKG; sleep 1; send_photo "$(gallery_id wf-screenshot.png)" image/png > /dev/null
  old_tap "A share from before is a normal start later" "Save moment"
  # The list of recent apps starts an app that was left with Back again with its old link, and says so with this flag.
  adb shell am force-stop $PKG; adb shell am start -W -f 0x10100000 -a android.intent.action.VIEW -d "wayfare://quick/moment" $PKG > /dev/null 2>&1
  if journeys_and_not "$WRITE"; then say "- From the list of recent apps, a used link is a normal start: PASS"; else say "- From the list of recent apps, a used link is a normal start: FAIL · on screen: $(texts)"; crashlog recents; fi
  arrives "A photo shared right after Android closed the app arrives" "Save moment" send_photo "$(gallery_id wf-screenshot.png)" image/png
  arrives "A shortcut tapped right after Android closed the app works" "$WRITE" adb shell am start -a android.intent.action.VIEW -d "wayfare://quick/moment?k=$(mark)" $PKG
  arrives "A notification tapped right after Android closed the app opens its page" "Appearance" \
    adb shell "am start -n $PKG/.MainActivity --es google.message_id device-check-0 --es title Reminder --es message Hello --es body '{\"url\":\"/settings\"}'"
  # Shortcuts, widgets and notifications also carry marks that work once: builds up to 11 have no such start screen.
  used=$(mark)
  if [ -z "$used" ]; then
    say "- Shortcuts carry a mark that works once: FAIL (no mark on them)"
  else
    link "wayfare://quick/moment?k=$used"
    old_tap "A used shortcut or widget tap is a normal start later" "$WRITE"
    next=$(mark)
    if [ -n "$next" ] && [ "$next" != "$used" ]; then say "- The next tap gets a new mark: PASS"; else say "- The next tap gets a new mark: FAIL (still ${next:-none})"; fi
    # Tapped twice with Wayfare open in the background: what the first tap opened stays open.
    icon; shows "Device test trip"; next=$(mark)
    adb shell input keyevent KEYCODE_HOME; sleep 2
    tap="am start -a android.intent.action.VIEW -d 'wayfare://quick/moment?k=$next' $PKG"
    adb shell "$tap; $tap" > /dev/null 2>&1
    if shows "$WRITE" && sleep 4 && texts | grep -qE "$WRITE"; then say "- A double tap on a widget button counts as one: PASS"; else say "- A double tap on a widget button counts as one: FAIL · on screen: $(texts)"; crashlog double-tap; fi
  fi
  adb shell am force-stop $PKG
  adb shell "am start -W -n $PKG/.MainActivity --es google.message_id device-check-1 --es title Reminder --es message Hello --es body '{\"url\":\"/settings\"}'" > /dev/null 2>&1
  old_tap "An old notification doesn't open its page again" "Appearance"
}
if [ "$CHECKS" = shortcuts ]; then
  link "wayfare://quick/moment"
  if shows "$DIARY" && ! texts | grep -qE "$WRITE"; then say "- New moment with no journey on the road opens today's diary page: PASS"; else say "- New moment with no journey on the road opens today's diary page: FAIL · on screen: $(texts)"; fi
  flow half-written 31-half-written.yaml; closed_by_android; flow half-written-again 32-half-written-again.yaml
  say "    in the phone's gallery: $(into_gallery screenshot.png wf-screenshot.png)"
  taps_from_outside; short_run_ends
fi
if [ "$CHECKS" = long-voice ]; then
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  adb shell pm grant $PKG android.permission.RECORD_AUDIO; long_voice; short_run_ends
fi
if [ "$CHECKS" = all ]; then
keyboard plan-sheet '^Add plan$'
flow expense 02-expense.yaml
keyboard expense-sheet '^Add ₹'
flow second-journey 03-second-journey.yaml
# "Is All trips open?" = does the screen reader find its header (hidden while it is closed).
listopen() { texts | grep -q "ALL TRIPS" && echo open || echo closed; }
before=$(listopen)
flow light-swipe 04-light-swipe.yaml
after=$(listopen)
if [ "$before" = closed ] && [ "$after" = closed ]; then say "- Light swipe keeps All trips closed: PASS"; else say "- Light swipe keeps All trips closed: FAIL (before: $before, after: $after)"; fi
flow firm-swipe-opens-list 05-firm-swipe.yaml
if [ "$(listopen)" = closed ]; then say "- Back closes All trips: PASS"; else say "- Back closes All trips: FAIL"; fi

two_accounts
fi  # CHECKS

# ---- Release checks 5 and 6: route recording and live location, independently. ----
adb shell pm grant $PKG android.permission.ACCESS_FINE_LOCATION > /dev/null 2>&1
adb shell pm grant $PKG android.permission.ACCESS_COARSE_LOCATION > /dev/null 2>&1
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS > /dev/null 2>&1
# Feed the emulator's GPS a slow walk so the route and live link get real fixes, 12 m high (without a height it says 0).
( lat=12.9716; i=0
  while :; do adb emu geo fix "77.$((5946 + i))" "$lat" 12 > /dev/null 2>&1; i=$(( (i + 3) % 900 )); sleep 5; done ) &
GPS_PID=$!
gps_at() {  # longitude, latitude, height: the emulator's next position. geo-fix.txt keeps its answer and what the phone then knows
  { printf '%s geo %s: ' "$(date -u +%H:%M:%S)" "$*"; adb emu geo fix "$@" 2>&1 | tr -d '\r' | tr '\n' ' '; echo; } >> "$OUT/geo-fix.txt"
  sleep 5
  adb shell dumpsys location 2>/dev/null | tr -d '\r' | grep -oE "Location\[(gps|fused|network) [^]]*" | sort -u | cut -c1-220 | sed 's/^/    /' >> "$OUT/geo-fix.txt"
}
walk_after_a_flight() {  # low, then 11 km away and 900 m up. Android 14's phone goes on saying the old height for 45 s, 16's doesn't
  local k
  kill -STOP "$GPS_PID"  # the slow walk stands still meanwhile, or the positions of both would mix; its caller lets it go on
  for k in $(seq 0 7); do gps_at "77.$((5900 + k * 5))" 12.9750 "$((10 + k * 2))"; done
  for k in $(seq 0 13); do gps_at "77.$((7000 + k * 5))" 12.9750 "$((900 + k * 5))"; done
}
location_off_and_on() {  # while a route records; it is on again 11 km further
  local k
  echo "location off $(adb shell cmd location set-location-enabled false 2>&1 | tr -d '\r')" >> "$OUT/geo-fix.txt"; sleep 10
  echo "location on $(adb shell cmd location set-location-enabled true 2>&1 | tr -d '\r')" >> "$OUT/geo-fix.txt"
  for k in $(seq 0 5); do gps_at "77.$((8000 + k * 5))" 12.9750 "$((960 + k * 5))"; done
}
route_points() {  # every position in the diary on the phone: time, place, height, accuracy
  local at f; at=$(mktemp -d)  # not beside the results: those can be downloaded
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb pull "/data/data/$PKG/files/SQLite/$f" "$at/" > /dev/null 2>&1; done
  python3 - "$at/wayfare.db" <<'PY'
import sqlite3, sys
try:
    for row in sqlite3.connect(sys.argv[1]).execute('SELECT substr(recorded_at, 12, 8), latitude, longitude, altitude_m, accuracy_m FROM track_points ORDER BY recorded_at'): print(*row)
except sqlite3.Error as e: print('no answer:', e)
PY
  rm -rf "$at"
}
svcnow() {
  adb shell dumpsys activity services $PKG 2>/dev/null | tr -d '\r' > "$OUT/services-now.txt"
  # Running = Wayfare's location service is a foreground service (the notification people see).
  awk '/ServiceRecord/ { inloc = ($0 ~ /[Ll]ocation/) } inloc && /isForeground=true/ { found = 1 } END { exit !found }' \
    "$OUT/services-now.txt" && echo running || echo stopped
}
locsvc() {  # wanted state -> the location service's state, given up to 20 s to get there
  local s
  for i in $(seq 1 10); do s=$(svcnow); [ "$s" = "$1" ] && break; sleep 2; done
  cp "$OUT/services-now.txt" "$OUT/services-$(date +%s).txt" 2>/dev/null
  echo "$s"
}
liveview() { python3 "$E2E/live_check.py" view "$1" 2>&1; }
if [ "$CHECKS" = all ]; then
# Off means Google's "turn on location accuracy" pop-up comes first (sub/live-on.yaml answers it).
say "    network location: $(adb shell dumpsys location 2>/dev/null | tr -d '\r' | awk '/network provider/ {p=1} p && /enabled=|\[u0\]|enabled:/ {print; exit}' | cut -c1-120), allowed: $(adb shell cmd location providers 2>/dev/null | tr -d '\r' | head -3 | paste -sd' ' -)"
flow route-and-live-on 14-route-and-live-on.yaml
grep -iE "location .?accuracy|turn on" "$OUT/route-and-live-on.log" | head -4 | cut -c1-200 | sed 's/^/    live-on pop-up: /' | tee -a "$SUM" > /dev/null
LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
expect "Location service running with route + live" "$(locsvc running)" running
expect "Live link shows a position" "$(liveview "$LIVE_ID")" "active lat=set"
# Check 5, "after restart": the app is closed from the recent-apps list (force-stopped) and opened
# again. The journey still says it is recording, so the phone should be recording too.
adb shell am force-stop $PKG; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 30
expect "Route + live resume after the app is closed and reopened" "$(locsvc running)" running
flow recording-pill-opens-route 29-recording-pill.yaml
flow route-off-live-stays 15-route-off-live-stays.yaml
expect "Location service still running for live only" "$(locsvc running)" running
expect "Live link still on after route stopped" "$(liveview "$LIVE_ID")" "active lat=set"
adb shell svc wifi disable; adb shell svc data disable; sleep 3
flow live-stop-offline-stops-here 16-live-stop-offline.yaml
waitnet
expect "Live link after the offline stop (still on, or already ended by the retry)" "$(liveview "$LIVE_ID")" "active lat=set|ended lat=null"
flow live-stop-online 17-live-stop-online.yaml
# The phone stops at once; the link page may say "ended" a little later when the server answers
# a background retry (the network was just switched back on). Give it up to 2 minutes.
for i in $(seq 1 24); do liveview "$LIVE_ID" | grep -q "ended lat=null" && break; sleep 5; done
expect "Ended live link hides the position" "$(liveview "$LIVE_ID")" "ended lat=null"
sleep 3
expect "Location service stopped with nothing active" "$(locsvc stopped)" stopped
# Journey wrapped needs a tracked journey: record a Precise route for a while, then open the story.
flow precise-route 30a-precise-route.yaml
walk_after_a_flight
flow journey-wrapped 30-journey-wrapped.yaml; kill -CONT "$GPS_PID"
if grep -q "Flow journey-wrapped: FAIL" "$SUM"; then head -3 "$OUT/geo-fix.txt" 2>/dev/null | cut -c1-160 | sed 's/^/    gps: /' | tee -a "$SUM" > /dev/null; fi
sleep 3
expect "Location service stopped after the Precise route" "$(locsvc stopped)" stopped
fi  # CHECKS

# ---- A live link that runs out by itself: nobody taps Stop sharing, and the phone must still stop
# using location. The shortest link lasts an hour, so the phone's clock is put 5 hours ahead (the
# link is for 4), and back afterwards. Only the phone's clock moves; the server's doesn't.
phone_clock() {  # seconds ahead of the real time
  adb shell date -u "@$(( $(date +%s) + $1 ))" > /dev/null 2>&1; sleep 2
  local off=$(( $(adb shell date +%s | tr -d '\r') - $(date +%s) - $1 ))
  if [ "${off#-}" -gt 60 ]; then say "    WARNING: the phone's clock couldn't be set ($off s off), so the checks below mean nothing"; fi
}
locnote() {  # what the location notification says now
  adb shell dumpsys notification --noredact 2>/dev/null | tr -d '\r' | grep -oE "Recording your route · sharing live location|Recording your trip route|Sharing your live location" | head -1
}
adb root > /dev/null 2>&1; sleep 3; adb wait-for-device; adb shell settings put global auto_time 0

# ---- A connection that dies without a word: a tunnel, a hill road, a network that forgot it. The phone is online, but
# what Wayfare sends over the connection it has open gets lost, and nobody says so. Android keeps such a connection for
# a quarter of an hour and longer, and until December 2026 every retry went into it: a stopped live link went on showing
# its last place, and the backup waited. Here exactly the open connections are cut; new ones work.
open_lines() {  # the phone's end (port) of each connection Wayfare has open to a server
  local uid hex; uid=$(adb shell dumpsys package $PKG 2>/dev/null | tr -d '\r' | grep -oE '(userId|appId|uid)=[0-9]+' | head -1 | cut -d= -f2)
  adb shell "cat /proc/net/tcp /proc/net/tcp6" 2>/dev/null | tr -d '\r' \
    | awk -v uid="$uid" '$8 == uid && $4 == "01" && $3 ~ /:01BB$/ { n = split($2, at, ":"); print at[n] }' \
    | while read -r hex; do echo $((16#$hex)); done | sort -un
}
CUT=""
lines_rule() {  # -I puts the cut in, -D takes it out again; then the port
  local t
  for t in iptables ip6tables; do
    adb shell "$t -w $1 OUTPUT -p tcp --sport $2 -j DROP; $t -w $1 INPUT -p tcp --dport $2 -j DROP" >> "$OUT/cut-lines.txt" 2>&1
  done
}
cut_lines() {  # label
  local port now; now=$(open_lines)
  for port in $now; do lines_rule -I "$port"; done
  CUT="$CUT $(echo $now)"
  if [ -n "$now" ]; then say "    $1: cut without a word, ports $(echo $now)"; else say "- $1: FAIL (no connection was open, so nothing was checked)"; fi
}
mend_lines() { local port; for port in $CUT; do lines_rule -D "$port"; done; CUT=""; }
gets_through() {  # label, seconds it may take, what it must print, command: how long it took since $asked
  local label="$1" most="$2" wanted="$3" got; shift 3
  while :; do
    got=$("$@")
    if echo "$got" | grep -qE "^($wanted)\$"; then say "- $label: PASS (after $((SECONDS - asked)) s)"; return; fi
    if [ $((SECONDS - asked)) -ge "$most" ]; then say "- $label: FAIL (after $((SECONDS - asked)) s still: $got)"; return; fi
    sleep 5
  done
}
moments() { python3 "$E2E/live_check.py" moments 2>&1; }
dead_line() {
  local before asked link_pid
  flow back-up-first 44-back-up.yaml
  flow live-on-line-1 37-live-only-on.yaml
  LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1); before=$(moments)
  expect "A live link is on, and its connection is about to die" "$(liveview "$LIVE_ID")" "active lat=set"
  cut_lines "The app's first connection"
  flow live-stop-dead-line 17-live-stop-online.yaml; asked=$SECONDS
  gets_through "Stopped over a dead connection, the link ends on the server" "${DEAD_WAIT:-120}" "ended lat=null" liveview "$LIVE_ID" &
  link_pid=$!
  flow moment-dead-line 56-written-while-running.yaml
  gets_through "... and a moment written after that is backed up" "${DEAD_WAIT:-240}" "$((before + 1))" moments
  wait $link_pid
  if [ "$CHECKS" = dead-line ]; then
    # The new connection dies as well, minutes later. The first one may not be asked again too soon.
    flow live-on-line-2 sub/live-on.yaml
    LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
    expect "A second live link is on" "$(liveview "$LIVE_ID")" "active lat=set"
    cut_lines "The app's second connection"
    flow live-stop-dead-again 17-live-stop-online.yaml; asked=$SECONDS
    gets_through "Stopped when both connections had died, the link ends" "${DEAD_WAIT:-480}" "ended lat=null" liveview "$LIVE_ID"
  fi
  adb exec-out screencap -p > "$OUT/screens/56-after-dead-lines.png"
  mend_lines
  flow moment-dead-line-gone 57-delete-moment-again.yaml
  adb shell am force-stop $PKG
}
dead_line_away() {  # a route and a live link are on, and the phone goes into a pocket: positions have to go on
  local from asked
  LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
  adb shell input keyevent KEYCODE_HOME; sleep 3
  cut_lines "The app's connection, with the app off the screen"; from=$(date +%s); asked=$SECONDS
  gets_through "With the app off the screen, a new position still reaches the live link" "${DEAD_WAIT:-240}" yes python3 "$E2E/live_check.py" since "$LIVE_ID" "$from"
  mend_lines
}
stop_over_dead_line() {  # number: a live link is on, its connection is cut, and then it is stopped
  LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
  expect "Live link $1 is on, and its connection is about to die" "$(liveview "$LIVE_ID")" "active lat=set"
  cut_lines "The app's connection, link $1"
  flow "live-stop-dead-line-$1" 17-live-stop-online.yaml; sleep 45
  say "    45 seconds after the stop, link $1 says: $(liveview "$LIVE_ID")"
}
close_and_reopen() {  # what the recent-apps screen calls for a card that is swiped away; then a tap on the app's icon
  local task process; process=$(adb shell pidof $PKG | tr -d '\r')
  adb shell input keyevent KEYCODE_HOME; sleep 3
  task=$(adb shell am stack list | tr -d '\r' | grep -oE "taskId=[0-9]+: $PKG/" | grep -oE '[0-9]+' | head -1)
  adb shell am stack remove "$task"; sleep 5
  say "    Swiped away (task $task): its process was $process, now: $(adb shell pidof $PKG | tr -d '\r')"
  adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
}
dead_line_ways_out() {  # what helps in a version without the second line: closing Wayfare, or flight mode on and off
  local asked
  flow live-on-line-1 37-live-only-on.yaml; stop_over_dead_line 1
  close_and_reopen; asked=$SECONDS
  gets_through "Closed and opened again, the stopped link ends" "${DEAD_WAIT:-120}" "ended lat=null" liveview "$LIVE_ID"
  # The same while a route is being recorded: Android keeps the closed app's process then, and its connection with it.
  flow route-on-line-2 30a-precise-route.yaml
  flow live-on-line-2 37a-live-on-with-route.yaml; stop_over_dead_line 2
  close_and_reopen; sleep 60
  say "    A minute after that, with a route recording, link 2 says: $(liveview "$LIVE_ID")"
  adb shell cmd connectivity airplane-mode enable; sleep 10; adb shell cmd connectivity airplane-mode disable; asked=$SECONDS
  gets_through "Flight mode on and off, the stopped link ends" "${DEAD_WAIT:-120}" "ended lat=null" liveview "$LIVE_ID"
  flow route-off-line-2 39-route-off-again.yaml
  mend_lines; adb shell am force-stop $PKG
}
# ---- The clock set back by hand while a route is being recorded, as on arrival in another country. The next position
# then carries an earlier time than the last one. How many came from Android, and how many were handed on to Wayfare?
# This fails until the next store build: expo-location leaves out a position whose time is not later than the last one's
# (WHATS_LEFT.md, "The next store build"). Only this check says so; it isn't part of "all".
heard() {  # label, seconds
  adb logcat -c; sleep "$2"; adb logcat -d > "$OUT/logcat-heard.txt" 2>/dev/null
  # One position is announced up to three times within a few thousandths of a second, and handed on once.
  CAME=$(grep "Handling intent with task name 'wayfare-trip-tracking'" "$OUT/logcat-heard.txt" | cut -c1-14 | sort -u | grep -c .)
  REACHED=$(grep "Handling job with task name 'wayfare-trip-tracking'" "$OUT/logcat-heard.txt" | cut -c1-14 | sort -u | grep -c .)
  say "    $1: in $2 seconds $CAME positions came, $REACHED reached Wayfare${3:+$("$3")}"
}
goes_on() {  # label: at least half of what came since the last heard() reached Wayfare
  if [ "$CAME" -ge 3 ] && [ $((REACHED * 2)) -ge "$CAME" ]; then say "- $1: PASS ($REACHED of $CAME)"; else say "- $1: FAIL ($REACHED of $CAME)"; fi
}
clock_back_route() {
  adb logcat -G 8M > /dev/null 2>&1
  flow precise-route-clock 30a-precise-route.yaml
  adb shell input keyevent KEYCODE_HOME; heard "The clock is right" 60
  phone_clock 18000; heard "Five hours ahead" 60
  phone_clock 0; sleep 5; heard "Set back to the right time" 90
  goes_on "The route goes on after the clock was set back"
  phone_clock 18000; heard "Five hours ahead again" 45
  adb shell am force-stop $PKG; phone_clock 0
  adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 20; heard "Set back while Wayfare was closed, then opened" 60
  goes_on "The route goes on after the clock was set back with Wayfare closed"
  # What helps someone until then? The phone still had an old position from five hours ahead; by now it has newer ones.
  adb shell am force-stop $PKG; sleep 2
  adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 20; heard "Closed and opened once more" 60
  goes_on "Closing and opening Wayfare once more helps"
  phone_clock 18000; heard "Five hours ahead, the last time" 45; phone_clock 0
  adb reboot; sleep 20; adb wait-for-device
  for i in $(seq 1 60); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 5; done
  sleep 40; adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; adb logcat -G 8M > /dev/null 2>&1
  adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 30; heard "The phone restarted, Wayfare opened" 60
  goes_on "Restarting the phone helps"
  flow route-off-clock 39-route-off-again.yaml
}
# ---- Android's allowance. An app that isn't on the screen gets half an hour a day for "expedited jobs", and since
# Android 16 also while its location service runs (developer.android.com/about/versions/16/behavior-changes-all). Expo
# hands every position to Wayfare in such a job. Once the time is used up, Android refuses the next one without a word,
# and the route has a hole. What counts is how long Wayfare holds on to each position. So far it doesn't come to that:
# each position Android hands over makes Wayfare an exception for some minutes (docs/state-machines/WAYFARE.md). A charging
# phone has no limit, and an emulator counts as charging: so it is unplugged here, and the allowance made half as long.
used() {  # how long Wayfare held on to the positions of the last heard(), and what Android has counted so far
  adb shell dumpsys jobscheduler 2>/dev/null | tr -d '\r' > "$OUT/jobs-now.txt"
  python3 - "$OUT/logcat-heard.txt" "$OUT/jobs-now.txt" "$PKG" <<'PY'
import re, sys
from datetime import datetime
at = lambda text: datetime.strptime('2026-' + text, '%Y-%m-%d %H:%M:%S.%f').timestamp()
begun, spans, last = {}, [], 0
for line in open(sys.argv[1], errors='ignore'):
    if not re.match(r'\d\d-\d\d \d\d:', line): continue
    last = at(line[:18])
    m = re.search(r'(Started|Finished) headless task (\d+)', line)
    if m and m[1] == 'Started': begun[m[2]] = last
    elif m and m[2] in begun: spans.append((begun.pop(m[2]), last))
spans = sorted(spans + [(b, last) for b in begun.values()])
held, end = 0.0, 0.0
for b, e in spans:
    held += max(0.0, e - max(b, end)); end = max(end, e)
jobs = open(sys.argv[2], errors='ignore').read()
after = jobs[jobs.rfind('EJ debits'):] if 'EJ debits' in jobs else ''
tally = re.search(re.escape(sys.argv[3]) + r'[^\n]*?tally: (\d+)', after)
print(f', which held on to them for {held:.1f} s; Android has counted ' + (f'{int(tally[1]) / 1000:.0f} s so far' if tally else 'nothing it says'))
PY
}
wayfare_uid() { adb shell dumpsys package $PKG 2>/dev/null | tr -d '\r' | grep -oE '(userId|appId|uid)=[0-9]+' | head -1 | cut -d= -f2; }
silence() {  # -I: nothing Wayfare sends arrives any more, and nobody says so; -D: the signal is back
  local uid t; uid=$(wayfare_uid)
  for t in iptables ip6tables; do adb shell "$t -w $1 OUTPUT -m owner --uid-owner $uid -j DROP" >> "$OUT/cut-lines.txt" 2>&1; done
}
exceptions() {  # is Wayfare on Android's list of temporary exceptions, and what put it there? Asked three times between two positions.
  local uid n; uid=$(wayfare_uid); : > "$OUT/exceptions.txt"
  for n in 1 2 3; do
    { echo "== $n"; adb shell dumpsys deviceidle; adb shell dumpsys activity processes; } 2>/dev/null | tr -d '\r' >> "$OUT/exceptions.txt"; sleep 5
  done
  say "    Android's temporary exceptions name Wayfare ($uid) here:"
  grep -E "\b($uid|u0a$((uid - 10000)))\b" "$OUT/exceptions.txt" | grep -iE "reason|allow ?list|white ?list|UID=" | sed -E 's/[0-9]+m?s[0-9]*m?s?//g; s/ +/ /g' | sort | uniq -c | sort -rn | head -8 | cut -c1-230 | sed 's/^/      /' | tee -a "$SUM"
}
allowance() {
  local since n=0 refused=0 from asked
  adb logcat -G 8M > /dev/null 2>&1
  adb shell settings put system screen_off_timeout 2147483647; adb shell dumpsys deviceidle disable > /dev/null 2>&1
  adb shell cmd jobscheduler monitor-battery on > /dev/null 2>&1; adb shell dumpsys battery unplug
  adb shell device_config set_sync_disabled_for_tests persistent > /dev/null 2>&1
  for n in active working; do adb shell device_config put jobscheduler "qc_ej_limit_${n}_ms" 900000 > /dev/null 2>&1; done
  flow precise-route-allowance 30a-precise-route.yaml
  adb shell input keyevent KEYCODE_HOME; sleep 5
  heard "A route, with a good signal" 120 used
  say "    charging, as Android sees it: $(adb shell cmd jobscheduler get-battery-charging 2>&1 | tr -d '\r' | head -1); the allowance: $(grep -oE 'ej_limit_active_ms[=: ]+[0-9]+' "$OUT/jobs-now.txt" | head -1); Wayfare's group: $(adb shell am get-standby-bucket $PKG | tr -d '\r')"
  cp "$OUT/jobs-now.txt" "$OUT/jobs-route.txt"
  goes_on "A route goes on without a charger"
  flow live-with-route-allowance 37a-live-on-with-route.yaml
  LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
  adb shell input keyevent KEYCODE_HOME; sleep 5
  heard "With a live link, good signal" 180 used
  exceptions
  silence -I; since=$SECONDS; n=0
  while [ $((SECONDS - since)) -lt "${DEAD_WAIT:-2400}" ] && [ "$refused" -lt 3 ]; do
    n=$((n + 1)); heard "Without signal, minute $n" 58 used
    if [ "$CAME" -ge 2 ] && [ "$REACHED" = 0 ]; then refused=$((refused + 1)); else refused=0; fi
  done
  cp "$OUT/jobs-now.txt" "$OUT/jobs-silence.txt"
  goes_on "After $(((SECONDS - since) / 60)) minutes without signal, the route goes on"
  silence -D; from=$(date +%s); asked=$SECONDS
  heard "The signal is back, Wayfare still off the screen" 60 used
  gets_through "The signal is back: a new position reaches the live link, Wayfare still off the screen" 300 yes python3 "$E2E/live_check.py" since "$LIVE_ID" "$from"
  adb shell am start -n $PKG/.MainActivity > /dev/null 2>&1; sleep 5; heard "Wayfare on the screen" 45 used
  adb shell input keyevent KEYCODE_HOME; sleep 75; heard "Off the screen again" 60 used
  flow live-stop-allowance 17-live-stop-online.yaml
  flow route-off-allowance 39-route-off-again.yaml
  for n in active working; do adb shell device_config delete jobscheduler "qc_ej_limit_${n}_ms" > /dev/null 2>&1; done
  adb shell dumpsys battery reset; adb shell cmd jobscheduler monitor-battery off > /dev/null 2>&1; adb shell dumpsys deviceidle enable > /dev/null 2>&1
}
if [ "$CHECKS" = allowance ]; then
  allowance
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
# ---- The Route page, opened again and again. On 27 December 2026 Android refused its reading of the diary, once in some
# dozens of times: the page said "No route yet" over a recorded route until it asked again, twelve seconds later, and
# recording from there changed Precise to Battery saver. The route has to be there from the first reading.
open_route_again() {
  local n
  flow precise-route-open 30a-precise-route.yaml
  walk_after_a_flight; location_off_and_on
  flow route-off-open 39-route-off-again.yaml; kill -CONT "$GPS_PID"
  route_points > "$OUT/route-points.txt"
  expect "Location off and on again: the route goes on by itself" "$(awk '$3 > 77.79 { n++ } END { print n ? "yes" : "no" }' "$OUT/route-points.txt")" yes
  # The emulator sent 10 or 12 m, and Android counts from a globe. The sea lies 86 m below that there (src/lib/seaLevel.ts).
  expect "The diary keeps heights above the sea" "$(awk 'NR == 1 { print ($4 > 92 && $4 < 105) ? "yes" : "no, " $4 " m" }' "$OUT/route-points.txt")" yes
  flow route-numbers sub/route-numbers.yaml
  for n in $(seq 1 "${DEAD_WAIT:-8}"); do flow "open-route-again-$n" 58-open-route-again.yaml; done
}
if [ "$CHECKS" = open-route ]; then
  open_route_again
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
# ---- Android ends the app while a route and a live link are on and Wayfare is off the screen: it needs the memory, or the
# phone's maker saves battery that way. It starts the app again by itself for the next position, but without any screen.
# The route and the live link have to go on then, without anyone opening Wayfare.
points() {  # from, until (seconds): how many positions the diary on the phone has from that time
  local at f; at=$(mktemp -d)  # not beside the results: those can be downloaded
  for f in wayfare.db wayfare.db-wal wayfare.db-shm; do adb pull "/data/data/$PKG/files/SQLite/$f" "$at/" > /dev/null 2>&1; done
  python3 - "$at/wayfare.db" "$1" "$2" <<'PY'
import sqlite3, sys
from datetime import datetime, timezone
iso = lambda t: datetime.fromtimestamp(int(t), timezone.utc).strftime('%Y-%m-%dT%H:%M:%S')
try: print(sqlite3.connect(sys.argv[1]).execute('SELECT COUNT(*) FROM track_points WHERE recorded_at >= ? AND recorded_at < ?', (iso(sys.argv[2]), iso(sys.argv[3]))).fetchone()[0])
except sqlite3.Error as e: print('no answer:', e)
PY
  rm -rf "$at"
}
ended_by_android() {
  local n process from until asked got first
  adb logcat -G 8M > /dev/null 2>&1
  flow precise-route-ended 30a-precise-route.yaml
  flow live-with-route-ended 37a-live-on-with-route.yaml
  LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
  adb shell input keyevent KEYCODE_HOME; sleep 5
  from=$(date +%s); heard "Off the screen" 60; until=$(date +%s); sleep 5
  say "    in the diary from that minute: $(points "$from" "$until")"
  for n in 1 2; do
    process=$(adb shell pidof $PKG | tr -d '\r'); from=$(date +%s); asked=$SECONDS; first="${first:-$from}"
    adb shell kill -9 "$process"
    heard "Ended by Android, time $n" 100; until=$(date +%s); cp "$OUT/logcat-heard.txt" "$OUT/logcat-ended-$n.txt"; sleep 5
    say "    its process was $process and is now $(adb shell pidof $PKG | tr -d '\r'); its location service: $(svcnow); it ended at $(date -d "@$from" +%H:%M:%S) and runs this code: $(updates now)"
    grep -E "Scheduling restart of .*$PKG|LocationTask(Service|Consumer)|W TaskService|ForegroundServiceStart|ReactNativeJS" "$OUT/logcat-ended-$n.txt" \
      | cut -c20-240 | sort | uniq -c | sort -rn | head -8 | sed 's/^/      /' | tee -a "$SUM" > /dev/null
    got=$(points "$from" "$until")
    if [ "$got" -ge 3 ] 2> /dev/null; then say "- Ended off the screen (time $n), the route goes on: PASS ($got positions in the diary)"
    else say "- Ended off the screen (time $n), the route goes on: FAIL ($got positions in the diary, $CAME came)"; fi
    gets_through "... and a new position reaches the live link" 120 yes python3 "$E2E/live_check.py" since "$LIVE_ID" "$from"
  done
  until=$(date +%s); adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 45
  say "    Opened again: from the first end until then the diary has $(points "$first" "$until") positions, $(points "$from" "$until") of them from after the second end"
  picture 59-after-the-ends
  flow live-stop-ended 17-live-stop-online.yaml
  flow route-off-ended 39-route-off-again.yaml
}
if [ "$CHECKS" = ended ]; then
  ended_by_android
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
# ---- "A new version is ready. Restart" (src/components/NewVersionLine.tsx). The app is a test build (the APK workflow with
# test_updates) that asks a stand-in for Expo's update server (update-server.mjs) on this machine, and only here.
LINE='^A new version is ready\. Restart$'
line() {  # 0: it shows, 1: it doesn't, 2: the screen could not be read
  local now; now=$(texts); [ -n "$now" ] || return 2
  tr '|' '\n' <<< "$now" | grep -qE "$LINE"
}
no_line() {  # seconds: it doesn't show in all that time, and the screen was really read
  local until=$((SECONDS + $1)) seen read=no
  while :; do
    line; seen=$?; [ $seen = 0 ] && return 1; [ $seen = 1 ] && read=yes
    [ $SECONDS -lt $until ] || break; sleep 1
  done
  [ $read = yes ]
}
line_within() {  # seconds
  local until=$((SECONDS + $1))
  while [ $SECONDS -lt $until ]; do line && return 0; sleep 1; done
  return 1
}
tap_line() {  # name of the pictures of the moments after the tap
  local i at; for i in 1 2 3; do at=$(row at "$LINE" "$LINE"); [ -n "$at" ] && break; sleep 2; done
  if [ -n "$at" ]; then adb shell input tap $at; else say "    the check could not find where to tap the line"; fi
  for i in 1 2 3 4 5 6; do picture "$1-$i"; done
}
offered() { grep -c "asked, offered $1\"" "$OUT/updates.jsonl"; }
journeys() { adb shell am start -W -a android.intent.action.VIEW -d "wayfare:///" $PKG > /dev/null 2>&1; sleep 3; }
comes_up() {  # pattern: waits up to about half a minute for it
  local i; for i in $(seq 1 12); do texts | grep -qE "$1" && return 0; sleep 1; done
  return 1
}
runs() {  # what, offer: Settings must show that one, and the phone's own list too
  local got wanted; wanted=$(awk -v n="$2" '$1 == n { print $2 }' "$UPDATES/ids.txt")
  maestro test --test-output-dir "$OUT/screens" "$E2E/maestro/90-version.yaml" > "$OUT/90-version.log" 2>&1; picture 90-version
  got=$(texts | tr '|' '\n' | grep -oE '^Wayfare [0-9.]+[^ ]* · ' | head -1)
  if [ "${got#*+}" = "$wanted · " ] && updates now | grep -q "update $wanted"; then say "- $1: PASS ($got$(updates now))"; else say "- $1: FAIL (Settings: ${got:-no version}; the phone: $(updates now); wanted $wanted)"; fi
}
new_version() {
  local before tapped i seen
  if [ -z "$UPDATES" ]; then say "- A new version: FAIL (this app was not built with test_updates)"; return; fi
  serve_updates

  # Made for a build with other native code: it is offered to the phone, but never to a person.
  offers other-build; start_again
  if ! no_line 30 || [ "$(offered other-build)" = 0 ]; then say "- A version for another build is never offered: FAIL (the server offered it $(offered other-build) times)"; else say "- A version for another build is never offered: PASS (the server offered it $(offered other-build) times)"; fi

  # Opened by a link. After the restart it must be on Journeys, not on the link's page once more.
  offers first; adb shell am force-stop $PKG; sleep 1
  adb shell am start -W -a android.intent.action.VIEW -d "wayfare://safety" $PKG > /dev/null 2>&1
  comes_up "Share live for" || say "    the link did not open its page (on screen: $(texts))"
  journeys
  if line_within 90; then say "- A new version that has arrived is offered on Journeys: PASS"; else say "- A new version that has arrived is offered on Journeys: FAIL (on screen: $(texts))"; tail -4 "$OUT/updates.jsonl" | cut -c1-300 >> "$SUM"; say "    An app whose start screen waits for a new version has taken it already (launch_wait in the APK workflow): for that one it is CHECKS=new-version-wait"; crashlog new-version; return; fi
  picture 90-new-version
  tapped=$SECONDS; tap_line 90-restarting
  if comes_up "Device test trip" && ! texts | grep -q "Share live for"; then say "- Restart opens Journeys, signed in, with the journal, and not the old link again: PASS (within $((SECONDS - tapped)) s)"; else say "- Restart opens Journeys, signed in, with the journal, and not the old link again: FAIL (on screen: $(texts))"; crashlog restart; fi
  sleep 4
  if ! no_line 2; then say "- The line is gone after the restart: FAIL"; else say "- The line is gone after the restart: PASS"; fi
  runs "One tap on Restart, and the new version runs" first

  # While a route records or a live link is on, nothing is offered: a restart could miss a position.
  offers; flow route-and-live-new-version 14-route-and-live-on.yaml
  offers later; start_again; seen=""
  for i in $(seq 1 30); do [ "$(updates has "$(awk '$1 == "later" { print $2 }' "$UPDATES/ids.txt")")" = yes ] && { seen=yes; break; }; sleep 3; done
  journeys; sleep 5; picture 91-route-and-live
  if [ -z "$seen" ]; then say "- Nothing is offered while a route and a live link are on: FAIL (the new version did not arrive)"; elif ! no_line 15; then say "- Nothing is offered while a route and a live link are on: FAIL"; else say "- Nothing is offered while a route and a live link are on: PASS (it had arrived)"; fi
  flow live-stop-new-version 17-live-stop-online.yaml; journeys
  if ! no_line 15; then say "- Nor while only the route is on: FAIL"; else say "- Nor while only the route is on: PASS"; fi
  flow route-off-new-version 39-route-off-again.yaml; journeys
  if line_within 20; then say "- It is offered once both have stopped: PASS"; else say "- It is offered once both have stopped: FAIL (on screen: $(texts))"; start_again; line_within 30; fi

  # The dark theme, for the pictures.
  flow dark-theme 91-dark.yaml; journeys; sleep 2; picture 92-new-version-dark
  line && tap_line 92-restarting-dark; sleep 6
  runs "... and one tap runs that one" later

  # A version that breaks at its start, after a tap on Restart. On a small phone with larger text, for the picture.
  offers broken; small_phone; start_again
  if line_within 90; then
    picture 93-new-version-small; tap_line 93-restarting; sleep 12
    say "    12 seconds after restarting into a version that breaks: the app runs: $(alive); on screen: $(texts | cut -c1-160)"; picture 93-after-the-break
  else say "- The next new version is offered too: FAIL (on screen: $(texts))"; fi
  usual_phone
  for i in 1 2 3; do start_again; comes_up "Device test trip" && break; done
  if comes_up "Device test trip"; then say "- A version that breaks at its start is dropped, and Wayfare opens again: PASS (opened $i time(s))"; else say "- A version that breaks at its start is dropped, and Wayfare opens again: FAIL (on screen: $(texts))"; crashlog broken-restart; fi
  runs "... with the version from before" later
  before=$(offered broken); start_again
  if ! no_line 40; then say "- The broken version is not offered again: FAIL"; picture 93-offered-again; elif [ "$(offered broken)" -gt "$before" ]; then say "- The broken version is not offered again: PASS (the server offered it $(($(offered broken) - before)) more times)"; else say "- The broken version is not offered again: FAIL (the app did not ask)"; fi

  # Left open: it looks again when it comes back to the front, but not more than once an hour.
  offers last; before=$(offered last); adb shell input keyevent KEYCODE_HOME; sleep 3; open_wayfare; sleep 10
  if [ "$(offered last)" = "$before" ]; then say "- Back after a moment, it does not ask for a new version: PASS"; else say "- Back after a moment, it does not ask for a new version: FAIL (asked $(($(offered last) - before)) times)"; fi
  adb shell input keyevent KEYCODE_HOME; sleep 2; phone_clock 7200; open_wayfare
  if line_within 60; then say "- Back after two hours, it finds the new version without being closed: PASS"; else say "- Back after two hours, it finds the new version without being closed: FAIL (asked $(($(offered last) - before)) times; on screen: $(texts))"; fi
  phone_clock 0

  # Before signing in: a freshly installed app gets it on the page where people sign in.
  adb shell pm clear $PKG > /dev/null 2>&1; small_phone; start_again
  if comes_up "Skip"; then adb shell input tap $(row at '^Skip$' '^Skip$'); fi
  if line_within 90; then say "- Somebody who is not signed in gets the new version on the sign-in page: PASS"; picture 94-new-version-sign-in-small; else say "- Somebody who is not signed in gets the new version on the sign-in page: FAIL (on screen: $(texts))"; fi
  usual_phone; sleep 3
  if line_within 90; then
    picture 94-new-version-sign-in; tap_line 94-restarting
    if comes_up "Continue with Google" && sleep 4 && no_line 2; then say "- ... and one tap opens the sign-in page again, without the line: PASS"; else say "- ... and one tap opens the sign-in page again, without the line: FAIL (on screen: $(texts))"; fi
  fi
  offers
  flow sign-in-on-the-new-version 92-sign-in-again.yaml
  kill "$UPDATES_PID" 2> /dev/null
}
# The same line beside a start screen that waits some seconds for a new version (the APK workflow with launch_wait): what comes
# in that time runs at once, and the line is for the rest.
new_version_with_wait() {
  local i before
  if [ -z "$UPDATES" ]; then say "- A new version: FAIL (this app was not built with test_updates)"; return; fi
  serve_updates
  offers first; before=$SECONDS; start_again
  if comes_up "Device test trip"; then say "- Wayfare opens while a new version is waiting for it: PASS (within $((SECONDS - before)) s)"; else say "- Wayfare opens while a new version is waiting for it: FAIL (on screen: $(texts))"; fi
  if ! no_line 15; then say "- The start screen waited for it, so there is no line: FAIL"; picture 95-line-after-wait; else say "- The start screen waited for it, so there is no line: PASS"; fi
  runs "It runs from the first opening, without a tap" first
  # Broken: the start screen waits for it too, and runs it at once. Before the clock below: with the clock set back, Android
  # takes the server's answer from before for a new one, and asks nobody.
  offers broken
  for i in 1 2 3 4; do start_again; comes_up "Device test trip" && break; done
  if [ "$(offered broken)" = 0 ]; then say "- A version that breaks at its start is dropped: FAIL (it was never asked for)"; elif comes_up "Device test trip"; then say "- A version that breaks at its start is dropped: PASS (Wayfare opened at start $i, the server offered it $(offered broken) times)"; else say "- A version that breaks at its start is dropped: FAIL (on screen: $(texts))"; crashlog broken-wait; fi
  runs "... with the version from before" first
  if ! no_line 20; then say "- ... and it is not offered: FAIL"; picture 95-line-after-broken; else say "- ... and it is not offered: PASS"; fi

  offers last; journeys; adb shell input keyevent KEYCODE_HOME; sleep 2; phone_clock 7200; open_wayfare
  if line_within 60; then say "- Left open, it offers the next one: PASS"; else say "- Left open, it offers the next one: FAIL (on screen: $(texts))"; fi
  phone_clock 0; before=$SECONDS; tap_line 95-restarting
  if comes_up "Device test trip" && sleep 3 && no_line 2; then say "- One tap on Restart opens Journeys, without the line: PASS (within $((SECONDS - before)) s)"; else say "- One tap on Restart opens Journeys, without the line: FAIL (on screen: $(texts))"; fi
  runs "... with the next version" last
  offers; kill "$UPDATES_PID" 2> /dev/null
}
if [ "$CHECKS" = new-version-wait ]; then
  new_version_with_wait
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
if [ "$CHECKS" = new-version ]; then
  new_version
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
# ---- A long walk with the phone in a pocket: no charger, the screen off, and Android asleep. An emulator counts as charging
# and never sleeps, so no other check sees any of it. Android's light sleep comes a few minutes after the screen goes off, also
# while somebody walks; its deep sleep after about an hour on a table. Battery Saver is what people switch on for a long day.
in_a_pocket() {  # what the phone does meanwhile
  local from until got; from=$(date +%s); heard "$1" 180; until=$(date +%s); sleep 5; got=$(points "$from" "$until")
  say "    screen: $(screen_is), sleep: $(adb shell dumpsys deviceidle get light | tr -d '\r')/$(adb shell dumpsys deviceidle get deep | tr -d '\r'), Battery Saver: $(adb shell settings get global low_power | tr -d '\r'), its location service: $(svcnow)"
  if [ "$got" -ge 5 ] 2> /dev/null && [ $((got * 2)) -ge "$CAME" ]; then say "- $1, the route goes on: PASS ($got positions in the diary, $CAME came)"
  else say "- $1, the route goes on: FAIL ($got positions in the diary, $CAME came)"; fi
  asked=$SECONDS; gets_through "... and a new position reaches the live link" 120 yes python3 "$E2E/live_check.py" since "$LIVE_ID" "$from"
}
pocket() {
  local asked
  adb logcat -G 8M > /dev/null 2>&1
  adb shell dumpsys battery unplug; adb shell dumpsys battery set level 60; adb shell dumpsys deviceidle enable > /dev/null 2>&1
  flow precise-route-pocket 30a-precise-route.yaml
  flow live-with-route-pocket 37a-live-on-with-route.yaml
  LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
  adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell input keyevent KEYCODE_SLEEP; sleep 5
  in_a_pocket "The screen off, no charger"
  say "    asked for light sleep: $(adb shell dumpsys deviceidle force-idle light 2>&1 | tr -d '\r' | head -1)"; in_a_pocket "Android's light sleep"
  adb shell dumpsys deviceidle unforce > /dev/null 2>&1; adb shell input keyevent KEYCODE_SLEEP; sleep 3
  say "    asked for deep sleep: $(adb shell dumpsys deviceidle force-idle deep 2>&1 | tr -d '\r' | head -1)"; in_a_pocket "Android's deep sleep"
  adb shell dumpsys deviceidle unforce > /dev/null 2>&1; adb shell dumpsys battery set level 14
  adb shell cmd power set-mode 1 > /dev/null 2>&1; adb shell settings put global low_power 1; adb shell input keyevent KEYCODE_SLEEP; sleep 5
  say "    what Android allows then: $(adb shell dumpsys location 2>/dev/null | tr -d '\r' | grep -iE 'power save|battery saver' | sed 's/^ *//' | sort -u | paste -sd';' - | cut -c1-200)"
  in_a_pocket "Battery Saver"
  adb shell settings put global low_power 0; adb shell cmd power set-mode 0 > /dev/null 2>&1; adb shell dumpsys battery reset
  adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; sleep 3; open_wayfare; sleep 10; picture 78-after-the-pocket
  flow live-stop-pocket 17-live-stop-online.yaml
  flow route-off-pocket 39-route-off-again.yaml
}
if [ "$CHECKS" = pocket ]; then
  pocket
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
# ---- The permission for the location, given the way people give it. Android's question also offers "Approximate": positions a
# kilometre or two off, and no route can be drawn from those. "Only this time" ends with the use of the app. And anyone can
# take the permission back in the phone's settings while a route records.
last_minute() {  # what a route gets in a minute from now: how many positions, and how exact they are
  local from; from=$(date +%s); sleep 60
  points "$from" "$(date +%s)" > "$OUT/last-minute.txt"
  say "    in the diary from that minute: $(cat "$OUT/last-minute.txt") positions; all of them so far, by their +- metres: $(route_points | awk '{ n[$5]++ } END { for (a in n) printf "%s x %s m, ", n[a], a }')"
}
permission() {
  local got
  # All of this without notifications too, as many people have it: a route then records without its line in the drawer.
  take_back POST_NOTIFICATIONS ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION; open_wayfare
  flow route-approximate 61-route-approximate.yaml
  sleep 4; picture 61-approximate; say "    answered Approximate: $(may_use); on screen: $(texts)"
  last_minute; picture 61-approximate-later
  expect "From an approximate location no route says it records" "$(svcnow)" stopped
  flow route-change-to-precise 62-route-change-to-precise.yaml
  say "    changed to precise: $(may_use)"; last_minute; got=$(cat "$OUT/last-minute.txt")
  expect "Changed to the precise location, it records: 2 or more positions in a minute" "$got" "[2-9]|[0-9][0-9]+"
  take_back ACCESS_FINE_LOCATION; open_wayfare
  notice 'Route recording stopped' "Changed to approximate, the app says on opening that the route has stopped"
  flow route-stopped-by-approximate 63-route-stopped.yaml
  say "    $(may_use); its location service: $(svcnow)"
  take_back ACCESS_COARSE_LOCATION; open_wayfare
  flow route-only-this-time 64-route-only-this-time.yaml
  say "    allowed only this time: $(may_use)"
  adb shell input keyevent KEYCODE_HOME; sleep 90
  last_minute; got=$(cat "$OUT/last-minute.txt")
  expect "Allowed only this time, a route goes on off the screen: 2 or more positions in its third minute" "$got" "[2-9]|[0-9][0-9]+"
  take_back ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION; open_wayfare
  notice 'Route recording stopped' "Taken back altogether, the app says on opening that the route has stopped"
  flow route-stopped-by-permission 63-route-stopped.yaml
  say "    $(may_use); its location service: $(svcnow)"
}
if [ "$CHECKS" = permission ]; then
  permission
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
if [ "$CHECKS" = clock-route ]; then
  clock_back_route
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
if [ "$CHECKS" = all ] || [ "$CHECKS" = dead-line ]; then dead_line; fi
if [ "$CHECKS" = dead-line-ways-out ]; then dead_line_ways_out; fi
# Before the clock is moved: after that the emulator's positions would stay away (see clock_back_route).
if [ "$CHECKS" = all ] || [ "$CHECKS" = dead-line-away ]; then
  flow precise-route-away 30a-precise-route.yaml
  flow live-with-route-away 37a-live-on-with-route.yaml
  dead_line_away
  flow live-stop-away 17-live-stop-online.yaml
  flow route-off-away 39-route-off-again.yaml
fi
if [[ "$CHECKS" = dead-line* ]]; then
  adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
  short_run_ends
fi
if [ "$CHECKS" != live-away ]; then
# 1. It runs out while the app is closed; opening the app must not switch location on again.
flow live-only-on 37-live-only-on.yaml
expect "Location service running for a live link alone" "$(locsvc running)" running
adb shell am force-stop $PKG; phone_clock 18000
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 30
expect "Live link ran out with the app closed: location is off after opening it" "$(locsvc stopped)" stopped
flow live-ran-out 38-live-ran-out.yaml
adb shell am force-stop $PKG; phone_clock 0
fi  # CHECKS
# 2. It runs out while the app is off the screen.
flow live-only-on-2 37-live-only-on.yaml
expect "Location service running for the second live link" "$(locsvc running)" running
adb shell input keyevent KEYCODE_HOME; sleep 3; phone_clock 18000
# With only a live link on, Wayfare asks for the battery-saving accuracy: positions from Wi-Fi and
# mobile networks, never the GPS by itself. The emulator has GPS alone, so no reading reaches Wayfare
# there and nothing wakes it. Let Google Maps use the GPS meanwhile: the phone then shares those
# positions with Wayfare too, as it does for real. Say how many readings came.
adb logcat -G 8M > /dev/null 2>&1
readings() { adb logcat -d 2>/dev/null | grep -c "Handling job with task name 'wayfare-trip-tracking'" || true; }
gpsuse() { adb shell dumpsys location 2>/dev/null | tr -d '\r' | awk '/gps provider/ {p=1} p && /service:|request/ {print; exit}' | cut -c1-140; }
R0=$(readings); sleep 65; R1=$(readings)
say "    readings that reached Wayfare off screen in 65 s, on its own: $((R1 - R0)); service: $(svcnow); gps:$(gpsuse)"
if [ "$(svcnow)" = running ]; then
  MAPS=com.google.android.apps.maps
  adb shell pm grant $MAPS android.permission.ACCESS_FINE_LOCATION > /dev/null 2>&1
  adb shell pm grant $MAPS android.permission.ACCESS_COARSE_LOCATION > /dev/null 2>&1
  adb shell am start -n $MAPS/com.google.android.maps.MapsActivity > "$OUT/maps.txt" 2>&1; sleep 25
  # Its first screens (sign in) stand in front of the map: press Skip or the like, never an agreement.
  for i in 1 2 3; do
    adb shell uiautomator dump /sdcard/maps.xml > /dev/null 2>&1; adb shell cat /sdcard/maps.xml > "$OUT/maps-$i.xml" 2>/dev/null
    at=$(python3 - "$OUT/maps-$i.xml" <<'PY'
import re, sys
for t, x1, y1, x2, y2 in re.findall(r'text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', open(sys.argv[1], errors='ignore').read()):
    if re.fullmatch(r'(?i)skip|got it|not now|no thanks', t.strip()):
        print((int(x1) + int(x2)) // 2, (int(y1) + int(y2)) // 2); break
PY
)
    [ -z "$at" ] && break
    adb shell input tap $at; sleep 6
  done
  say "    Maps shows: $(grep -oE 'text="[^"]+"' "$OUT/maps-$i.xml" 2>/dev/null | head -6 | paste -sd' ' - | cut -c1-200)"
  for i in $(seq 1 6); do [ "$(locsvc stopped)" = stopped ] && break; done
  say "    readings while Maps used the GPS: $(( $(readings) - R1 )); gps:$(gpsuse)"
fi
expect "Live link ran out with the app off the screen: location goes off by itself" "$(svcnow)" stopped
adb logcat -d 2>/dev/null | grep -E "TaskService *: |LocationTask" | grep wayfare | grep -vE "[0-9]{2}\.[0-9]{4,}" | tail -10 | cut -c1-200 | sed 's/^/    log: /' | tee -a "$SUM" > /dev/null
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 5
expect "... and stays off when the app comes back" "$(locsvc stopped)" stopped
adb shell am force-stop com.google.android.apps.maps
adb shell am force-stop $PKG; phone_clock 0
if [ "$CHECKS" != live-away ]; then
# 3. It runs out while a route is recording: the route goes on, and the notification follows.
flow precise-route-2 30a-precise-route.yaml
flow live-with-route 37a-live-on-with-route.yaml
expect "The notification names the route and the live link" "$(locnote)" "Recording your route · sharing live location"
adb shell input keyevent KEYCODE_HOME; sleep 3; phone_clock 18000; sleep 60
expect "Live link ran out during a route: the route goes on" "$(svcnow)" running
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 5
expect "... still going when the app comes back" "$(locsvc running)" running
expect "... and the notification no longer names the live link" "$(locnote)" "Recording your trip route"
phone_clock 0
flow route-off-again 39-route-off-again.yaml
expect "Location service stopped after that route" "$(locsvc stopped)" stopped
# ---- The clock set back by hand, as on arrival in another country. Android then took its old copies of
# the cloud's answers for new ones: a moment written then left the phone as soon as it was backed up. And
# a live link that ends by the phone's clock was over before it began.
flow back-up 44-back-up.yaml
adb shell am force-stop $PKG; phone_clock -18000
flow clock-set-back 45-clock-set-back.yaml
flow live-only-on-3 37-live-only-on.yaml
LIVE_ID=$(python3 "$E2E/live_check.py" latest 2>&1)
expect "A live link made with the clock 5 hours behind is on" "$(liveview "$LIVE_ID")" "active lat=set"
flow live-stop-3 17-live-stop-online.yaml
expect "... and off again" "$(liveview "$LIVE_ID")" "ended lat=null"
adb shell am force-stop $PKG; phone_clock 0
fi  # CHECKS
adb shell am force-stop $PKG
adb shell settings put global auto_time 1; adb unroot > /dev/null 2>&1; sleep 3; adb wait-for-device
if [ "$CHECKS" != all ]; then short_run_ends; fi

# ---- Play Console video (Foreground service: location). Records the screen while a journey's
# route is started, the phone goes to the home screen with the notification showing, the screen
# turns off and on, and the route is stopped in the app. Saved as fgs-location-video.mp4. ----
adb shell rm -f /sdcard/fgs.mp4 > /dev/null 2>&1
adb shell screenrecord --bit-rate 6000000 --time-limit 170 /sdcard/fgs.mp4 > /dev/null 2>&1 &
sleep 2
flow fgs-video-start 20-fgs-video-start.yaml
sleep 4
adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell cmd statusbar expand-notifications; sleep 7
adb shell cmd statusbar collapse; sleep 2
adb shell input keyevent KEYCODE_SLEEP; sleep 5
adb shell input keyevent KEYCODE_WAKEUP; sleep 3
adb shell cmd statusbar expand-notifications; sleep 5
adb shell cmd statusbar collapse; sleep 2
expect "Route keeps recording with the app in the background and the screen off" "$(locsvc running)" running
flow fgs-video-stop 21-fgs-video-stop.yaml
sleep 3
expect "Recording stopped from the app" "$(locsvc stopped)" stopped
adb shell pkill -INT screenrecord > /dev/null 2>&1; sleep 4
if adb pull /sdcard/fgs.mp4 "$OUT/fgs-location-video.mp4" > /dev/null 2>&1; then say "- Play Console location video saved: fgs-location-video.mp4"; else say "- Play Console location video: not recorded (screen recording unavailable)"; fi
# Out of the phone's gallery again: the photo checks further down choose the newest pictures there.
adb shell rm -f /sdcard/fgs.mp4 > /dev/null 2>&1
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/fgs.mp4" > /dev/null 2>&1
# Start the next checks from the home screen (Android would otherwise reopen the Safety page).
adb shell am force-stop $PKG

# ---- Everyday features (store/DEVICE_ACCEPTANCE.md): budget, packing, moments, plan, settings. ----
flow budget-edit 22-budget-edit.yaml
flow pack 23-pack.yaml
flow moment-when 24-moment-when.yaml
rows_in_panels
leaving_on_purpose
flow plan-move 25-plan-move.yaml
flow settings 26-settings.yaml

# ---- Photos of every kind shared in from another app (Gallery, Files, WhatsApp...): a camera JPEG
# held upright (EXIF-rotated), a screenshot PNG, WebP, an animated GIF, an iPhone HEIC, AVIF and a
# 12000 px panorama. Each goes into the phone's gallery, is shared to Wayfare and saved as a moment.
share_photo() {  # file in e2e/fixtures/photos, its type, its name in the phone's gallery when it isn't the file's
  local name="${3:-wf-$1}" shot="${1%%.*}${3:+-odd-name}" id
  id=$(into_gallery "$1" "$name")
  if [ -z "$id" ]; then say "- Shared $1${3:+ named $3}: FAIL (it never reached the phone's gallery)"; return 1; fi
  adb shell am force-stop $PKG; sleep 1
  send_photo "$id" "$2" > "$OUT/share-$shot-start.txt"
  grep -iE "error|exception" "$OUT/share-$shot-start.txt" | head -2 | sed 's/^/    am start: /' | tee -a "$SUM" > /dev/null
  save_shared "$shot" "$1${3:+ named $3}"
}
shared=0
for p in "camera-portrait.jpg image/jpeg" "screenshot.png image/png" "photo.webp image/webp" "animated.gif image/gif" \
         "iphone.heic image/heic" "photo.avif image/avif" "panorama.jpg image/jpeg"; do
  set -- $p
  # Android itself knows this kind of picture from version 12 on; before, it never shows up in the phone's gallery.
  if [ "$1" = photo.avif ] && [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -lt 31 ]; then say "    (no $1: this Android doesn't know AVIF)"; continue; fi
  share_photo "$1" "$2" && shared=$((shared + 1))
done
# A name that an address can't carry as it is.
share_photo camera-portrait.jpg image/jpeg 'wf-50%-#1.jpg' && shared=$((shared + 1))
# Two different photos at once, both called image.jpg. `am start` shares only one, so a small gallery app made for this does.
if test_gallery; then
  kept_photos > "$OUT/kept-before.txt"
  test_gallery_shares two
  if save_shared two-with-one-name "two photos, both called image.jpg,"; then
    shared=$((shared + 2))
    kept_photos > "$OUT/kept-after.txt"
    new=$(comm -13 "$OUT/kept-before.txt" "$OUT/kept-after.txt")
    expect "Both are in the journal, each its own picture" "$(echo "$new" | grep -c .) files, $(echo "$new" | awk 'NF {print $1}' | sort -u | grep -c .) different" "2 files, 2 different"
  fi
else
  say "- Two photos with the same file name: FAIL (the test's own gallery app couldn't be made: $(tail -1 "$OUT/test-gallery.txt"))"
fi
nameless_photo && shared=$((shared + 1))
adb uninstall app.wayfare.testgallery > /dev/null 2>&1
# ---- Trip link: made while those photos are still going up, it opens for anyone who has it, and
# closes at once when it is turned off or its journey is deleted.
story() { python3 "$E2E/live_check.py" story "$1" 2>&1; }
sheet_with_link() {  # label: the phone's share sheet comes up with a trip link in it; closes it
  local since=$SECONDS now
  while [ $((SECONDS - since)) -lt 60 ]; do
    now=$(texts)
    if echo "$now" | grep -q "wayfare/story/"; then
      say "- $1: PASS (after $((SECONDS - since)) s)"
      adb exec-out screencap -p > "$OUT/screens/33-trip-link-sheet.png"; adb shell input keyevent KEYCODE_BACK; sleep 3; return
    fi
    sleep 1
  done
  say "- $1: FAIL · on screen: $now"; crashlog trip-link; adb shell input keyevent KEYCODE_BACK; sleep 2
}
closes_soon() {  # label, link id: given 15 s, sooner than a backup would do it
  for _ in $(seq 1 15); do story "$2" | grep -q "^closed" && break; sleep 1; done
  expect "$1" "$(story "$2")" closed
}
flow trip-link 33-trip-link.yaml
sheet_with_link "A trip link while photos are uploading"
STORY_ID=$(python3 "$E2E/live_check.py" trip-link 2>&1)
expect "The trip link opens for anyone who has it" "$(story "$STORY_ID")" "open moments=[1-9][0-9]* photos=[0-9]+"
flow trip-link-off 34-trip-link-off.yaml
closes_soon "A trip link turned off no longer opens" "$STORY_ID"
flow second-trip-link 35-second-trip-link.yaml
sheet_with_link "A trip link for a second journey"
STORY_ID=$(python3 "$E2E/live_check.py" trip-link 2>&1)
expect "The second trip link opens" "$(story "$STORY_ID")" "open moments=0 photos=0"
flow delete-linked-journey 36-delete-linked-journey.yaml
closes_soon "A deleted journey's trip link no longer opens" "$STORY_ID"

flow shared-photos-check 28-shared-photos-check.yaml
got=$(texts | grep -oE '[0-9]+ photos' | head -1)
if [ "$got" = "$shared photos" ]; then say "- Journey shows the $shared shared photos: PASS"; else say "- Journey shows the $shared shared photos: FAIL (shows: ${got:-none})"; fi
from_the_gallery; camera_old_android; big_clip; clip_plays
adb shell am force-stop $PKG

# Robustness checks the big app stores run: the app killed in the background (Android does this
# to free memory), no network at launch, very large text, dark mode, and a low-memory signal.
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 6
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell am kill $PKG; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
if [ "$(alive)" = yes ] && texts | grep -q "Device test trip"; then say "- Killed in background, reopened: PASS (journeys still there)"; else say "- Killed in background, reopened: FAIL · on screen: $(texts)"; fi
adb exec-out screencap -p > "$OUT/screens/09-after-process-death.png"

# The same with a moment half-written (Android does this most often with the camera open): its words
# must still be in the box, and be saved once.
flow half-written 31-half-written.yaml
if closed_by_android; then
  flow half-written-again 32-half-written-again.yaml
else
  say "- Note: Android would not close the app in the background, so the half-written moment wasn't checked"
fi

taps_from_outside

# Fixes without a store review (expo-updates): it must be switched on and start the app's own code
# on both launches above. A silent failure here would leave the app working but unable to receive
# any fix. This CI build listens on no channel, so its own check for a fix finds none; that's fine.
adb logcat -d -s dev.expo.updates:V > "$OUT/logcat-updates.txt" 2>/dev/null
if grep -qiE "expo-updates system is (explicitly )?disabled|Failed to launch embedded|failed to launch|ErrorRecovery.*(crash|roll)" "$OUT/logcat-updates.txt"; then
  say "- Fixes without a store review (expo-updates): FAIL"
  grep -m4 -iE "disabled|launch|ErrorRecovery" "$OUT/logcat-updates.txt" | sed 's/^/    | /' | tee -a "$SUM" > /dev/null
else
  say "- Fixes without a store review (expo-updates): PASS (on; $(grep -c . "$OUT/logcat-updates.txt") update log lines, none about a failed launch)"
  grep -v "^-" "$OUT/logcat-updates.txt" | tail -2 | cut -c1-220 | sed 's/^/    | /' | tee -a "$SUM" > /dev/null
fi

adb shell am force-stop $PKG
adb shell svc wifi disable; adb shell svc data disable; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 10
if [ "$(alive)" = yes ] && texts | grep -q "Device test trip"; then say "- Launch with no network: PASS"; else say "- Launch with no network: FAIL · on screen: $(texts)"; fi
adb exec-out screencap -p > "$OUT/screens/10-offline-launch.png"
adb shell svc wifi enable; adb shell svc data enable
# The emulator can take a while to get its network back; later flows (deleting the account) need it.
for i in $(seq 1 45); do
  if adb shell dumpsys connectivity 2>/dev/null | grep -q "Active default network: [0-9]"; then break; fi
  sleep 2
done
sleep 3

adb shell am force-stop $PKG
adb shell settings put system font_scale 1.3
adb shell cmd uimode night yes; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
adb exec-out screencap -p > "$OUT/screens/11-dark-large-text-home.png"
adb shell input tap 540 900; sleep 4
adb exec-out screencap -p > "$OUT/screens/12-dark-large-text-trip.png"
adb shell am send-trim-memory $PKG RUNNING_CRITICAL > /dev/null 2>&1; sleep 3
if [ "$(alive)" = yes ]; then say "- Dark mode + 130% text + low-memory signal: PASS (still running)"; else say "- Dark mode + 130% text + low-memory signal: FAIL (app closed)"; fi
adb shell settings put system font_scale 1.0
adb shell cmd uimode night no
keyboard_stays 3  # so late because it leaves three more journeys on Journeys
adb logcat -d > "$OUT/logcat-robust.txt"
rc=$(grep -cE "FATAL EXCEPTION|ANR in $PKG" "$OUT/logcat-robust.txt" || true)
say "- Crashes or freezes during these checks: $rc"

# Google's UI Exerciser Monkey: random taps, swipes and keys inside the app only.
adb shell am force-stop $PKG
adb logcat -c
adb shell monkey -p $PKG --throttle 120 --pct-syskeys 0 --pct-appswitch 0 --ignore-security-exceptions -s 42 -v 4000 > "$OUT/monkey.txt" 2>&1
if grep -q "Monkey finished" "$OUT/monkey.txt"; then say "- Monkey (4,000 random events): finished"; else say "- Monkey (4,000 random events): STOPPED EARLY — $(grep -m1 -E 'CRASH|NOT RESPONDING|aborted' "$OUT/monkey.txt")"; fi
adb logcat -d > "$OUT/logcat.txt"
crashes=$(grep -cE "FATAL EXCEPTION|AndroidRuntime: Process: $PKG" "$OUT/logcat.txt" || true)
anrs=$(grep -c "ANR in $PKG" "$OUT/logcat.txt" || true)
jserr=$(grep -cE "ReactNativeJS.*(Error|TypeError)" "$OUT/logcat.txt" || true)
say "- Crashes: $crashes · ANRs (freezes): $anrs · JS errors logged: $jserr"
if [ "$crashes" != "0" ] || [ "$jserr" != "0" ]; then
  grep -A12 -E "FATAL EXCEPTION|ReactNativeJS.*(Error|TypeError)" "$OUT/logcat.txt" | head -60 | sed 's/^/    /' | tee -a "$SUM" > /dev/null
fi
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
mem=$(adb shell dumpsys meminfo $PKG | tr -d '\r' | awk '/TOTAL PSS|TOTAL:/ {print $3; exit}')
say "- Memory after the run (PSS): $((${mem:-0} / 1024)) MB"

# ---- Release check 7: delete the account while route recording and live location run. ----
# Then delete the run's account (its journeys, moments and photos go with it): recording must stop
# before anything is wiped, the live link must stop showing a position, and nothing restarts.
# The random taps can also leave the phone set to a real keyboard, with none on the screen (seen on Android 11).
adb shell settings put secure show_ime_with_hard_keyboard 1
# They can pull down quick settings and switch on airplane mode; live location needs the network.
adb shell cmd connectivity airplane-mode disable 2>/dev/null || adb shell settings put global airplane_mode_on 0
adb shell svc wifi enable; adb shell svc data enable
waitnet
# They can also sign the test person out. The checks below need them, and their account must not stay on the live database.
if texts | grep -qE "Use email instead|Continue with Google"; then flow a-back-after-random-taps 12-sign-in-a.yaml; fi
flow live-on-before-delete 18-live-on-before-delete.yaml
LIVE_ID2=$(python3 "$E2E/live_check.py" latest 2>&1)
expect "Location service running before delete" "$(locsvc running)" running
waitnet
flow delete-account 99-delete-account.yaml
if grep -q "Flow delete-account: FAIL" "$SUM"; then
  say "    NOTE: ${CI_EMAIL} may still exist; remove it in the admin console."
elif grep -q "Flow delete-account-b: FAIL" "$SUM"; then
  # B was still signed in, so this last step deleted B, and A is the one left behind.
  say "    NOTE: ${CI_EMAIL} or ${B_EMAIL} may still exist; remove it in the admin console."
fi
sleep 3
expect "Location service stopped after delete" "$(locsvc stopped)" stopped
expect "Deleted account's live link shows no position" "$(liveview "$LIVE_ID2")" "gone|ended lat=null"
# Reopen after the delete with GPS fixes still arriving: nothing may start recording again.
adb shell am force-stop $PKG; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 20
expect "Location service still stopped after reopening" "$(locsvc stopped)" stopped
if texts | grep -qE "Use email instead|Continue with Google"; then say "- After delete, reopened on sign-in: PASS"; else say "- After delete, reopened on sign-in: FAIL · on screen: $(texts)"; fi
kill "$GPS_PID" 2>/dev/null || true

# New people sign in: no way round an account. (A journal kept without one from before is checked in
# signin-checks.sh, together with Google's page and staying signed in with no signal.)
flow new-person 40-new-person.yaml
asked_again

# A green job must mean every check passed: fail the run when any line says FAIL.
fails=$(grep -c ": FAIL" "$SUM" || true)
say ""
say "Checks failed: $fails"
if [ "$fails" != "0" ]; then exit 1; fi
