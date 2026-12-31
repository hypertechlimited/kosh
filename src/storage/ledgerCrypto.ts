/**
 * Client-side AES-256-GCM encryption at rest for IndexedDB ledger records.
 * Supports both:
 *   1. Multi-user Envelope Encryption (DEK wrapped per staff userId) so Owner,
 *      Accountant, Cashier, and Auditor unlock the SAME random 256-bit workspace DEK
 *      without ever colliding on different PINs.
 *   2. Legacy direct PIN-derived keys for seamless backward compatibility.
 *
 * All derived CryptoKeys and raw DEK bytes live strictly in JS memory and are
 * wiped on lock via `clearWorkspaceAtRestKey`.
 */
import { base64ToBytes, bytesToBase64, deriveAesKey, toArrayBuffer } from '../core/security';

export const SEALED_IDB_FORMAT = 'KOSH_IDB_SEALED_V1';
export const DEK_BUNDLE_FORMAT = 'KOSH_DEK_BUNDLE_V1';
const DEK_BUNDLE_STORAGE_PREFIX = 'kosh_idb_dek_v1_';
const AT_REST_PBKDF2_ITERATIONS = 210_000;
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 2_000_000;
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;

export interface SealedIdbRecord {
  format: typeof SEALED_IDB_FORMAT;
  version: 1;
  cipher: 'AES-256-GCM';
  iv: string;
  salt: string;
  ciphertext: string;
}

export interface WrappedDekSlot {
  iv: string;
  salt: string;
  iterations: number;
  wrappedDek: string;
  updatedAtIso: string;
}

export interface WorkspaceDekBundle {
  format: typeof DEK_BUNDLE_FORMAT;
  version: 1;
  dekSalt: string;
  slots: Record<string, WrappedDekSlot>;
}

export type UnsealResult =
  | { ok: true; sealed: false; value: unknown }
  | { ok: true; sealed: true; value: unknown }
  | { ok: false; reason: 'LOCKED' | 'WRONG_KEY' | 'CORRUPT' };

export type DekUnwrapResult =
  | { ok: true; key: CryptoKey; dekBytes: Uint8Array; dekSalt: string }
  | { ok: false; reason: 'NO_SLOT' | 'WRONG_SECRET' | 'CORRUPT' };

export type UnlockAtRestKeyResult =
  | { ok: true; mode: 'DEK_UNWRAPPED' | 'DEK_PROVISIONED' | 'LEGACY_DIRECT' }
  | { ok: false; mode: 'NO_DEK_SLOT' | 'WRONG_KEY' | 'UNAVAILABLE' };

interface CachedKeyEntry {
  key: CryptoKey;
  saltBase64: string;
  dekBytes?: Uint8Array;
}

const activeWorkspaceKeys = new Map<string, CachedKeyEntry>();

function isValidBase64(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && BASE64_RE.test(v);
}

function clampIterations(iterations: number): number {
  return Math.max(MIN_PBKDF2_ITERATIONS, Math.min(MAX_PBKDF2_ITERATIONS, Math.floor(iterations)));
}

function zeroBytes(bytes: Uint8Array | undefined): void {
  if (!bytes) return;
  try {
    bytes.fill(0);
  } catch {
    // ignore immutable/detached buffers during cleanup
  }
}

