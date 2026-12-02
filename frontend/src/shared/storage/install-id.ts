import { readPreference, writePreference } from '@/shared/storage/preferences';

/**
 * A random id for this install, sent as X-Install-Id when starting a shared trip so the
 * server can rate-limit per phone (docs/security.md 3.5). It is NOT a secret and identifies
 * nobody: it is random, never linked to an account, and can be faked, so the server keeps its
 * per-IP limit as the real backstop. Kept in preferences, not SecureStore.
 */
const KEY = 'install.id';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let cached: string | null = null;

export async function getInstallId(): Promise<string> {
  if (cached) {
    return cached;
  }
  const stored = await readPreference(KEY);
  if (stored && UUID_V4.test(stored)) {
    cached = stored;
    return stored;
  }
  const fresh = newUuidV4();
  cached = fresh;
  await writePreference(KEY, fresh);
  return fresh;
}

/** Test hook: forget the in-memory copy. */
export function resetInstallIdCacheForTests(): void {
  cached = null;
}

interface CryptoLike {
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

/**
 * A version 4 UUID in the exact lowercase shape the server accepts. Uses the platform's
 * secure random source when there is one; otherwise Math.random, which is acceptable only
 * because this id is a rate-limit key, not a secret.
 */
export function newUuidV4(): string {
  const bytes = new Uint8Array(16);
  const cryptoLike = (globalThis as { crypto?: CryptoLike }).crypto;
  if (cryptoLike?.getRandomValues) {
    cryptoLike.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
