// What counts as "native code" for over-the-air fixes (app.config.ts → runtimeVersion: fingerprint).
// A fix only reaches store builds whose fingerprint matches, so anything listed here that changes
// without changing the app's native code would cut every phone off from fixes until the next store
// build. Left out, because none of them changes what a fix can call on the phone:
//   - npm scripts (package.json "scripts") and .gitignore
//   - eas.json: store-submission details, build type and channel. Its EXPO_PUBLIC_* values reach the
//     native config through app.config.ts, which stays in the fingerprint.
//   - version and build numbers: EAS counts the build number at build time (appVersionSource remote).
// Native modules, their versions, config plugins, permissions, icons and the rest of app.config.ts
// stay in. `npm test` checks this file (src/lib/__tests__/ota-config.test.ts).
const { SourceSkips } = require('expo/fingerprint');

/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips:
    SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun |
    SourceSkips.PackageJsonScriptsAll |
    SourceSkips.GitIgnore |
    SourceSkips.ExpoConfigVersions,
  ignorePaths: ['eas.json'],
};
