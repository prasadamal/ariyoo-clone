import fs from 'node:fs';
import path from 'node:path';
import { ExpoConfig, ConfigContext } from 'expo/config';
import { AndroidConfig, ConfigPlugin, withAndroidManifest, withAndroidStyles, withExpoPlist, withAppBuildGradle, withInfoPlist, withMainActivity } from 'expo/config-plugins';

const BUNDLE_ID = 'app.ariyoo.wayfare';
/**
 * What R8 must leave alone so that settings still reach Expo's phone parts (recording a route, the shortcuts on the app icon,
 * restarting into a new version): these parts are found by their name. Expo 58 brings the same rules along; take them out then.
 */
const R8_RULES = [
  '-keep interface expo.modules.kotlin.records.Record',
  '-keep @interface expo.modules.kotlin.records.Field { *; }',
  '-keep @interface expo.modules.kotlin.records.Required { *; }',
  '# The code of an error is made from the name of its class.',
  '-keepnames class * extends expo.modules.kotlin.exception.CodedException',
  '# R8 may not merge the small classes of the part that makes clips smaller: the merged ones ask Android 11 and older for a class',
  '# that came with Android 12, and the app closes (e2e/newer-android.py looks for that in every built app).',
  '-keep,allowshrinking,allowobfuscation class androidx.media3.transformer.** { *; }',
].join('\n');
const BG = '#ffffff';
const BRAND = '#6a01a3';
// Android push (FCM): google-services.json from the Firebase console, saved next to this file or
// uploaded as the EAS file variable GOOGLE_SERVICES_JSON.
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ??
  (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);
// The project id `eas init` prints for this app. EAS builds and remote push need it, and EAS CLI
// does not read .env files, so paste it here (or export EAS_PROJECT_ID before every eas command).
const easProjectId = process.env.EAS_PROJECT_ID || 'ec83155f-8a41-45ac-9f51-0c0a96a320ca';

/**
 * Apple rejects background modes an app does not use (guideline 2.5.4). Wayfare needs exactly one:
 * location, for route recording and live-location links the traveller starts.
 */
const withOnlyLocationBackgroundMode: ConfigPlugin = c =>
  withInfoPlist(c, cfg => {
    cfg.modResults.UIBackgroundModes = ['location'];
    return cfg;
  });

/**
 * Android's GWP-ASan memory sampler watches a random few app launches. On Android 14 its own stack
 * walker can fault while recording a JavaScript-engine (Hermes) allocation and close the app at
 * start-up (seen on the device checks: SIGSEGV in android_unsafe_frame_pointer_chase, 80 ms after
 * launch). It is a debugging aid with nothing in it for travellers, so it is switched off for Wayfare.
 */
const withoutGwpAsan: ConfigPlugin = c =>
  withAndroidManifest(c, cfg => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) (app.$ as Record<string, string>)['android:gwpAsanMode'] = 'never';
    return cfg;
  });

// The next two change how Android's own part behaves, not what a fix over the air can call. Written here, they stay out of
// the fingerprint, so fixes keep reaching the store builds made before them. In a file of their own they would count.

/**
 * Android closes apps in the background to free memory. Opening one again, it first repeats what the app was opened with
 * the last time (a share, a link, a shortcut, a notification), and hands over what was tapped just now a moment later,
 * before Wayfare's own code runs. Expo's start screen takes the first for new and loses the second, Google's answer from
 * the browser included. Here the first is dropped, and the second counts as what opened the app. Opened from the list of
 * recent apps, there is nothing new either.
 */
