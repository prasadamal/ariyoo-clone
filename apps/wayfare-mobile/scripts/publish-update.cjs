#!/usr/bin/env node
// Ship a JavaScript fix to installed apps without a store review (EAS Update).
//
//   npm run update:publish -- --channel production --message "Fix: expenses total" [--rollout 20]
//   npm run update:publish -- --channel production --undo --message "Back to the store build"
//   add --dry-run to build and check everything without publishing
//
// Expo's workflow .eas/workflows/wayfare-ota.yml runs this for production; GitHub → Actions → "Wayfare fix
// without a store review" does too, once it has its secret (README, "Shipping a fix without a store review").
// Steps: bundle with the store build's own settings (eas.json) → check the bundle reaches Wayfare's
// server → work out the native fingerprint → refuse unless a finished store build on that channel has
// the same one (otherwise the fix reaches no one) → publish. Rules: src/lib/otaRules.ts.
require('tsx/cjs');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { bundleProblems, noMatchingBuildMessage, parsePublishArgs, profileForChannel, updateEnv } = require('../src/lib/otaRules.ts');

// Same EAS CLI as the store-build workflow (.github/workflows/wayfare-eas-build.yml).
const EAS_CLI = 'eas-cli@27.10.0';
const app = path.resolve(__dirname, '..');
const dist = path.join(app, 'dist');

function run(cmd, args, env, { capture = false } = {}) {
  const shown = [cmd, ...args].map(a => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ');
  console.log(`\n$ ${shown}`);
  const r = spawnSync(cmd, args, { cwd: app, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`Failed: ${shown}`);
  return r.stdout ?? '';
}

function readBundle(platform) {
  const dir = path.join(dist, '_expo', 'static', 'js', platform);
  if (!fs.existsSync(dir)) return '';
  return fs
    .readdirSync(dir)
    .filter(f => /\.(hbc|js)$/.test(f))
    .map(f => fs.readFileSync(path.join(dir, f)).toString('latin1'))
    .join('\n');
}

function main() {
  const args = parsePublishArgs(process.argv.slice(2));
  const eas = JSON.parse(fs.readFileSync(path.join(app, 'eas.json'), 'utf8'));
  const profile = profileForChannel(eas, args.channel);
  const env = updateEnv(process.env, profile.env);
  console.log(`Channel "${args.channel}" (store build profile "${profile.name}"), ${args.platforms.join(' + ')}.`);
  console.log(`Settings from eas.json: ${Object.keys(profile.env).join(', ') || 'none'}.`);
  // Found the way app.config.ts finds it: the variable when it is set, else the file next to it.
  const firebaseFile = env.GOOGLE_SERVICES_JSON ?? 'google-services.json';
  const firebaseFileFound = Boolean(firebaseFile) && fs.existsSync(path.resolve(app, firebaseFile));
  if (args.platforms.includes('android')) {
    console.log(`Google's Firebase file (store builds carry it): ${firebaseFileFound ? 'found' : 'not on this machine, so probably nothing will match'}.`);
  }

  const platformArgs = args.platforms.flatMap(p => ['--platform', p]);
  if (!args.undo) {
    fs.rmSync(dist, { recursive: true, force: true });
    run('npx', ['expo', 'export', '--output-dir', 'dist', '--dump-sourcemap', '--dump-assetmap', ...platformArgs], env);
    for (const platform of args.platforms) {
      const problems = bundleProblems(readBundle(platform), env);
      if (problems.length) throw new Error(`${platform}: ${problems.join(' ')}`);
      console.log(`✔ ${platform} bundle checked: it talks to ${new URL(env.EXPO_PUBLIC_SUPABASE_URL).host}.`);
    }
  }

  for (const platform of args.platforms) {
    const resolved = JSON.parse(run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], env, { capture: true }));
    const runtime = resolved.runtimeVersion;
    console.log(`${platform} runtime (native fingerprint): ${runtime}`);
    const builds = JSON.parse(
      run(
        'npx',
        ['--yes', EAS_CLI, 'build:list', '--platform', platform, '--channel', args.channel, '--runtime-version', runtime, '--status', 'finished', '--limit', '1', '--json', '--non-interactive'],
        env,
        { capture: true }
      ) || '[]'
    );
    if (!builds.length) throw new Error(noMatchingBuildMessage(args.channel, platform, runtime, firebaseFileFound));
    const b = builds[0];
    console.log(`✔ ${platform}: store build ${b.appVersion ?? ''} (${b.appBuildVersion ?? '?'}) from ${String(b.createdAt ?? '').slice(0, 10)} has the same native code.`);
    if (args.undo) {
      if (args.dryRun) continue;
      run('npx', ['--yes', EAS_CLI, 'update:roll-back-to-embedded', '--channel', args.channel, '--platform', platform, '--runtime-version', runtime, '--message', args.message, '--non-interactive'], env);
    }
  }

  if (args.dryRun) {
    console.log('\nDry run: everything checked, nothing published.');
    return;
  }
  if (!args.undo) {
    run(
      'npx',
      [
        '--yes', EAS_CLI, 'update',
        '--channel', args.channel,
        '--environment', profile.name,
        '--message', args.message,
        '--platform', args.platforms.length === 2 ? 'all' : args.platforms[0],
        '--skip-bundler', '--input-dir', 'dist',
        ...(args.rollout ? ['--rollout-percentage', String(args.rollout)] : []),
        '--non-interactive',
      ],
      env
    );
  }
  console.log(
    args.undo
      ? '\nDone: phones go back to the store build\'s own code at their next start.'
      : '\nPublished. Phones download it at their next start and use it from the start after. Watch it in the EAS dashboard → Updates.'
  );
}

try {
  main();
} catch (err) {
  console.error(`\n✖ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
