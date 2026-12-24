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

pack() {  # the app has added its own packing suggestions by now: tick some, like someone about to leave
  adb shell am force-stop $PKG; sleep 1
  for x in "" -wal -shm; do rm -f "$W/p.db$x"; adb pull $F/files/SQLite/wayfare.db$x "$W/p.db$x" >/dev/null 2>&1; done
  python3 - "$W/p.db" "$(id kerala)" "$H" <<'P'
import sqlite3,sys
c=sqlite3.connect(sys.argv[1])
c.execute('UPDATE packing_items SET packed=1 WHERE trip_id=?',(sys.argv[2],))
c.execute('UPDATE packing_items SET packed=1 WHERE id IN (SELECT id FROM packing_items WHERE trip_id=? ORDER BY sort_order LIMIT 9)',(sys.argv[3],))
c.commit(); print(c.execute('SELECT trip_id,sum(packed),count(*) FROM packing_items GROUP BY 1').fetchall())
c.execute('PRAGMA wal_checkpoint(TRUNCATE)'); c.close()
P
  adb shell "rm -f $F/files/SQLite/wayfare.db-*"; adb push "$W/p.db" $F/files/SQLite/wayfare.db >/dev/null
  U=$(adb shell stat -c %u $F | tr -d '\r'); adb shell "chown $U:$U $F/files/SQLite/wayfare.db; restorecon -R $F/files/SQLite"
}
K=$(id kerala)
seed light
fresh 20; pack
fresh 12; snap light-home; up 900; snap light-home2; up 250; snap light-home3; up 250; snap light-home4
fresh 8; go "wayfare://trip/$L?tab=journal" 9; tap '[0-9]+ photos' 5; snap light-photos0
fresh 8; go "wayfare://trip/$L?tab=route" 22; snap light-route0
fresh 8; go "wayfare://trip/$K?tab=budget" 8; snap light-budget0
fresh 8; go "wayfare://trip/$H?tab=plan" 8; snap light-plan0; up 260; snap light-plan1
fresh 8; go "wayfare://journal" 8; snap light-diary0
fresh 8; go "wayfare://trip/$L?tab=journal" 9
for i in $(seq 1 7); do up 1000; done
for i in $(seq 10 27); do up 330; snap light-trip$i; done
seed dark
fresh 15; go "wayfare://trip/wrapped/$L" 8; snap dark-wrap0; up 330; snap dark-wrap1; up 330; snap dark-wrap2
fresh 8; go "wayfare://wrapped" 8; snap dark-year0
adb logcat -d | grep -E "ReactNativeJS|FATAL" | tail -60 >> "$OUT/log.txt"
exit 0
