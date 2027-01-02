#!/usr/bin/env bash
# For a while only. "build": a tiny player of its own, with the same Media3 as the app. "run IN OUT": plays clips with it in both kinds of
# surface, and takes pictures.
set -u
if [ "$1" = build ]; then
  mkdir -p mini/app/src/main/java/mini && cd mini
  cat > settings.gradle <<'X'
pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
include ':app'
X
  echo 'android.useAndroidX=true' > gradle.properties
  cat > app/build.gradle <<'X'
plugins { id 'com.android.application' version '8.12.0' }
android {
  namespace 'mini.player'
  compileSdk 36
  defaultConfig { applicationId 'mini.player'; minSdk 24; targetSdk 28; versionCode 1; versionName '1' }
  compileOptions { sourceCompatibility 17; targetCompatibility 17 }
  lint { checkReleaseBuilds false }
}
dependencies { implementation 'androidx.media3:media3-exoplayer:1.9.0' }
X
  cat > app/src/main/AndroidManifest.xml <<'X'
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE"/>
  <application android:label="mini" android:theme="@android:style/Theme.Black.NoTitleBar.Fullscreen">
    <activity android:name="mini.Main" android:exported="true"/>
  </application>
</manifest>
X
  cat > app/src/main/java/mini/Main.java <<'X'
package mini;
import android.app.Activity; import android.net.Uri; import android.os.*; import android.util.Log; import android.view.*; import android.widget.FrameLayout;
import androidx.media3.common.*; import androidx.media3.exoplayer.ExoPlayer;
public class Main extends Activity {
  ExoPlayer p; final Handler h = new Handler(Looper.getMainLooper());
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    boolean texture = getIntent().getBooleanExtra("texture", false), mute = getIntent().getBooleanExtra("mute", false); String f = getIntent().getStringExtra("file");
    FrameLayout all = new FrameLayout(this); final View v = texture ? new TextureView(this) : new SurfaceView(this);
    all.addView(v, new FrameLayout.LayoutParams(1080, 1920)); setContentView(all);
    p = new ExoPlayer.Builder(this).build();
    final boolean tex = texture; Runnable attach = new Runnable() { public void run() { Log.i("mini", "surface given"); if (tex) p.setVideoTextureView((TextureView) v); else p.setVideoSurfaceView((SurfaceView) v); } };
    if (getIntent().getBooleanExtra("late", false)) h.postDelayed(attach, 1500); else attach.run();
    if (mute) p.setTrackSelectionParameters(p.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, true).build());
    p.addListener(new Player.Listener() {
      @Override public void onVideoSizeChanged(VideoSize s) { Log.i("mini", "size " + s.width + "x" + s.height); if (s.width > 0) v.setLayoutParams(new FrameLayout.LayoutParams(1080, 1080 * s.height / s.width)); }
      @Override public void onPlayerError(PlaybackException e) { Log.e("mini", "broke " + e.getErrorCodeName(), e); }
      @Override public void onPlaybackStateChanged(int s) { Log.i("mini", "state " + s); }
      @Override public void onRenderedFirstFrame() { Log.i("mini", "first frame shown"); } });
    p.setMediaItem(MediaItem.fromUri(Uri.fromFile(new java.io.File(f)))); p.prepare(); p.play();
    h.post(new Runnable() { public void run() { Log.i("mini", "at " + p.getCurrentPosition() + " ms, playing " + p.isPlaying()); h.postDelayed(this, 1000); } });
  }
  @Override protected void onDestroy() { h.removeCallbacksAndMessages(null); p.release(); super.onDestroy(); }
}
X
  export JAVA_HOME="$JAVA_HOME_17_X64"; gradle --no-daemon -q :app:assembleDebug 2>&1 | tail -30; ls -la app/build/outputs/apk/debug/*.apk; exit
fi
IN=$2; OUT=$3; mkdir -p "$OUT/screens"
command -v ffmpeg > /dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq ffmpeg; } > /dev/null 2>&1
ffmpeg -v error -y -f lavfi -i "testsrc2=size=1920x1080:rate=30" -t 20 -c:v libx264 -preset veryfast -pix_fmt yuv420p flat.mp4; ffmpeg -v error -y -display_rotation 90 -i flat.mp4 -c copy turned.mp4
adb root > /dev/null 2>&1; sleep 3; adb wait-for-device; adb shell input keyevent 82; adb shell mkdir -p /sdcard/Movies
adb push "$(find "$IN" -name clip-now.mp4 | head -1)" /sdcard/Movies/now.mp4; adb push "$(find "$IN" -name clip-kept.mp4 | head -1)" /sdcard/Movies/kept.mp4; adb push turned.mp4 /sdcard/Movies/turned.mp4
adb install -r -g mini/app/build/outputs/apk/debug/app-debug.apk
n=0
for how in "now false false" "now false true" "now true true" "turned false true" "kept false true"; do
  set -- $how; n=$((n + 1)); adb logcat -c; adb shell am force-stop mini.player
  adb shell am start -W -n mini.player/mini.Main --es file /sdcard/Movies/$1.mp4 --ez texture $2 --ez late $3 > /dev/null; sleep 1
  for i in 1 2 3 4; do adb exec-out screencap -p > "$OUT/screens/5$n-$1-texture-$2-late-$3-$i.png"; sleep 1; done
  echo "## $1, texture $2, late $3"; adb logcat -d -s mini:* ExoPlayerImplInternal:* MediaCodecVideoRenderer:* AudioTrack:W | cut -c1-200 | tr -d '\r' | tail -16
  adb logcat -d | grep -iE "goldfish.h264|OMX.google.h264|c2.android.avc|rotation" | cut -c1-200 | head -4
done
