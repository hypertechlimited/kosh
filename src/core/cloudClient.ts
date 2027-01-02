import { authFetch } from '../lib/cloudAuth';
import { verifyAndPrepareRestore } from './irdEngine';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupEnvelope,
  redactSensitiveLedgerFields,
  type EncryptedBackupEnvelope,
} from './security';
import type { KoshLedgerState } from './types';

export type CloudRole = 'OWNER' | 'ACCOUNTANT' | 'CASHIER' | 'AUDITOR';

export interface CloudWorkspaceSummary {
  workspaceId: string;
  businessName: string;
  panVatNo: string;
  autoBackupEnabled: boolean;
  currentRevision: number;
  lastBackupAtIso: string | null;
  role: CloudRole;
  memberStatus: string;
}

export interface CloudStatusResponse {
  role: CloudRole;
  workspace: {
    id: string;
    businessName: string;
    panVatNo: string;
    autoBackupEnabled: boolean;
    currentRevision: number;
    lastBackupAtIso: string | null;
  };
  snapshotCount: number;
  activeDeviceCount: number;
  latestSnapshot: {
    revision: number;
    sizeBytes: number;
    createdAtIso: string;
  } | null;
}

export interface CloudSnapshotItem {
  revision: number;
  sizeBytes: number;
  checksumSha256: string;
  createdAtIso: string;
  uploadedByEmail: string | null;
}

export interface CloudMemberItem {
  id: number;
  email: string;
  role: CloudRole;
  status: string;
  displayName: string | null;
  createdAtIso: string;
  revokedAtIso: string | null;
}

export interface CloudDeviceItem {
  id: string;
  label: string;
  roleSnapshot: CloudRole;
  userEmail: string | null;
  createdAtIso: string;
  lastUsedAtIso: string | null;
  revokedAtIso: string | null;
}

export interface CloudApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  currentRevision?: number;
  lastBackupAtIso?: string | null;
}

const WS_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function normalizeCloudWorkspaceId(workspaceId: string): string {
  const trimmed = workspaceId.trim();
  return WS_ID_RE.test(trimmed) ? trimmed : 'default';
}

async function readJson<T>(res: Response): Promise<CloudApiResult<T>> {
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    // non-JSON response (e.g. proxy error) handled via status code below
  }
  if (!res.ok) {
    const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const msg =
      obj && typeof obj['error'] === 'string'
        ? obj['error']
        : `Request failed (HTTP ${res.status}).`;
    const currentRevision =
      obj && typeof obj['currentRevision'] === 'number' ? obj['currentRevision'] : undefined;
    const lastBackupAtIso =
      obj && (typeof obj['lastBackupAtIso'] === 'string' || obj['lastBackupAtIso'] === null)
        ? (obj['lastBackupAtIso'] as string | null)
        : undefined;
    return {
      ok: false,
      status: res.status,
      error: msg,
      ...(currentRevision !== undefined ? { currentRevision } : {}),
      ...(lastBackupAtIso !== undefined ? { lastBackupAtIso } : {}),
    };
  }
  return { ok: true, status: res.status, data: payload as T };
}

export async function fetchCloudMe(): Promise<
  CloudApiResult<{ user: { id: number; uid: string; email: string; displayName: string | null }; workspaces: CloudWorkspaceSummary[] }>
> {
  const res = await authFetch('/api/cloud/me');
  return readJson(res);
}

export async function enableCloudWorkspace(input: {
  workspaceId: string;
  businessName: string;
  panVatNo: string;
  autoBackupEnabled: boolean;
}): Promise<CloudApiResult<{ created: boolean; role: CloudRole; workspace: CloudStatusResponse['workspace'] }>> {
  const ws = normalizeCloudWorkspaceId(input.workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/enable`, {
    method: 'POST',
    body: JSON.stringify({
      businessName: input.businessName,
      panVatNo: input.panVatNo,
      autoBackupEnabled: input.autoBackupEnabled,
    }),
  });
  return readJson(res);
}

export async function fetchCloudStatus(workspaceId: string): Promise<CloudApiResult<CloudStatusResponse>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/status`);
  return readJson(res);
}

export async function uploadEncryptedCloudBackup(input: {
  workspaceId: string;
  state: KoshLedgerState;
  passphrase: string;
  expectedRevision: number | null;
}): Promise<
  CloudApiResult<{ revision: number; savedAtIso: string; sizeBytes: number; checksumSha256: string }>