const withFreshStart: ConfigPlugin = c =>
  withMainActivity(c, cfg => {
    const start = 'override fun onCreate(savedInstanceState: Bundle?) {';
    if (cfg.modResults.contents.includes('addOnNewIntentListener')) return cfg; // written already
    if (!cfg.modResults.contents.includes(start)) throw new Error(`Expo's MainActivity changed, there is no "${start}" in it: see withFreshStart in app.config.ts`);
    cfg.modResults.contents = cfg.modResults.contents.replace(start, () => `${start}
    val fromRecents = (intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    if (savedInstanceState != null || fromRecents) {
      intent = android.content.Intent(android.content.Intent.ACTION_MAIN)
      expo.modules.linking.ExpoLinkingModule.initialURL = null
    }
    // Only what Expo did not take comes here, because the app was not loaded yet: the libraries look at it as at a start.
    addOnNewIntentListener {
      intent = it
      it.data?.let { url -> expo.modules.linking.ExpoLinkingModule.initialURL = url }
      expo.modules.quickactions.QuickActionsReactActivityLifecycleListener(this).onCreate(this, null)
      expo.modules.shareintent.ExpoShareIntentReactActivityLifecycleListener(this).onCreate(this, null)
      expo.modules.notifications.service.delegates.ExpoNotificationLifecycleListener().onCreate(this, null)
    }`);
    return cfg;
  });

/**
 * React Native makes a line's box as wide as its letters' official widths. Since Android 15 a text also asks for room for
 * ink that leans over its edge ("jaipur trip", handwriting), and then moves its last word to a second line that nobody sees.
 * This keeps the way of Android 14, as React Native's coming versions do (ReactTextView, setUseBoundsForWidth).
 */
const withWholeLines: ConfigPlugin = c =>
  withAndroidStyles(c, cfg => {
    const style = (name: string, parent: string | undefined, item: string, value: string) => {
      cfg.modResults = AndroidConfig.Styles.assignStylesValue(cfg.modResults, { add: true, parent: { name, parent }, name: item, value });
    };
    style('AppText', 'Widget.AppCompat.TextView', 'android:useBoundsForWidth', 'false');
    style('AppTheme', undefined, 'android:textViewStyle', '@style/AppText');
    return cfg;
  });

/**
 * How long a start waits for a fix that came out since the phone last opened Wayfare (milliseconds). The start screen stays
 * up while the phone checks, and if a new fix downloads in that time, Wayfare opens on it straight away: nobody has to close
 * and open the app again to get it. No fix, or no network: it opens on what's on the phone as soon as the check ends. A slow
 * download that runs past this is used from the next start, as before.
 * Written here as a plugin, not as updates.fallbackToCacheTimeout, it stays out of the fingerprint, so store builds with and
 * without it share one runtime version and every fix reaches both. It changes when Expo's own code starts, not what a fix
 * can call.
 */
export const LAUNCH_WAIT_MS = 10_000;
const withLatestFixOnOpen: ConfigPlugin = c =>
  withExpoPlist(
    withAndroidManifest(c, cfg => {
      const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
      AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'expo.modules.updates.EXPO_UPDATES_LAUNCH_WAIT_MS', String(LAUNCH_WAIT_MS));
      return cfg;
    }),
    cfg => {
      cfg.modResults.EXUpdatesLaunchWaitMs = LAUNCH_WAIT_MS;
      return cfg;
    }
  );

/**
 * Lets Android's own shrinker (R8) make the code faster too, not only smaller, as Google Play asks for. Expo's template still
 * names the older list of rules, which switches that off.
 */
const withOptimizedCode: ConfigPlugin = c =>
  withAppBuildGradle(c, cfg => {
    const before = 'getDefaultProguardFile("proguard-android.txt")';
    const after = 'getDefaultProguardFile("proguard-android-optimize.txt")';
    if (cfg.modResults.contents.includes(after)) return cfg; // Expo does it itself, or it is written already
    if (!cfg.modResults.contents.includes(before)) throw new Error(`Expo's build.gradle changed, there is no ${before} in it: see withOptimizedCode in app.config.ts`);
    cfg.modResults.contents = cfg.modResults.contents.replace(before, after);
    return cfg;
  });

/**
 * Up to Android 9 a camera app can only hand its photo over if Wayfare may write to the phone's storage (the picker library
 * asks for it together with the camera). Newer phones need no such permission and don't get it: the libraries ask for it up to
 * Android 12, this holds them to 9.
 */
