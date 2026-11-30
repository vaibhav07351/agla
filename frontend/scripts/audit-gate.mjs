/**
 * Dependency audit gate (docs/security.md section 4).
 * Fails on any high or critical advisory in runtime packages, except entries in
 * security/audit-allowlist.json that are still within their expiry date.
 * Usage: node scripts/audit-gate.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWLIST_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'security',
  'audit-allowlist.json',
);

const BLOCKING = new Set(['high', 'critical']);

function runAudit() {
  try {
    return execFileSync('npm', ['audit', '--omit=dev', '--json'], {
      encoding: 'utf8',
      shell: process.platform === 'win32',
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (error) {
    // npm audit exits non-zero when it finds anything; the JSON is still on stdout.
    if (error && typeof error.stdout === 'string' && error.stdout.length > 0) {
      return error.stdout;
    }
    throw error;
  }
}

function loadAllowlist() {
  // Constant path built above from this file's own location, never from input.
  const raw = JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  const active = new Map();
  for (const entry of raw.advisories) {
    if (entry.expires < today) {
      console.error(`Allowlist entry ${entry.id} expired on ${entry.expires}: review it.`);
      process.exitCode = 1;
      continue;
    }
    active.set(entry.id, entry);
  }
  return active;
}

const report = JSON.parse(runAudit());
const allowed = loadAllowlist();
const blocking = [];
const accepted = [];

for (const [name, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vuln.via) {
    if (typeof via !== 'object' || !BLOCKING.has(via.severity)) {
      continue;
    }
    const id = String(via.url ?? '')
      .split('/')
      .pop();
    (allowed.has(id) ? accepted : blocking).push(`${via.severity} ${name} ${id} ${via.title}`);
  }
}

for (const line of accepted) {
  console.log(`accepted (see allowlist): ${line}`);
}
for (const line of blocking) {
  console.error(`BLOCKING: ${line}`);
}
if (blocking.length > 0) {
  process.exitCode = 1;
}
if (process.exitCode !== 1) {
  console.log('Dependency audit gate passed.');
}