> {
  const ws = normalizeCloudWorkspaceId(input.workspaceId);
  const redacted = redactSensitiveLedgerFields(input.state);
  const envelope = await encryptBackupPayload(redacted, input.passphrase);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/backup`, {
    method: 'PUT',
    body: JSON.stringify({
      envelope,
      expectedRevision: input.expectedRevision,
    }),
  });
  return readJson(res);
}

export async function fetchCloudSnapshots(
  workspaceId: string
): Promise<CloudApiResult<{ snapshots: CloudSnapshotItem[] }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/snapshots`);
  return readJson(res);
}

export async function downloadAndVerifyCloudBackup(input: {
  workspaceId: string;
  passphrase: string;
  revision?: number;
}): Promise<
  | { ok: true; revision: number; restore: ReturnType<typeof verifyAndPrepareRestore> }
  | { ok: false; error: string }
> {
  const ws = normalizeCloudWorkspaceId(input.workspaceId);
  const url =
    input.revision !== undefined
      ? `/api/cloud/workspaces/${encodeURIComponent(ws)}/snapshots/${input.revision}`
      : `/api/cloud/workspaces/${encodeURIComponent(ws)}/backup`;
  const res = await authFetch(url);
  const parsed = await readJson<{ revision: number; envelope: unknown }>(res);
  if (!parsed.ok || !parsed.data) {
    return { ok: false, error: parsed.error ?? 'Failed to fetch encrypted cloud backup.' };
  }
  const envRaw = JSON.stringify(parsed.data.envelope);
  if (!isEncryptedBackupEnvelope(envRaw)) {
    return { ok: false, error: 'Downloaded snapshot is not a valid encrypted backup envelope.' };
  }
  let decryptedText: string;
  try {
    decryptedText = await decryptBackupPayload(
      parsed.data.envelope as EncryptedBackupEnvelope,
      input.passphrase
    );
  } catch {
    return { ok: false, error: 'Incorrect backup passphrase or corrupted snapshot.' };
  }
  const restore = verifyAndPrepareRestore(decryptedText);
  if (!restore.valid || !restore.state) {
    return {
      ok: false,
      error: restore.error || 'Snapshot integrity verification failed.',
    };
  }
  return { ok: true, revision: parsed.data.revision, restore };
}

export async function fetchCloudMembers(
  workspaceId: string
): Promise<CloudApiResult<{ members: CloudMemberItem[] }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/members`);
  return readJson(res);
}

export async function inviteCloudMember(input: {
  workspaceId: string;
  email: string;
  role: CloudRole;
}): Promise<CloudApiResult<{ member: CloudMemberItem; inviteToken?: string }>> {
  const ws = normalizeCloudWorkspaceId(input.workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/members`, {
    method: 'POST',
    body: JSON.stringify({ email: input.email.trim().toLowerCase(), role: input.role }),
  });
  return readJson(res);
}

export async function acceptCloudInvite(
  inviteToken: string
): Promise<CloudApiResult<{ accepted: boolean; workspaceId: string; role: CloudRole }>> {
  const res = await authFetch('/api/cloud/invites/accept', {
    method: 'POST',
    body: JSON.stringify({ inviteToken: inviteToken.trim() }),
  });
  return readJson(res);
}

export async function revokeCloudMember(workspaceId: string, memberId: number): Promise<CloudApiResult<{ revoked: boolean }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/members/${memberId}`, {
    method: 'DELETE',
  });
  return readJson(res);
}

export async function fetchCloudDevices(
  workspaceId: string
): Promise<CloudApiResult<{ devices: CloudDeviceItem[] }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/devices`);
  return readJson(res);
}

export async function pairCloudDevice(
  workspaceId: string,
  label: string
): Promise<CloudApiResult<{ device: { id: string; label: string; roleSnapshot: CloudRole }; deviceToken: string }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/devices`, {
    method: 'POST',
    body: JSON.stringify({ label }),
  });
  return readJson(res);
}

export async function revokeCloudDevice(
  workspaceId: string,
  deviceId: string
): Promise<CloudApiResult<{ revoked: boolean }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
  });
  return readJson(res);
}

export async function deleteCloudBackupWorkspace(
  workspaceId: string
): Promise<CloudApiResult<{ deleted: boolean }>> {
  const ws = normalizeCloudWorkspaceId(workspaceId);
  const res = await authFetch(`/api/cloud/workspaces/${encodeURIComponent(ws)}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirm: 'DELETE' }),
  });
  return readJson(res);
}
