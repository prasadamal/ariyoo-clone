#!/usr/bin/env bash
# Builds the test gallery, a small app for the phone checks only (never part of Wayfare), with the Android SDK that is on
# GitHub's machines: build.sh <where to put the APK>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="$1"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?no Android SDK here}}"
tools="$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)"
android="$(ls "$sdk"/platforms/android-*/android.jar | sort -V | head -1)" # the oldest here: any Java can read it
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir "$work/classes"
javac -nowarn -source 8 -target 8 -cp "$android" -d "$work/classes" "$here"/src/app/wayfare/testgallery/*.java
"$tools/d8" --lib "$android" --min-api 24 --output "$work" "$work"/classes/app/wayfare/testgallery/*.class
"$tools/aapt2" link --manifest "$here/AndroidManifest.xml" -I "$android" --min-sdk-version 24 --target-sdk-version 34 -o "$work/bare.apk"
(cd "$work" && zip -q -j bare.apk classes.dex)
"$tools/zipalign" -f -p 4 "$work/bare.apk" "$work/aligned.apk"
keytool -genkeypair -keystore "$work/test.jks" -storepass android -keypass android -alias test -dname "CN=Test gallery" -keyalg RSA -keysize 2048 -validity 30 2> /dev/null
"$tools/apksigner" sign --ks "$work/test.jks" --ks-pass pass:android --out "$out" "$work/aligned.apk"
echo "made $(basename "$out") with $(basename "$tools") and $(basename "$(dirname "$android")")"
