#!/usr/bin/env bash
# Pictures of the real app for the Play listing: installs a finished APK on the emulator, fills a sample
# guest journal (seed.py), opens each screen and saves what the phone shows. No account, no build.
set -u
APK="$1"; HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$HERE/raw"; PKG=app.ariyoo.wayfare; F=/data/data/$PKG
rm -rf "$OUT"; mkdir -p "$OUT"
adb root; sleep 5; adb wait-for-device
adb shell settings put global hide_error_dialogs 1
adb shell settings put global window_animation_scale 0; adb shell settings put global transition_animation_scale 0; adb shell settings put global animator_duration_scale 0
adb shell cmd time_zone_detector set_auto_detection_enabled false 2>/dev/null; adb shell settings put global auto_time_zone 0
adb shell setprop persist.sys.timezone Asia/Kolkata; adb shell cmd alarm set-timezone Asia/Kolkata 2>/dev/null
adb shell cmd overlay enable com.android.internal.systemui.navbar.gestural
sleep 15
adb install -r "$APK"
for p in READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_VISUAL_USER_SELECTED POST_NOTIFICATIONS ACCESS_MEDIA_LOCATION; do adb shell pm grant $PKG android.permission.$p 2>/dev/null; done
adb shell am start -W -n $PKG/.MainActivity; sleep 30
adb shell am force-stop $PKG; sleep 2

W=$(mktemp -d); mkdir -p "$W"
seed() {  # theme mode
  adb shell am force-stop $PKG; sleep 1
  if [ ! -f "$W/clean.db" ]; then
    for x in "" -wal -shm; do adb pull $F/files/SQLite/wayfare.db$x "$W/clean.db$x"; adb pull $F/databases/RKStorage$x "$W/clean.kv$x"; done
    adb pull $F/databases/RKStorage-journal "$W/clean.kv-journal" 2>/dev/null
    python3 -c "import sqlite3,sys
for f in sys.argv[1:]:
    c=sqlite3.connect(f);c.execute('PRAGMA wal_checkpoint(TRUNCATE)');c.close()" "$W/clean.db" "$W/clean.kv"
  fi
  cp "$W/clean.db" "$W/s.db"; cp "$W/clean.kv" "$W/s.kv"
  python3 "$HERE/seed.py" "$W/s.db" "$W/s.kv" "{\"wayfare_theme_mode_v1\":\"$1\"}" || exit 1
  U=$(adb shell stat -c %u $F | tr -d '\r')
  adb shell "rm -f $F/files/SQLite/wayfare.db-* $F/databases/RKStorage-*; mkdir -p $F/files/journal $F/files/covers"
  adb push "$W/s.db" $F/files/SQLite/wayfare.db; adb push "$W/s.kv" $F/databases/RKStorage
  for p in "$HERE"/photos/*.jpg; do adb push "$p" $F/files/journal/ >/dev/null; adb push "$p" $F/files/covers/ >/dev/null; done
  adb shell "chown -R $U:$U $F/files $F/databases; restorecon -R $F"
}
demo() {
  adb shell settings put global sysui_demo_allowed 1
  b="adb shell am broadcast -a com.android.systemui.demo -e command"
  $b enter; $b clock -e hhmm 0941; $b battery -e level 100 -e plugged false; $b network -e wifi show -e level 4 -e fully true; $b network -e mobile show -e datatype none -e level 4 -e fully true; $b notifications -e visible false
} >/dev/null 2>&1
snap() { demo; sleep 1; adb exec-out screencap -p > "$OUT/$1.png"; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml "$W/u.xml" >/dev/null 2>&1; grep -oE '(text|content-desc)="[^"]+"' "$W/u.xml" | sed -E 's/^[a-z-]+="(.*)"$/\1/' | head -120 > "$OUT/$1.txt"; }
go() { adb shell am start -W -a android.intent.action.VIEW -d "$1" $PKG >/dev/null; sleep "${2:-7}"; }
tap() {  # a word on the screen (text or label, whole value as a regex)
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml "$W/u.xml" >/dev/null 2>&1
  xy=$(python3 - "$W/u.xml" "$1" <<'P'
import re,sys,xml.etree.ElementTree as E
for n in E.parse(sys.argv[1]).iter('node'):
    if any(re.fullmatch(sys.argv[2], n.get(k) or '') for k in ('text','content-desc')):
        a=list(map(int,re.findall(r'\d+',n.get('bounds'))));print((a[0]+a[2])//2,(a[1]+a[3])//2);break
P
)
  if [ -n "$xy" ]; then adb shell input tap $xy; sleep "${2:-4}"; else echo "NOT FOUND: $1" | tee -a "$OUT/log.txt"; fi
}
up() { adb shell input swipe 540 1700 540 $((1700-$1)) 900; sleep 2; }
fresh() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep "${1:-10}"; }
id() { python3 -c "import uuid;print(uuid.uuid5(uuid.NAMESPACE_URL,'wayfare-sample/$1'))"; }
L=$(id ladakh); H=$(id hagiang)

for m in light dark; do
  seed $m
  fresh 20; snap $m-home
  up 900; snap $m-home2
  tap 'All trips.*'; snap $m-alltrips; up 700; snap $m-alltrips2
  fresh; go "wayfare://trips/completed"; snap $m-completed; up 700; snap $m-completed2
  fresh; go "wayfare://trip/$L?tab=journal" 9; snap $m-trip0
  up 500; snap $m-trip1; for i in 2 3 4 5 6 7 8 9; do up 900; snap $m-trip$i; done
  fresh; go "wayfare://trip/$L?tab=journal" 9; tap '[0-9]+ photos' 5; snap $m-photos0; up 500; snap $m-photos1; up 600; snap $m-photos2
  fresh; go "wayfare://trip/$L?tab=route" 25; snap $m-route0; up 450; sleep 5; snap $m-route1; up 400; snap $m-route2
  fresh; go "wayfare://trip/$L?tab=budget" 9; snap $m-budget0; up 500; snap $m-budget1; tap 'Show spending by category'; snap $m-budget2; up 600; snap $m-budget3
  fresh; go "wayfare://trip/$H?tab=plan" 9; snap $m-plan0; up 500; snap $m-plan1; up 700; snap $m-plan2
  fresh; go "wayfare://journal" 9; snap $m-diary0; up 500; snap $m-diary1
  fresh; go "wayfare://trip/wrapped/$L" 8; snap $m-wrap0; for i in 1 2 3 4 5; do up 900; snap $m-wrap$i; done
  fresh; go "wayfare://wrapped" 8; snap $m-year0; up 900; snap $m-year1; up 900; snap $m-year2
  fresh; go "wayfare://passport" 8; snap $m-passport0; up 700; snap $m-passport1
done
adb logcat -d | grep -E "ReactNativeJS|FATAL" | tail -60 >> "$OUT/log.txt"
exit 0