const withCameraOnOldPhones: ConfigPlugin = c =>
  withAndroidManifest(c, cfg => {
    const name = 'android.permission.WRITE_EXTERNAL_STORAGE';
    const { manifest } = cfg.modResults;
    AndroidConfig.Manifest.ensureToolsAvailable(cfg.modResults);
    manifest['uses-permission'] = (manifest['uses-permission'] ?? []).filter(p => p.$['android:name'] !== name);
    manifest['uses-permission'].push({ $: { 'android:name': name, 'android:maxSdkVersion': '28', 'tools:replace': 'android:maxSdkVersion' } as never });
    return cfg;
  });

export default ({ config }: ConfigContext): ExpoConfig =>
  withCameraOnOldPhones(withOptimizedCode(withLatestFixOnOpen(withWholeLines(withFreshStart(withoutGwpAsan(withOnlyLocationBackgroundMode({
    ...config,
    name: 'Wayfare',
    slug: 'wayfare',
    owner: 'prasadaamals-team',
    // Shown on Google Play as the version name. The build number (versionCode) is counted by EAS.
    version: '1.1.0',
    // Fixes without a store review (EAS Update; `npm run update:publish`, README "Shipping a fix").
    // The runtime version is a fingerprint of everything native: an update only reaches store builds
    // with exactly the same native code, so a fix can never call native code a phone doesn't have.
    runtimeVersion: { policy: 'fingerprint' },
    updates: {
      url: `https://u.expo.dev/${easProjectId}`,
      // Check for a fix at every start. The wait for it is set by withLatestFixOnOpen (LAUNCH_WAIT_MS), not here,
      // so that it stays out of the fingerprint; this 0 is overwritten in the native files.
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
    // 'web' is the browser version at ariyoo.app/wayfare/app (scripts/build-web.mjs, public/, src/web/).
    platforms: ['ios', 'android', 'web'],
    orientation: 'portrait',
    scheme: 'wayfare',
    userInterfaceStyle: 'automatic',
    icon: './assets/icon.png',
    ios: {
      bundleIdentifier: BUNDLE_ID,
      buildNumber: '4',
      // iPhone only for the first release: iPad would need its own screenshots, layouts and review.
      // (iPads can still run the iPhone app.)
      supportsTablet: false,
      // "Continue with Apple" (src/lib/appleSignIn.ts): required beside Google sign-in (guideline 4.8).
      usesAppleSignIn: true,
      config: {
        usesNonExemptEncryption: false,
      },
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          'Wayfare uses your location to tag journal moments with where you were, record the route of a journey you start, and share your live location with people you choose.',
        // Never requested ("While using" is enough), but iOS requires the strings because the binary links the API.
        NSLocationAlwaysAndWhenInUseUsageDescription:
          'Wayfare records a journey route or a live-location link only after you start it, and stops when you stop it.',
        NSLocationAlwaysUsageDescription:
          'Wayfare records a journey route or a live-location link only after you start it, and stops when you stop it.',
        // The plugins below set these too; every copy says the same, so the order never matters.
        NSPhotoLibraryUsageDescription: 'Wayfare uses the photos you choose so you can add them to journal moments and trip covers. Photos stay on your phone unless you add them.',
        NSPhotoLibraryAddUsageDescription:
          'Wayfare saves the photos you take with its camera to your photo library, if "Save photos I take to my gallery" is on in Settings.',
        NSCameraUsageDescription: 'Wayfare uses the camera to take photos for your journal moments and trip covers.',
        NSMicrophoneUsageDescription: 'Wayfare records voice notes for your journal when you tap the microphone.',
        NSFaceIDUsageDescription: 'Wayfare uses Face ID to lock your private travel journal, if you switch the lock on.',
        ITSAppUsesNonExemptEncryption: false,
      },
      // "Required reason" API declarations, merged from the PrivacyInfo.xcprivacy files of React Native
      // and the native libraries in node_modules (Apple does not reliably read static pods' own files).
      privacyManifests: {
        NSPrivacyAccessedAPITypes: [
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1', '1C8F.1'] },
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'] },
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'] },
        ],
      },
    },
    android: {
      package: BUNDLE_ID,
      versionCode: 4,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      permissions: [
        'INTERNET',
        'ACCESS_NETWORK_STATE',
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'CAMERA',
        'RECORD_AUDIO',
        'POST_NOTIFICATIONS',
        'VIBRATE',
        'USE_BIOMETRIC',
      ],
      // Route recording runs as a foreground service started from the app, which needs no
      // background-location permission. Photos are chosen with the system photo picker, which needs
      // no storage or media permission, so Play's photo-permission declaration doesn't apply. (WRITE_EXTERNAL_STORAGE is for
      // the camera on Android 9 and older only: withCameraOnOldPhones.)
      // ("Add photos from these dates" read the gallery by date; it is off for the first release.)
      blockedPermissions: [
        'android.permission.ACCESS_BACKGROUND_LOCATION',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_AUDIO',
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
        'android.permission.SYSTEM_ALERT_WINDOW',
        // Wayfare never reads or writes your contacts (companions are typed).
        'android.permission.READ_CONTACTS',
        'android.permission.WRITE_CONTACTS',
        // "Add to calendar" opens your calendar app with the journey filled in; no calendar access.
        'android.permission.READ_CALENDAR',
        'android.permission.WRITE_CALENDAR',
      ],
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        // Android 13+ themed icons: the mark alone, which the phone tints to match the wallpaper.
        monochromeImage: './assets/adaptive-icon-monochrome.png',
        backgroundColor: BG,
      },
    },
    plugins: [
      'expo-router',
      // Store builds drop unused code and images (smaller download).
      ['expo-build-properties', { android: { enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true, extraProguardRules: R8_RULES } }],
      [
        'expo-splash-screen',
        {
          // White behind the logo, matching the icon, so only the mark shows.
          image: './assets/icon.png',
          imageWidth: 200,
          resizeMode: 'contain',
          backgroundColor: BG,
        },
      ],
      'expo-secure-store',
      'expo-sqlite',
      // Maps: MapLibre with free OpenStreetMap tiles (OpenFreeMap). No Google Maps key needed.
      '@maplibre/maplibre-react-native',
      'expo-localization',
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'Wayfare uses your location to tag journal moments with where you were, record the route of a journey you start, and share your live location with people you choose.',
          locationAlwaysAndWhenInUsePermission:
            'Wayfare records a journey route or a live-location link only after you start it, and stops when you stop it.',
          isIosBackgroundLocationEnabled: true,
          isAndroidBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: true,
          androidForegroundServiceIcon: './assets/notification-icon.png',
          // expo-location links CoreMotion, so iOS needs the string even though Wayfare never asks.
          motionUsagePermission: 'Wayfare never reads motion or fitness activity; route recording uses location only.',
        },
      ],
      [
        'expo-notifications',
        {
          icon: './assets/notification-icon.png',
          color: '#6a01a3',
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission: 'Wayfare uses the photos you choose so you can add them to journal moments and trip covers. Photos stay on your phone unless you add them.',
          cameraPermission: 'Wayfare uses the camera to take photos for your journal moments and trip covers.',
          // Must not be `false`: that would also strip RECORD_AUDIO, which voice notes need.
          microphonePermission: 'Wayfare records voice notes for your journal when you tap the microphone.',
        },
      ],
      [
        'expo-audio',
        {
          microphonePermission: 'Wayfare records voice notes for your journal when you tap the microphone.',
          recordAudioAndroid: true,
          enableBackgroundRecording: false,
          enableBackgroundPlayback: false,
        },
      ],
      // "Add to calendar" shows the phone's own new-event form. iOS 17+ needs no access for that;
      // iOS 16 asks once. Wayfare never reads calendars or reminders; iOS needs the strings anyway.
      [
        'expo-calendar',
        {
          calendarPermission: 'Wayfare adds a journey to your calendar when you tap "Add to calendar". It never reads your events.',
          remindersPermission: 'Wayfare never reads or changes your reminders.',
        },
      ],
      ['expo-local-authentication', { faceIDPermission: 'Wayfare uses Face ID to lock your private travel journal, if you switch the lock on.' }],
      // Video clips in moments (kept on this phone only).
      'expo-video',
      // Share into Wayfare from WhatsApp, Instagram, the gallery and other apps (Android).
      [
        'expo-share-intent',
        {
          disableIOS: true,
          // Videos too, unless clips are switched off (EXPO_PUBLIC_WAYFARE_VIDEO=0, src/lib/features.ts).
          androidIntentFilters: ['text/*', 'image/*', ...(process.env.EXPO_PUBLIC_WAYFARE_VIDEO !== '0' ? ['video/*'] : [])],
          androidMultiIntentFilters: ['image/*', ...(process.env.EXPO_PUBLIC_WAYFARE_VIDEO !== '0' ? ['video/*'] : [])],
        },
      ],
      // Long-press the app icon: New moment, Start a journey, Voice note, Trip notes.
      [
        'expo-quick-actions',
        {
          androidIcons: {
            shortcut_moment: { foregroundImage: './assets/shortcuts/moment.png', backgroundColor: BRAND },
            shortcut_journey: { foregroundImage: './assets/shortcuts/journey.png', backgroundColor: BRAND },
            shortcut_record: { foregroundImage: './assets/shortcuts/record.png', backgroundColor: BRAND },
            shortcut_notes: { foregroundImage: './assets/shortcuts/notes.png', backgroundColor: BRAND },
          },
        },
      ],
      // iPhone: the journey widget (Home Screen and Lock Screen) and the Live Activity on the Lock Screen
      // and in the Dynamic Island while a route records or a live link is on (src/ios/). Android's
      // widgets are the next plugin; package.json keeps this module out of Android builds (@expo/ui stays: expo-router loads it on Android).
      [
        'expo-widgets',
        {
          bundleIdentifier: `${BUNDLE_ID}.widgets`,
          groupIdentifier: `group.${BUNDLE_ID}`,
          widgets: [
            {
              name: 'WayfareTrip',
              displayName: 'Wayfare journey',
              description: "The journey you're on, or the countdown to the next",
              ios: {
                supportedFamilies: ['systemSmall', 'systemMedium', 'accessoryRectangular', 'accessoryInline'],
                initialLayout: './src/ios/TripWidget.tsx',
              },
              android: null,
            },
          ],
        },
      ],
      // Home-screen widgets (Android): the journey you're on or the countdown; four quick buttons.
      [
        'react-native-android-widget',
        {
          widgets: [
            {
              name: 'WayfareTrip',
              label: 'Wayfare journey',
              description: "The journey you're on, or the countdown to the next",
              minWidth: '110dp',
              minHeight: '110dp',
              targetCellWidth: 2,
              targetCellHeight: 2,
              resizeMode: 'horizontal|vertical',
              widgetFeatures: 'reconfigurable|configuration_optional',
              updatePeriodMillis: 3 * 60 * 60 * 1000,
            },
            {
              name: 'WayfareActions',
              label: 'Wayfare quick actions',
              description: 'Add moment, Moments, Notes and Record for the journey you are on',
              minWidth: '250dp',
              minHeight: '110dp',
              targetCellWidth: 4,
              targetCellHeight: 2,
              resizeMode: 'horizontal|vertical',
              widgetFeatures: 'reconfigurable|configuration_optional',
              updatePeriodMillis: 3 * 60 * 60 * 1000,
            },
          ],
        },
      ],
    ],
    // The browser version is served from a path of ariyoo.app. Only its build sets this, so phone builds don't change.
    experiments: { typedRoutes: true, ...(process.env.WAYFARE_WEB_BASE_URL ? { baseUrl: process.env.WAYFARE_WEB_BASE_URL } : {}) },
    extra: {
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  })))))));
