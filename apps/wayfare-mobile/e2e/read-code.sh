#!/usr/bin/env bash
# For a while only: which code of the built app names a class that older phones don't have (LogSessionId, Android 12).
set -u
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1); mkdir -p dex && unzip -q -o "$1" 'classes*.dex' -d dex
for f in dex/*.dex; do "$BT/dexdump" -d "$f" > "$f.txt" 2>/dev/null; done
python3 - <<'PY'
import glob, re
for path in sorted(glob.glob('dex/*.txt')):
    cls = head = None; body = []
    def done():
        text = ''.join(body)
        if 'android/media/metrics/LogSessionId' in text or 'android.media.metrics.LogSessionId' in text:
            print('##', path, head, len(body), 'lines')
            hit = [i for i, l in enumerate(body) if 'metrics' in l and 'LogSessionId' in l]
            for l in body if len(body) < 120 else body[max(0, hit[0] - 45):hit[0] + 20]: print('  ', re.sub(r'^[0-9a-f]+: +[0-9a-f ]+\.*', '', l.rstrip())[:190])
    for l in open(path, errors='replace'):
        m = re.match(r"^[0-9a-f]+: +\|\[[0-9a-f]+\] (.*)$", l)
        if m:
            if head: done()
            head, body = m.group(1), []
        elif head: body.append(l)
    if head: done()
PY
for m in transformer common exoplayer; do curl -fsSL "https://dl.google.com/dl/android/maven2/androidx/media3/media3-$m/1.9.0/media3-$m-1.9.0-sources.jar" -o $m.jar && mkdir -p src/$m && unzip -q -o $m.jar -d src/$m; done
grep -rn "LogSessionId" src --include=*.java | cut -c1-230 | head -90
