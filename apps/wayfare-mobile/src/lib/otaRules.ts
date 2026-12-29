/**
 * Over-the-air fixes (EAS Update): the rules `scripts/publish-update.cjs` follows, kept pure so they
 * are tested. A fix is only JavaScript; it is built with exactly the settings the store build used
 * and only goes out when a store build with the same native code exists to receive it.
 */

export type Platform = 'android' | 'ios';
export type PublishArgs = {
  channel: string;
  message: string;
  platforms: Platform[];
  /** 1–100: share of phones that get the fix now (the rest keep the previous one). */
  rollout?: number;
  /** Put phones back on the store build's own code instead of publishing. */
  undo: boolean;
  /** Build and check everything, publish nothing. */
  dryRun: boolean;
};

type EasJson = { build?: Record<string, { channel?: string; developmentClient?: boolean; env?: Record<string, string> }> };

const USAGE =
  'npm run update:publish -- --channel production --message "What the fix does" [--rollout 20] [--platform android|ios|all] [--dry-run]\n' +
  '  undo the last fix:  npm run update:publish -- --channel production --undo --message "Why"';

export function parsePublishArgs(argv: string[]): PublishArgs {
  const value = (name: string) => {
    const at = argv.indexOf(name);
    if (at === -1) return undefined;
    const v = argv[at + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${name} needs a value.\n${USAGE}`);
    return v;
  };
  const known = new Set(['--channel', '--message', '--rollout', '--platform', '--dry-run', '--undo']);
  for (const a of argv) if (a.startsWith('--') && !known.has(a)) throw new Error(`Unknown option ${a}.\n${USAGE}`);

  const channel = value('--channel')?.trim();
  if (!channel) throw new Error(`Say which phones get the fix with --channel (preview or production).\n${USAGE}`);
  const message = value('--message')?.trim() ?? '';
  if (!message) throw new Error(`Describe the fix with --message; it shows in the EAS dashboard.\n${USAGE}`);

  const platformArg = value('--platform') ?? 'android';
  const platforms: Platform[] =
    platformArg === 'all' ? ['android', 'ios'] : platformArg === 'android' || platformArg === 'ios' ? [platformArg] : [];
  if (!platforms.length) throw new Error(`--platform must be android, ios or all.\n${USAGE}`);

  const rolloutArg = value('--rollout');
  let rollout: number | undefined;
  if (rolloutArg !== undefined) {
    rollout = Number(rolloutArg);
    if (!Number.isInteger(rollout) || rollout < 1 || rollout > 100) throw new Error('--rollout must be a whole number from 1 to 100.');
  }
  const undo = argv.includes('--undo');
  if (undo && rollout !== undefined) throw new Error('--undo goes to every phone at once; leave out --rollout.');
  return { channel, message, platforms, rollout, undo, dryRun: argv.includes('--dry-run') };
}

/** The store build profile whose builds listen on this channel (its env is what they were built with). */
export function profileForChannel(eas: EasJson, channel: string): { name: string; env: Record<string, string> } {
  const entries = Object.entries(eas.build ?? {}).filter(([, p]) => p.channel === channel && !p.developmentClient);
  if (entries.length !== 1) {
    const channels = Object.values(eas.build ?? {}).flatMap(p => (p.channel && !p.developmentClient ? [p.channel] : []));
    throw new Error(
      entries.length
        ? `More than one build profile in eas.json uses channel "${channel}"; the fix can't know which settings to use.`
        : `No store build profile in eas.json uses channel "${channel}". Channels: ${channels.join(', ') || 'none'}.`
    );
  }
  const [name, profile] = entries[0];
  return { name, env: { ...(profile.env ?? {}) } };
}

/**
 * The environment a fix is bundled in: the store build's own EXPO_PUBLIC_* values (from eas.json, as
 * on EAS, where the shell's never reach a build) and nothing from .env files.
 */
export function updateEnv(shell: Record<string, string | undefined>, profileEnv: Record<string, string>) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(shell)) if (v !== undefined && !k.startsWith('EXPO_PUBLIC_')) env[k] = v;
  return { ...env, ...profileEnv, EXPO_NO_DOTENV: '1' };
}

/** Problems with a built fix's JavaScript, found before it is uploaded. */
export function bundleProblems(bundle: string, env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  const url = env.EXPO_PUBLIC_SUPABASE_URL ?? '';
  let host = '';
  try {
    host = new URL(url).host;
  } catch {
    // reported below
  }
  if (!host) problems.push('The store build profile has no EXPO_PUBLIC_SUPABASE_URL: the fix would turn off accounts and sync.');
  else if (!bundle.includes(host)) problems.push(`The built fix does not contain ${host}: it would turn off accounts and sync.`);
  if (bundle.length < 100_000) problems.push('The built fix is suspiciously small; the export probably failed.');
  return problems;
}

/**
 * Why nothing went out. Store builds carry Google's Firebase file (app.config.ts), so it is part of
 * their native fingerprint: on a machine without it nothing ever matches, whatever the fix is.
 */
export function noMatchingBuildMessage(channel: string, platform: Platform, runtimeVersion: string, firebaseFileFound = true) {
  return [
    `No finished ${platform} store build on channel "${channel}" has this native code (runtime ${runtimeVersion.slice(0, 12)}…).`,
    ...(platform === 'android' && !firebaseFileFound
      ? [
          "The likely reason is not the fix: Google's Firebase file is not on this machine, and store builds",
          'carry it. Point GOOGLE_SERVICES_JSON at the file, or run the Expo workflow "Wayfare fix to installed',
          'apps (production)" (.eas/workflows/wayfare-ota.yml), which has it.',
        ]
      : [
          'An update would reach no one. Either the native side changed since the store build (a new or',
          'upgraded native library, a permission, an icon, app.config.ts) and this needs a new store build,',
          'or there is no store build on this channel yet.',
        ]),
  ].join('\n');
}

/** The version shown in Settings and sent with reports: "0.9.0", or "0.9.0+1a2b3c4d" on a downloaded fix. */
export function versionLabel(version: string, update: { isEnabled: boolean; isEmbeddedLaunch: boolean; updateId: string | null }) {
  if (!update.isEnabled || update.isEmbeddedLaunch || !update.updateId) return version;
  return `${version}+${update.updateId.replace(/-/g, '').slice(0, 8)}`.slice(0, 20);
}
