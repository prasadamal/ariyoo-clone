#!/usr/bin/env bash
# Release audit of the APK, the checks Google Play runs at upload and pre-launch.
set -u
APK="$1"
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
echo "== APK audit: $(basename "$APK") ($(du -h "$APK" | cut -f1)), build-tools $(basename "$BT")"
"$BT/aapt2" dump badging "$APK" > badging.txt 2>&1
grep -E "^package:|sdkVersion|targetSdkVersion|application-debuggable|native-code" badging.txt
echo "-- Permissions"
grep -E "^uses-permission" badging.txt | sed -E "s/uses-permission: name='([^']+)'.*/\1/"
echo "-- Manifest flags"
"$BT/aapt2" dump xmltree --file AndroidManifest.xml "$APK" > manifest.txt 2>&1
for f in debuggable allowBackup usesCleartextTraffic networkSecurityConfig fullBackupContent dataExtractionRules; do
  grep -m1 -E "android:$f" manifest.txt || echo "  $f: (not set)"
done
echo "-- Exported components (must be intentional)"
python3 - <<'PY'
import re
t = open('manifest.txt', errors='ignore').read()
blocks = re.split(r'\n\s*E: (?=activity|service|receiver|provider)', t)
for b in blocks[1:]:
    kind = b.split()[0]
    name = re.search(r'android:name\(0x[0-9a-f]+\)="([^"]+)"', b)
    exp = re.search(r'android:exported\(0x[0-9a-f]+\)=(\S+)', b)
    if exp and exp.group(1) in ('true', '(type 0x12)0xffffffff'):
        print(f'  exported {kind}: {name.group(1) if name else "?"}')
PY
echo "-- 16 KB page size (Play requires it for new apps from Nov 2025)"
if "$BT/zipalign" -c -P 16 -v 4 "$APK" > zipalign.txt 2>&1; then echo "  zipalign -P 16: PASS"; else echo "  zipalign -P 16: FAIL"; grep -v "(OK" zipalign.txt | head -10; fi
mkdir -p so && unzip -q -o "$APK" 'lib/arm64-v8a/*.so' -d so 2>/dev/null
bad=0; total=0
for so in so/lib/arm64-v8a/*.so; do
  total=$((total+1))
  if readelf -lW "$so" | awk '/LOAD/ {print $NF}' | grep -qvE '0x4000|0x10000'; then bad=$((bad+1)); echo "  not 16 KB aligned: $(basename "$so")"; fi
done
echo "  arm64 libraries checked: $total, misaligned: $bad"
echo "-- Signature"
"$BT/apksigner" verify -v --print-certs "$APK" > signer.txt 2>&1; echo "  exit code $?"
grep -E "^Verifies|Verified using v[1-4]|certificate DN|certificate SHA-1 digest|DOES NOT VERIFY|ERROR" signer.txt | head -12 | sed 's/^/  /'
[ -s signer.txt ] || echo "  (apksigner printed nothing)"
# Google sign-in without a browser only works for keys registered with Google (store/GOOGLE_SIGN_IN.md).
sha1=$(grep -m1 -E "certificate SHA-1 digest" signer.txt | awk '{print $NF}' | sed 's/../&:/g; s/:$//' | tr a-f A-F)
[ -n "$sha1" ] && echo "  SHA-1 for Google Cloud (Android OAuth client): $sha1"
echo "-- Google sign-in sheet (Credential Manager)"
# Release builds shrink and rename classes, so look for the module's own name ("WayfareGoogleCredential"), which stays.
if unzip -p "$APK" 'classes*.dex' 2>/dev/null | grep -aq "WayfareGoogleCredential"; then
  echo "  module in the app: PASS"
else
  echo "  module in the app: FAIL (modules/wayfare-google-credential was not linked)"
fi
echo "-- App switcher privacy (app lock)"
if unzip -p "$APK" 'classes*.dex' 2>/dev/null | grep -aq "WayfarePrivacy"; then
  echo "  module in the app: PASS"
else
  echo "  module in the app: FAIL (modules/wayfare-privacy was not linked)"
fi
echo "-- Clips made smaller on the phone"
if unzip -p "$APK" 'classes*.dex' 2>/dev/null | grep -aq "WayfareClip"; then
  echo "  module in the app: PASS"
else
  echo "  module in the app: FAIL (modules/wayfare-clip was not linked)"
fi
echo "-- The phone's storage: writing only up to Android 9 (its camera needs it), reading never"
# The list above also names what Android adds by itself: writing, where it is allowed, brings reading with it. What Wayfare asks for
# is in the manifest.
awk '/ E: /{asks = /E: uses-permission/} asks && /:name\(/' manifest.txt | grep -oE 'android\.permission\.[A-Z_]+' | sort -u > asked.txt
if ! grep -q "WRITE_EXTERNAL_STORAGE" asked.txt; then echo "  FAIL: the manifest couldn't be read, or the camera's permission is missing"
elif grep -qE "READ_(EXTERNAL_STORAGE|MEDIA_)" asked.txt; then echo "  FAIL: asks to read the gallery"
elif grep -E "^uses-permission" badging.txt | grep "WRITE_EXTERNAL_STORAGE" | grep -qv "maxSdkVersion='28'"; then echo "  FAIL: writing isn't limited to Android 9"
else echo "  PASS"; fi
echo "-- Native UI module (expo-router loads @expo/ui on Android when it is installed)"
if unzip -p "$APK" 'classes*.dex' 2>/dev/null | grep -aq "ExpoUI"; then
  echo "  module in the app: PASS"
else
  echo "  module in the app: FAIL (@expo/ui is installed but not linked on Android: the app crashes at start)"
fi
echo "-- Size by part"
unzip -l "$APK" | awk 'NR>3 {split($4,p,"/"); s[p[1]]+=$1} END {for (k in s) if (s[k] > 500000) printf "  %-28s %6.1f MB\n", k, s[k]/1048576}' | sort -k2 -nr
