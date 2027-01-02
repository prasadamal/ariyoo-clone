#!/usr/bin/env bash
# For a while only: the whole list of newer-android.py for one app.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1); mkdir -p dex && unzip -q -o "$1" 'classes*.dex' -d dex
for f in dex/*.dex; do "$BT/dexdump" -d "$f" > "$f.txt" 2>/dev/null; done
ls -d "$ANDROID_HOME"/platforms/*; V=$(ls "$ANDROID_HOME"/platforms/*/data/api-versions.xml | sort -V | tail -1); echo "$V"
time python3 "$HERE/newer-android.py" "$V" 24 dex/*.txt