function getDekBundleStorageKey(workspaceId: string): string {
  const safeId = (workspaceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${DEK_BUNDLE_STORAGE_PREFIX}${safeId}`;
}

export function generateAtRestSaltBase64(): string {
  return bytesToBase64(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

export function generateDekRawBytes(): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(32));
}

async function importNonExtractableAesKey(rawBytes: Uint8Array): Promise<CryptoKey> {
  if (rawBytes.byteLength !== 32) {
    throw new Error('Workspace DEK must be exactly 32 bytes (256-bit).');
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawBytes),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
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
  return deriveAesKey(secret, base64ToBytes(saltBase64), clampIterations(iterations));
}

export async function wrapDekForCredential(
  dekBytes: Uint8Array,
  secret: string,
  iterations: number = AT_REST_PBKDF2_ITERATIONS,
  saltBase64: string = generateAtRestSaltBase64()
): Promise<WrappedDekSlot> {
  if (dekBytes.byteLength !== 32) {
    throw new Error('Workspace DEK must be exactly 32 bytes.');
  }
  const safeIter = clampIterations(iterations);
  const kek = await deriveAtRestKey(secret, saltBase64, safeIter);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    kek,
    toArrayBuffer(dekBytes)
  );
  return {
    iv: bytesToBase64(iv),
    salt: saltBase64,
    iterations: safeIter,
    wrappedDek: bytesToBase64(new Uint8Array(wrapped)),
    updatedAtIso: new Date().toISOString(),
  };
}

export async function unwrapDekWithCredential(
  bundle: WorkspaceDekBundle,
  userId: string,
  secret: string
): Promise<DekUnwrapResult> {
  const slot = bundle.slots[userId];
  if (!slot) {
    return { ok: false, reason: 'NO_SLOT' };
  }
  if (
    !isValidBase64(slot.iv) ||
    !isValidBase64(slot.salt) ||
    !isValidBase64(slot.wrappedDek) ||
    !Number.isFinite(slot.iterations)
  ) {
    return { ok: false, reason: 'CORRUPT' };
  }
  try {
    const kek = await deriveAtRestKey(secret, slot.salt, slot.iterations);
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(base64ToBytes(slot.iv)) },
      kek,
      toArrayBuffer(base64ToBytes(slot.wrappedDek))
    );
    const dekBytes = new Uint8Array(decrypted);
    if (dekBytes.byteLength !== 32) {
      zeroBytes(dekBytes);
      return { ok: false, reason: 'CORRUPT' };
    }
    const key = await importNonExtractableAesKey(dekBytes);
    return { ok: true, key, dekBytes, dekSalt: bundle.dekSalt };
  } catch {
    return { ok: false, reason: 'WRONG_SECRET' };
  }
}

export function isValidWorkspaceDekBundle(raw: unknown): raw is WorkspaceDekBundle {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (obj.format !== DEK_BUNDLE_FORMAT || obj.version !== 1 || !isValidBase64(obj.dekSalt)) {
    return false;
  }
  if (!obj.slots || typeof obj.slots !== 'object' || Array.isArray(obj.slots)) return false;
  return true;
}

export function loadWorkspaceDekBundle(
  workspaceId: string,
  storage?: Pick<Storage, 'getItem'>
): WorkspaceDekBundle | null {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return null;
    const raw = target.getItem(getDekBundleStorageKey(workspaceId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidWorkspaceDekBundle(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveWorkspaceDekBundle(
  workspaceId: string,
  bundle: WorkspaceDekBundle,
  storage?: Pick<Storage, 'setItem'>
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  target.setItem(getDekBundleStorageKey(workspaceId), JSON.stringify(bundle));
}

export function clearWorkspaceDekBundle(
  workspaceId: string,
  storage?: Pick<Storage, 'removeItem'>
): void {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return;
    target.removeItem(getDekBundleStorageKey(workspaceId));
  } catch {
    // ignore storage removal errors during reset
  }
}

export function setWorkspaceAtRestKey(
  workspaceId: string,
  key: CryptoKey,
  saltBase64: string,
  dekBytes?: Uint8Array
): void {
  const prev = activeWorkspaceKeys.get(workspaceId);
  if (prev?.dekBytes && prev.dekBytes !== dekBytes) {
    zeroBytes(prev.dekBytes);
  }
  const entry: CachedKeyEntry = {
    key,
    saltBase64,
    ...(dekBytes ? { dekBytes } : {}),
  };
  activeWorkspaceKeys.set(workspaceId, entry);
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

export function getWorkspaceAtRestKey(workspaceId: string): { key: CryptoKey; saltBase64: string } | null {
  const entry = activeWorkspaceKeys.get(workspaceId);
  if (!entry) return null;
  return { key: entry.key, saltBase64: entry.saltBase64 };
}

export function clearWorkspaceAtRestKey(workspaceId?: string): void {
  if (workspaceId === undefined) {
    for (const entry of activeWorkspaceKeys.values()) {
      zeroBytes(entry.dekBytes);
    }
    activeWorkspaceKeys.clear();
    return;
  }
  const existing = activeWorkspaceKeys.get(workspaceId);
  zeroBytes(existing?.dekBytes);
  activeWorkspaceKeys.delete(workspaceId);
}

/**
 * Generates a fresh random 256-bit workspace DEK, wraps it for every provided
 * staff user credential, persists the wrapped bundle, and caches the live key.
 */
export async function provisionWorkspaceDekForUsers(params: {
  workspaceId: string;
  users: Array<{ userId: string; secret: string }>;
  iterations?: number;
  storage?: Pick<Storage, 'setItem'>;
}): Promise<WorkspaceDekBundle> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  const iterations = clampIterations(params.iterations ?? AT_REST_PBKDF2_ITERATIONS);
  const dekBytes = generateDekRawBytes();
  const dekSalt = generateAtRestSaltBase64();
  const slots: Record<string, WrappedDekSlot> = {};
  for (const user of params.users) {
    if (!user.userId || user.secret.length < 4) continue;
    slots[user.userId] = await wrapDekForCredential(dekBytes, user.secret, iterations);
  }
  const bundle: WorkspaceDekBundle = {
    format: DEK_BUNDLE_FORMAT,
    version: 1,
    dekSalt,
    slots,
  };
  saveWorkspaceDekBundle(params.workspaceId, bundle, params.storage);
  const key = await importNonExtractableAesKey(dekBytes);
  setWorkspaceAtRestKey(params.workspaceId, key, dekSalt, dekBytes);
  return bundle;
}

/**
 * Adds or updates a staff user's wrapped DEK slot using the currently unlocked
 * workspace DEK held in memory. Returns false if no DEK is unlocked in memory.
 */
export async function wrapActiveDekForUser(params: {
  workspaceId: string;
  userId: string;
  secret: string;
  iterations?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<boolean> {
  const cached = activeWorkspaceKeys.get(params.workspaceId);
  if (!cached?.dekBytes) return false;
  const bundle = loadWorkspaceDekBundle(params.workspaceId, params.storage);
  if (!bundle) return false;
  const slot = await wrapDekForCredential(
    cached.dekBytes,
    params.secret,
    params.iterations ?? AT_REST_PBKDF2_ITERATIONS
  );
  const nextBundle: WorkspaceDekBundle = {
    ...bundle,
    slots: {
      ...bundle.slots,
      [params.userId]: slot,
    },
  };
  saveWorkspaceDekBundle(params.workspaceId, nextBundle, params.storage);
  return true;
}

/**
 * Removes a revoked staff user's wrapped DEK slot from the workspace bundle.
 */
export function removeUserDekSlot(
  workspaceId: string,
  userId: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): boolean {
  const bundle = loadWorkspaceDekBundle(workspaceId, storage);
  if (!bundle || !(userId in bundle.slots)) return false;
  const nextSlots: Record<string, WrappedDekSlot> = {};
  for (const [k, v] of Object.entries(bundle.slots)) {
    if (k !== userId) nextSlots[k] = v;
  }
  saveWorkspaceDekBundle(workspaceId, { ...bundle, slots: nextSlots }, storage);
  return true;
}

/**
 * Unlocks the active workspace at-rest encryption key using envelope DEK
 * wrapping when present, or falls back to legacy direct PIN derivation so
 * older sealed records remain readable.
 */
export async function unlockWorkspaceAtRestKey(params: {
  workspaceId: string;
  userId: string;
  secret: string;
  legacySalt: string;
  legacyIterations?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<UnlockAtRestKeyResult> {
  if (!globalThis.crypto?.subtle) {
    return { ok: false, mode: 'UNAVAILABLE' };
  }
  const bundle = loadWorkspaceDekBundle(params.workspaceId, params.storage);
  if (bundle) {
    const res = await unwrapDekWithCredential(bundle, params.userId, params.secret);
    if (res.ok) {
      setWorkspaceAtRestKey(params.workspaceId, res.key, res.dekSalt, res.dekBytes);
      return { ok: true, mode: 'DEK_UNWRAPPED' };
    }
    if (res.reason === 'NO_SLOT') {
      return { ok: false, mode: 'NO_DEK_SLOT' };
    }
    return { ok: false, mode: 'WRONG_KEY' };
  }
  await deriveAndCacheWorkspaceKey(
    params.workspaceId,
    params.secret,
    params.legacySalt,
    params.legacyIterations ?? AT_REST_PBKDF2_ITERATIONS
  );
  return { ok: true, mode: 'LEGACY_DIRECT' };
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
