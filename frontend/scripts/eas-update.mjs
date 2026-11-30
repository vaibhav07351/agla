/**
 * Publish a signed patch update (EAS Update) to one channel, then upload source maps to Sentry.
 *
 *   npm run update:preview -- "Fix the alarm sound"
 *   npm run update:prod -- "Fix the alarm sound"
 *
 * `eas update` bundles with this computer's environment, not the build profile's env in
 * eas.json, so values that must match the store build are pinned here: an update can never
 * ship pointing at a test server.
 *
 * Updates are code-signed (docs/security.md 3.6). The private key lives OUTSIDE the repo;
 * point AGLA_UPDATE_PRIVATE_KEY at it. Without it this script refuses to publish.
 */
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

/** Production share API. Set once hosting is decided (HANDOFF.md, open decisions); https only. */
const PROD_API_URL = '';

const channel = process.argv[2];
// Characters a Windows shell would treat as syntax are dropped from the message.
const message = process.argv
  .slice(3)
  .join(' ')
  .replace(/["%^&|<>]/g, '')
  .trim();
const onWindows = process.platform === 'win32';

function fail(text) {
  console.error(text);
  process.exit(2);
}

if (!['preview', 'production'].includes(channel) || !message) {
  fail('Usage: node scripts/eas-update.mjs <preview|production> "<what changed>"');
}
if (!PROD_API_URL.startsWith('https://')) {
  fail('PROD_API_URL is not set in scripts/eas-update.mjs (must be https).');
}
const keyPath = process.env.AGLA_UPDATE_PRIVATE_KEY ?? '';
// The path is the publisher's own env var on their own machine, not user input.
// eslint-disable-next-line security/detect-non-literal-fs-filename
if (!keyPath || !existsSync(keyPath)) {
  fail('Set AGLA_UPDATE_PRIVATE_KEY to the code signing private key (kept outside the repo).');
}

const env = { ...process.env, EXPO_PUBLIC_API_URL: PROD_API_URL };

function run(command, args) {
  // npx is a .cmd file on Windows, which Node only starts through a shell.
  const result = spawnSync(command, args, { stdio: 'inherit', env, shell: onWindows });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run('npx', [
  'eas',
  'update',
  '--channel',
  channel,
  '--private-key-path',
  onWindows ? `"${keyPath}"` : keyPath,
  '--message',
  onWindows ? `"${message}"` : message,
]);
if (process.env.SENTRY_AUTH_TOKEN) {
  run('npx', ['sentry-expo-upload-sourcemaps', 'dist']);
} else {
  console.warn('SENTRY_AUTH_TOKEN is not set: source maps were not uploaded to Sentry.');
}
