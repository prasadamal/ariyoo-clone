#!/usr/bin/env bash
# For a while only: how does this virtual phone's own player show the clips that an earlier run left behind, and a clip that lies on its side?
set -u
IN=$1; OUT=$2; mkdir -p "$OUT/screens"
command -v ffmpeg > /dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq ffmpeg; } > /dev/null 2>&1
find "$IN" -name "*.mp4" -o -name "110-*.png" | sort
for f in $(find "$IN" -name "clip-kept.mp4" -o -name "clip-now.mp4" -o -name "wf-big-clip.mp4"); do echo "## $f"; ffprobe -v error -show_streams "$f" | grep -E "codec_name|^width|^height|rotat|duration=|nb_frames|profile|level"; done
curl -fsSL -o t.jar https://dl.google.com/android/maven2/androidx/media3/media3-transformer/1.9.0/media3-transformer-1.9.0-sources.jar && unzip -q -o t.jar -d t-src && grep -rn -i "portraitEncoding\|landscape\|outputRotation" t-src --include=*.java | cut -c1-230
NOW=$(find "$IN" -name clip-now.mp4 | head -1)
ffmpeg -v error -y -f lavfi -i "testsrc2=size=1920x1080:rate=30" -t 20 -c:v libx264 -preset veryfast -pix_fmt yuv420p flat.mp4
ffmpeg -v error -y -display_rotation 90 -i flat.mp4 -c copy turned.mp4; echo "## turned.mp4"; ffprobe -v error -show_streams turned.mp4 | grep -E "^width|^height|rotat"
adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
adb shell input keyevent 82; adb shell mkdir -p /sdcard/Movies
adb push "$NOW" /sdcard/Movies/now.mp4; adb push turned.mp4 /sdcard/Movies/turned.mp4; adb push flat.mp4 /sdcard/Movies/flat.mp4
for f in now turned flat; do adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Movies/$f.mp4 > /dev/null; done; sleep 5
echo "## players"; adb shell cmd package query-activities --brief -a android.intent.action.VIEW -t video/mp4 -d content://media/external/video/media/1 | tr -d '\r'
adb shell content query --uri content://media/external/video/media --projection _id:_data:width:height:orientation 2>&1 | tr -d '\r'
adb shell dumpsys media.player 2>/dev/null | grep -iE "h264|avc" | head; adb shell dumpsys SurfaceFlinger | grep -iE "GLES|hwc|Composition" | head -8
pics() { for i in 1 2 3; do adb exec-out screencap -p > "$OUT/screens/5$1-$i.png"; sleep 1; done; }
n=0
for app in $(adb shell cmd package query-activities --brief -a android.intent.action.VIEW -t video/mp4 -d content://media/external/video/media/1 | tr -d '\r ' | grep / | sort -u); do
  p=${app%%/*}; for r in READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE READ_MEDIA_VIDEO; do adb shell pm grant "$p" android.permission.$r > /dev/null 2>&1; done
  n=$((n + 1)); [ $n -gt 3 ] && break
  for f in now turned; do
    id=$(adb shell content query --uri content://media/external/video/media --projection _id:_data | tr -d '\r' | grep "/$f.mp4" | grep -oE "_id=[0-9]+" | cut -d= -f2)
    adb shell am force-stop "$p"; adb shell am start -W -n "$app" -a android.intent.action.VIEW -d content://media/external/video/media/$id -t video/mp4 --grant-read-uri-permission | tr -d '\r' | head -4
    sleep 4; pics "$n-$f"
  done
done
adb logcat -d | grep -iE "ACodec|OMX\.|c2\.|rotat" | cut -c1-200 | sort -u -k6 | head -30
