/**
 * Server-side multi-device token registry & encrypted append-only delta op-log.
 * Uses pure Node 22 erasable TypeScript + atomic fs/promises writes (zero extra deps).
 *
 * Security invariants:
 *   - Device Bearer tokens are generated with 32 random bytes (CSPRNG) and stored
 *     STRICTLY as SHA-256 hex digests — raw tokens are returned exactly once at pairing.
 *   - Op-log entries accept only opaque AES-256-GCM ciphertext envelopes (server never
 *     inspects accounting plaintext).
 */
import crypto from 'crypto';
import fsp from 'fs/promises';
import path from 'path';

const WORKSPACE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const DEVICE_ID_RE = /^dev_[a-zA-Z0-9_-]{4,40}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;
const MAX_DEVICES_PER_WORKSPACE = 25;
const MAX_OP_PAYLOAD_CHARS = 512 * 1024;
const MAX_OPS_RETURN = 500;

export interface PairedDeviceRecord {
  deviceId: string;
  label: string;
  tokenHash: string;
  createdAtIso: string;
  lastSeenAtIso?: string;
  revokedAtIso?: string;
}

export interface EncryptedOpRecord {
  serverSeq: number;
  clientOpId: string;
  deviceId: string;
  receivedAtIso: string;
  iv: string;
  ciphertext: string;
  salt: string;
}

function hashTokenSha256(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function safeResolve(baseDir: string, ...segments: string[]): string | null {
  const root = path.resolve(baseDir);
  const target = path.resolve(root, ...segments);
  if (!target.startsWith(root + path.sep)) return null;
  return target;
}

async function atomicWriteJson(filePath: string, value: unknown): Promise<void> {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fsp.writeFile(tmp, JSON.stringify(value), 'utf8');
    await fsp.rename(tmp, filePath);
  } catch (err) {
    try {
      await fsp.unlink(tmp);
    } catch {
      // ignore temp cleanup failure
    }
    throw err;
  }
}

export function isValidSyncWorkspaceId(workspaceId: string): boolean {
  return WORKSPACE_ID_RE.test(workspaceId);
}

export async function loadPairedDevices(
  dataDir: string,
  workspaceId: string
): Promise<PairedDeviceRecord[]> {
  if (!isValidSyncWorkspaceId(workspaceId)) return [];
  const file = safeResolve(dataDir, 'devices', `${workspaceId}.json`);
  if (!file) return [];
  try {
    const raw = await fsp.readFile(file, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PairedDeviceRecord[]) : [];
  } catch {
    return [];
  }
}

export async function createPairedDevice(
  dataDir: string,
  workspaceId: string,
  label: string
): Promise<{ device: PairedDeviceRecord; rawToken: string; pairingPayload: string }> {
  if (!isValidSyncWorkspaceId(workspaceId)) {
    throw new Error('Invalid workspace identifier.');
  }
  const existing = await loadPairedDevices(dataDir, workspaceId);
  const activeCount = existing.filter((d) => !d.revokedAtIso).length;
  if (activeCount >= MAX_DEVICES_PER_WORKSPACE) {
    throw new Error(`Maximum paired devices (${MAX_DEVICES_PER_WORKSPACE}) reached.`);
  }
  const deviceId = `dev_${crypto.randomBytes(8).toString('hex')}`;
  const rawToken = `ksh_${crypto.randomBytes(32).toString('base64url')}`;
  const device: PairedDeviceRecord = {
    deviceId,
    label: label.trim().slice(0, 64) || 'Counter Device',
    tokenHash: hashTokenSha256(rawToken),
    createdAtIso: new Date().toISOString(),
  };
  const file = safeResolve(dataDir, 'devices', `${workspaceId}.json`);
  if (!file) throw new Error('Invalid device registry path.');
  await atomicWriteJson(file, [...existing, device]);
  const pairingPayload = JSON.stringify({
    v: 1,
    ws: workspaceId,
    dev: deviceId,
    tok: rawToken,
  });
  return { device, rawToken, pairingPayload };
}

