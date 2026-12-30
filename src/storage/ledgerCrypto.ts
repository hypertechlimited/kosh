/**
 * Client-side AES-256-GCM encryption at rest for IndexedDB ledger records.
 * Reuses the canonical PBKDF2-SHA256 / AES-256-GCM / base64 helpers from
 * `core/security.ts` and keeps derived CryptoKeys strictly in memory.
 */
import { base64ToBytes, bytesToBase64, deriveAesKey, toArrayBuffer } from '../core/security';

export const SEALED_IDB_FORMAT = 'KOSH_IDB_SEALED_V1';
const AT_REST_PBKDF2_ITERATIONS = 210_000;
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;

export interface SealedIdbRecord {
  format: typeof SEALED_IDB_FORMAT;
  version: 1;
  cipher: 'AES-256-GCM';
  iv: string;
  salt: string;
  ciphertext: string;
}

export type UnsealResult =
  | { ok: true; sealed: false; value: unknown }
  | { ok: true; sealed: true; value: unknown }
  | { ok: false; reason: 'LOCKED' | 'WRONG_KEY' | 'CORRUPT' };

interface CachedKeyEntry {
  key: CryptoKey;
  saltBase64: string;
}

const activeWorkspaceKeys = new Map<string, CachedKeyEntry>();

function isValidBase64(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && BASE64_RE.test(v);
}

export function generateAtRestSaltBase64(): string {
  return bytesToBase64(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * Derives a non-extractable AES-256-GCM CryptoKey from a user passphrase or PIN and salt.
 */
export async function deriveAtRestKey(
  secret: string,
  saltBase64: string,
  iterations: number = AT_REST_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (!secret || secret.length < 4) {
    throw new Error('Passphrase or PIN must be at least 4 characters.');
  }
  if (!isValidBase64(saltBase64)) {
    throw new Error('Invalid base64 salt for key derivation.');
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  const safeIter = Math.max(100_000, Math.min(2_000_000, Math.floor(iterations)));
  return deriveAesKey(secret, base64ToBytes(saltBase64), safeIter);
}

export function setWorkspaceAtRestKey(workspaceId: string, key: CryptoKey, saltBase64: string): void {
  activeWorkspaceKeys.set(workspaceId, { key, saltBase64 });
}

export async function deriveAndCacheWorkspaceKey(
  workspaceId: string,
  secret: string,
  saltBase64: string,
  iterations: number = AT_REST_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const key = await deriveAtRestKey(secret, saltBase64, iterations);
  setWorkspaceAtRestKey(workspaceId, key, saltBase64);
  return key;
}

export function getWorkspaceAtRestKey(workspaceId: string): CachedKeyEntry | null {
  return activeWorkspaceKeys.get(workspaceId) ?? null;
}

export function clearWorkspaceAtRestKey(workspaceId?: string): void {
  if (workspaceId === undefined) activeWorkspaceKeys.clear();
  else activeWorkspaceKeys.delete(workspaceId);
}

export function isSealedIdbRecord(raw: unknown): raw is SealedIdbRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const rec = raw as Record<string, unknown>;
  return (
    rec.format === SEALED_IDB_FORMAT &&
    rec.version === 1 &&
    rec.cipher === 'AES-256-GCM' &&
    isValidBase64(rec.iv) &&
    isValidBase64(rec.salt) &&
    isValidBase64(rec.ciphertext)
  );
}

export async function sealIdbPayload(
  payload: unknown,
  key: CryptoKey,
  saltBase64: string
): Promise<SealedIdbRecord> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    format: SEALED_IDB_FORMAT,
    version: 1,
    cipher: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    salt: saltBase64,
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function unsealIdbPayload(raw: unknown, key: CryptoKey | null): Promise<UnsealResult> {
  if (!isSealedIdbRecord(raw)) {
    return { ok: true, sealed: false, value: raw };
  }
  if (!key) {
    return { ok: false, reason: 'LOCKED' };
  }
  try {
    const iv = toArrayBuffer(base64ToBytes(raw.iv));
    const ct = toArrayBuffer(base64ToBytes(raw.ciphertext));
    const decrypted = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return { ok: true, sealed: true, value: JSON.parse(new TextDecoder().decode(decrypted)) };
  } catch {
    return { ok: false, reason: 'WRONG_KEY' };
  }
}