export async function revokePairedDevice(
  dataDir: string,
  workspaceId: string,
  deviceId: string
): Promise<boolean> {
  if (!isValidSyncWorkspaceId(workspaceId) || !DEVICE_ID_RE.test(deviceId)) return false;
  const existing = await loadPairedDevices(dataDir, workspaceId);
  let found = false;
  const next = existing.map((d) => {
    if (d.deviceId === deviceId && !d.revokedAtIso) {
      found = true;
      return { ...d, revokedAtIso: new Date().toISOString() };
    }
    return d;
  });
  if (!found) return false;
  const file = safeResolve(dataDir, 'devices', `${workspaceId}.json`);
  if (!file) return false;
  await atomicWriteJson(file, next);
  return true;
}

export async function verifyPairedDeviceBearer(
  dataDir: string,
  workspaceId: string,
  authHeader: string | undefined
): Promise<PairedDeviceRecord | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided.startsWith('ksh_')) return null;
  const providedDigest = Buffer.from(hashTokenSha256(provided), 'hex');
  const devices = await loadPairedDevices(dataDir, workspaceId);
  for (const device of devices) {
    if (device.revokedAtIso) continue;
    const expectedDigest = Buffer.from(device.tokenHash, 'hex');
    if (
      providedDigest.length === expectedDigest.length &&
      crypto.timingSafeEqual(providedDigest, expectedDigest)
    ) {
      return device;
    }
  }
  return null;
}

export async function readEncryptedOps(
  dataDir: string,
  workspaceId: string,
  sinceSeq = 0,
  limit = MAX_OPS_RETURN
): Promise<EncryptedOpRecord[]> {
  if (!isValidSyncWorkspaceId(workspaceId)) return [];
  const file = safeResolve(dataDir, 'oplog', `${workspaceId}.jsonl`);
  if (!file) return [];
  try {
    const raw = await fsp.readFile(file, 'utf8');
    const out: EncryptedOpRecord[] = [];
    const safeLimit = Math.min(MAX_OPS_RETURN, Math.max(1, Math.floor(limit)));
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line) as EncryptedOpRecord;
      if (parsed.serverSeq > sinceSeq) {
        out.push(parsed);
        if (out.length >= safeLimit) break;
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function appendEncryptedOp(
  dataDir: string,
  workspaceId: string,
  input: {
    clientOpId: string;
    deviceId: string;
    iv: string;
    salt: string;
    ciphertext: string;
  }
): Promise<{ op: EncryptedOpRecord; duplicate: boolean }> {
  if (!isValidSyncWorkspaceId(workspaceId)) {
    throw new Error('Invalid workspace identifier.');
  }
  if (!input.clientOpId || input.clientOpId.length > 80) {
    throw new Error('clientOpId must be 1–80 characters.');
  }
  if (
    !BASE64_RE.test(input.iv) ||
    !BASE64_RE.test(input.salt) ||
    !BASE64_RE.test(input.ciphertext) ||
    input.ciphertext.length > MAX_OP_PAYLOAD_CHARS
  ) {
    throw new Error('Encrypted op payload must contain valid base64 iv, salt, and bounded ciphertext.');
  }

  const file = safeResolve(dataDir, 'oplog', `${workspaceId}.jsonl`);
  if (!file) throw new Error('Invalid op-log path.');
  await fsp.mkdir(path.dirname(file), { recursive: true });

  const existing = await readEncryptedOps(dataDir, workspaceId, 0, MAX_OPS_RETURN * 20);
  const dup = existing.find((o) => o.clientOpId === input.clientOpId);
  if (dup) {
    return { op: dup, duplicate: true };
  }

  const lastSeq = existing.length > 0 ? (existing[existing.length - 1]?.serverSeq ?? 0) : 0;
  const op: EncryptedOpRecord = {
    serverSeq: lastSeq + 1,
    clientOpId: input.clientOpId,
    deviceId: input.deviceId.slice(0, 48),
    receivedAtIso: new Date().toISOString(),
    iv: input.iv,
    salt: input.salt,
    ciphertext: input.ciphertext,
  };
  await fsp.appendFile(file, `${JSON.stringify(op)}\n`, 'utf8');
  return { op, duplicate: false };
}
