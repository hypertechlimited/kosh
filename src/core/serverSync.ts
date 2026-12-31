import { fromPaisa, toPaisa } from './money';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
  IMPORT_LIMITS,
  isEncryptedBackupEnvelope,
  redactSensitiveLedgerFields,
  safeJsonParse,
} from './security';
import { verifyAndPrepareRestore } from './irdEngine';
import type { KoshLedgerState } from './types';

export const DEFAULT_SYNC_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_SYNC_TIMEOUT_MS
): Promise<Response> {
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return fetchImpl(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: init.signal ?? controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Sync request timed out after ${Math.round(timeoutMs / 1000)}s. Check network connectivity.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export type RestoreValidationResult = ReturnType<typeof verifyAndPrepareRestore>;

export interface ServerSyncConfig {
  endpointUrl: string;
  allowLocalLanHttp: boolean;
  lastSyncedAtIso?: string;
  lastServerRevision?: number;
}

export type SyncPushResult =
  | {
      status: 'SYNCED';
      serverRevision: number;
      savedAtIso: string;
    }
  | {
      status: 'CONFLICT';
      serverRevision: number;
      updatedAtIso?: string;
      remoteEnvelope?: EncryptedBackupEnvelope;
      message: string;
    }
  | {
      status: 'ERROR';
      message: string;
    };

export type SyncPullResult =
  | {
      status: 'OK';
      serverRevision: number;
      updatedAtIso?: string;
      envelope: EncryptedBackupEnvelope;
      restore: RestoreValidationResult;
    }
  | {
      status: 'NOT_FOUND';
      message: string;
    }
  | {
      status: 'ERROR';
      message: string;
    };

const SYNC_CONFIG_PREFIX = 'kosh_server_sync_cfg_v1_';
const WORKSPACE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function sanitizeWorkspaceIdForSync(workspaceId: string): string {
  const trimmed = workspaceId.trim();
  return WORKSPACE_ID_RE.test(trimmed) ? trimmed : 'default';
}

export function loadServerSyncConfig(workspaceId: string): ServerSyncConfig {
  const safeId = sanitizeWorkspaceIdForSync(workspaceId);
  try {
    if (typeof window === 'undefined') {
      return { endpointUrl: '', allowLocalLanHttp: false };
    }
    const raw = window.localStorage.getItem(`${SYNC_CONFIG_PREFIX}${safeId}`);
    if (!raw) return { endpointUrl: '', allowLocalLanHttp: false };
    const parsed = safeJsonParse<Partial<ServerSyncConfig>>(raw, 16_384);
    return {
      endpointUrl: typeof parsed.endpointUrl === 'string' ? parsed.endpointUrl : '',
      allowLocalLanHttp: Boolean(parsed.allowLocalLanHttp),
      ...(typeof parsed.lastSyncedAtIso === 'string' ? { lastSyncedAtIso: parsed.lastSyncedAtIso } : {}),
      ...(typeof parsed.lastServerRevision === 'number' && Number.isFinite(parsed.lastServerRevision)
        ? { lastServerRevision: parsed.lastServerRevision }
        : {}),
    };
  } catch {
    return { endpointUrl: '', allowLocalLanHttp: false };
  }
}

export function saveServerSyncConfig(workspaceId: string, config: ServerSyncConfig): void {
  const safeId = sanitizeWorkspaceIdForSync(workspaceId);
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        `${SYNC_CONFIG_PREFIX}${safeId}`,
        JSON.stringify({
          endpointUrl: config.endpointUrl.trim(),
          allowLocalLanHttp: Boolean(config.allowLocalLanHttp),
          ...(config.lastSyncedAtIso ? { lastSyncedAtIso: config.lastSyncedAtIso } : {}),
          ...(typeof config.lastServerRevision === 'number'
            ? { lastServerRevision: config.lastServerRevision }
            : {}),
        })
      );
    }
  } catch {
    // ignore storage quota errors
  }
}

function isLocalLanHost(host: string): boolean {
  return (
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.local')
  );
}

/**
 * Validates a user-configured sync server URL.
 * Supports same-origin relative API paths (e.g. `/api/sync`), HTTPS remote hosts,
 * localhost loopback, and optionally self-hosted LAN HTTP hosts when explicitly opted in.
 * Always rejects embedded credentials and cloud metadata addresses.
 */
export function validateSyncServerUrl(
  rawUrl: string,
  options?: { allowLocalLanHttp?: boolean; origin?: string }
): { ok: true; baseUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'Sync server endpoint URL is required.' };
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || /\s/.test(trimmed)) {
      return { ok: false, error: 'Relative sync path is invalid.' };
    }
    const baseOrigin =
      options?.origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    return { ok: true, baseUrl: `${baseOrigin}${trimmed}` };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Sync server URL is not valid.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Sync server URL must not contain embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const mappedIpv4Match = /^::ffff:([0-9a-f:.]+)$/.exec(host);
  const mappedHost = mappedIpv4Match?.[1] ?? '';
  const isMappedMetadataOrLoopback = Boolean(
    mappedHost &&
      (/^(?:0\.0\.0\.0|127\.|169\.254\.)/.test(mappedHost) ||
        /^(?:0:0|7f[0-9a-f]{2}:|a9fe:)/.test(mappedHost))
  );
  const isMetadataOrUnspecified =
    host === '0.0.0.0' ||
    host === '::' ||
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host.startsWith('fe80:') ||
    isMappedMetadataOrLoopback;

  if (isMetadataOrUnspecified) {
    return { ok: false, error: 'Link-local metadata and unspecified addresses are not allowed.' };
  }

  if (parsed.protocol === 'https:') {
    return { ok: true, baseUrl: parsed.toString().replace(/\/+$/, '') };
  }

  if (parsed.protocol === 'http:') {
    if (isLoopback) {
      return { ok: true, baseUrl: parsed.toString().replace(/\/+$/, '') };
    }
    if (options?.allowLocalLanHttp && isLocalLanHost(host)) {
      return { ok: true, baseUrl: parsed.toString().replace(/\/+$/, '') };
    }
    return {
      ok: false,
      error:
        'Remote sync servers require HTTPS. Enable local LAN HTTP only for an on-premise shop server or NAS.',
    };
  }

  return { ok: false, error: 'Sync server URL must use https://, http://localhost, or /api/sync.' };
}

export function buildWorkspaceSyncUrl(baseUrl: string, workspaceId: string, force = false): string {
  const safeId = sanitizeWorkspaceIdForSync(workspaceId);
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const target = cleanBase.endsWith(`/${safeId}`) ? cleanBase : `${cleanBase}/${encodeURIComponent(safeId)}`;
  return force ? `${target}?force=true` : target;
}

export async function pushEncryptedLedgerToServer(params: {
  state: KoshLedgerState;
  workspaceId: string;
  endpointUrl: string;
  allowLocalLanHttp?: boolean;
  passphrase: string;
  bearerToken?: string;
  baseRevision?: number;
  forceOverwrite?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<SyncPushResult> {
  const urlCheck = validateSyncServerUrl(params.endpointUrl, {
    ...(params.allowLocalLanHttp !== undefined ? { allowLocalLanHttp: params.allowLocalLanHttp } : {}),
  });
  if (!urlCheck.ok) {
    return { status: 'ERROR', message: urlCheck.error };
  }

  const cleanPass = params.passphrase.trim();
  if (cleanPass.length < 8) {
    return { status: 'ERROR', message: 'Sync encryption passphrase must be at least 8 characters.' };
  }

  try {
    const redacted = redactSensitiveLedgerFields(params.state);
    const envelope = await encryptBackupPayload(redacted, cleanPass);
    const requestUrl = buildWorkspaceSyncUrl(
      urlCheck.baseUrl,
      params.workspaceId,
      Boolean(params.forceOverwrite)
    );

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = params.bearerToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (!params.forceOverwrite && typeof params.baseRevision === 'number') {
      headers['If-Match'] = `"${params.baseRevision}"`;
    }

    const doFetch = params.fetchImpl ?? fetch;
    const response = await fetchWithTimeout(doFetch, requestUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        baseRevision: params.forceOverwrite ? undefined : params.baseRevision ?? 0,
        envelope,
      }),
    });

    const rawText = await response.text();
    let body: Record<string, unknown> = {};
    if (rawText) {
      try {
        body = safeJsonParse<Record<string, unknown>>(rawText, IMPORT_LIMITS.MAX_BACKUP_BYTES);
      } catch {
        body = {};
      }
    }

    if (response.status === 409 || response.status === 412) {
      const serverRevision =
        typeof body.serverRevision === 'number' ? body.serverRevision : (params.baseRevision ?? 0) + 1;
      const remoteEnv =
        body.envelope && isEncryptedBackupEnvelope(JSON.stringify(body.envelope))
          ? (body.envelope as EncryptedBackupEnvelope)
          : undefined;
      return {
        status: 'CONFLICT',
        serverRevision,
        ...(typeof body.updatedAtIso === 'string' ? { updatedAtIso: body.updatedAtIso } : {}),
        ...(remoteEnv ? { remoteEnvelope: remoteEnv } : {}),
        message:
          typeof body.error === 'string'
            ? body.error
            : `Server has revision ${serverRevision}. Pull or review conflict before overwriting.`,
      };
    }

    if (!response.ok) {
      const errMsg =
        typeof body.error === 'string' ? body.error : `Server returned HTTP ${response.status}.`;
      return { status: 'ERROR', message: errMsg };
    }

    const serverRevision =
      typeof body.serverRevision === 'number'
        ? body.serverRevision
        : (params.baseRevision ?? 0) + 1;
    const savedAtIso =
      typeof body.updatedAtIso === 'string' ? body.updatedAtIso : new Date().toISOString();

    return {
      status: 'SYNCED',
      serverRevision,
      savedAtIso,
    };
  } catch (err) {
    return {
      status: 'ERROR',
      message: err instanceof Error ? err.message : 'Unable to reach sync server.',
    };
  }
}

export async function pullEncryptedLedgerFromServer(params: {
  workspaceId: string;
  endpointUrl: string;
  allowLocalLanHttp?: boolean;
  passphrase: string;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncPullResult> {
  const urlCheck = validateSyncServerUrl(params.endpointUrl, {
    ...(params.allowLocalLanHttp !== undefined ? { allowLocalLanHttp: params.allowLocalLanHttp } : {}),
  });
  if (!urlCheck.ok) {
    return { status: 'ERROR', message: urlCheck.error };
  }

  const cleanPass = params.passphrase.trim();
  if (cleanPass.length < 8) {
    return { status: 'ERROR', message: 'Sync encryption passphrase must be at least 8 characters.' };
  }

  try {
    const requestUrl = buildWorkspaceSyncUrl(urlCheck.baseUrl, params.workspaceId, false);
    const headers: Record<string, string> = {};
    const token = params.bearerToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const doFetch = params.fetchImpl ?? fetch;
    const response = await fetchWithTimeout(doFetch, requestUrl, {
      method: 'GET',
      headers,
    });

    if (response.status === 404) {
      return {
        status: 'NOT_FOUND',
        message: 'No encrypted snapshot stored on the server for this workspace yet.',
      };
    }

    const rawText = await response.text();
    const body = rawText
      ? safeJsonParse<Record<string, unknown>>(rawText, IMPORT_LIMITS.MAX_BACKUP_BYTES)
      : {};

    if (!response.ok) {
      return {
        status: 'ERROR',
        message:
          typeof body.error === 'string' ? body.error : `Server returned HTTP ${response.status}.`,
      };
    }

    const candidateEnvelope = body.envelope ?? body;
    if (!isEncryptedBackupEnvelope(JSON.stringify(candidateEnvelope))) {
      return {
        status: 'ERROR',
        message: 'Server response did not contain a valid KOSH_ENCRYPTED_BACKUP envelope.',
      };
    }

    const envelope = candidateEnvelope as EncryptedBackupEnvelope;
    const decryptedJson = await decryptBackupPayload(envelope, cleanPass);
    const restore = verifyAndPrepareRestore(decryptedJson);
    const serverRevision = typeof body.serverRevision === 'number' ? body.serverRevision : 1;

    return {
      status: 'OK',
      serverRevision,
      updatedAtIso:
        typeof body.updatedAtIso === 'string' ? body.updatedAtIso : envelope.meta.exportedAtIso,
      envelope,
      restore,
    };
  } catch (err) {
    return {
      status: 'ERROR',
      message: err instanceof Error ? err.message : 'Unable to pull or decrypt remote snapshot.',
    };
  }
}

export interface SyncHealthCheckResult {
  ok: boolean;
  latencyMs: number;
  serverRevision?: number;
  hasSnapshot: boolean;
  message: string;
}

export async function checkSyncServerHealth(params: {
  workspaceId: string;
  endpointUrl: string;
  allowLocalLanHttp?: boolean;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncHealthCheckResult> {
  const urlCheck = validateSyncServerUrl(params.endpointUrl, {
    ...(params.allowLocalLanHttp !== undefined ? { allowLocalLanHttp: params.allowLocalLanHttp } : {}),
  });
  if (!urlCheck.ok) {
    return { ok: false, latencyMs: 0, hasSnapshot: false, message: urlCheck.error };
  }

  const doFetch = params.fetchImpl ?? fetch;
  const startedAt = Date.now();
  try {
    const requestUrl = buildWorkspaceSyncUrl(urlCheck.baseUrl, params.workspaceId, false);
    const headers: Record<string, string> = {};
    const token = params.bearerToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetchWithTimeout(doFetch, requestUrl, { method: 'GET', headers });
    const latencyMs = Math.max(0, Date.now() - startedAt);

    if (response.status === 404) {
      return {
        ok: true,
        latencyMs,
        serverRevision: 0,
        hasSnapshot: false,
        message: 'Connected & authenticated. Workspace has no snapshot yet (ready for rev 1).',
      };
    }

    const rawText = await response.text();
    let body: Record<string, unknown> = {};
    if (rawText) {
      try {
        body = safeJsonParse<Record<string, unknown>>(rawText, IMPORT_LIMITS.MAX_BACKUP_BYTES);
      } catch {
        body = {};
      }
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        latencyMs,
        hasSnapshot: false,
        message:
          typeof body.error === 'string'
            ? body.error
            : 'Server reachable, but Bearer token was rejected.',
      };
    }

    if (response.status === 503) {
      return {
        ok: false,
        latencyMs,
        hasSnapshot: false,
        message:
          typeof body.error === 'string'
            ? body.error
            : 'Sync endpoint is disabled on the server (set KOSH_SYNC_TOKEN).',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        latencyMs,
        hasSnapshot: false,
        message:
          typeof body.error === 'string' ? body.error : `Server returned HTTP ${response.status}.`,
      };
    }

    const serverRevision = typeof body.serverRevision === 'number' ? body.serverRevision : 1;
    return {
      ok: true,
      latencyMs,
      serverRevision,
      hasSnapshot: true,
      message: `Connected & authenticated (${latencyMs}ms). Latest server snapshot: revision ${serverRevision}.`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.max(0, Date.now() - startedAt),
      hasSnapshot: false,
      message: err instanceof Error ? err.message : 'Unable to reach sync server.',
    };
  }
}

export interface SyncSnapshotSummary {
  serverRevision: number;
  updatedAtIso: string;
  byteSize: number;
  isCurrent: boolean;
  meta?: {
    companyName?: string;
    panVatNo?: string;
    fiscalYear?: string;
    exportedAtIso?: string;
  };
}

export type SyncHistoryResult =
  | { ok: true; currentRevision: number; snapshots: SyncSnapshotSummary[] }
  | { ok: false; message: string };

export async function listSyncSnapshotHistory(params: {
  workspaceId: string;
  endpointUrl: string;
  allowLocalLanHttp?: boolean;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncHistoryResult> {
  const urlCheck = validateSyncServerUrl(params.endpointUrl, {
    ...(params.allowLocalLanHttp !== undefined ? { allowLocalLanHttp: params.allowLocalLanHttp } : {}),
  });
  if (!urlCheck.ok) {
    return { ok: false, message: urlCheck.error };
  }

  try {
    const requestUrl = `${buildWorkspaceSyncUrl(urlCheck.baseUrl, params.workspaceId, false)}/history`;
    const headers: Record<string, string> = {};
    const token = params.bearerToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const doFetch = params.fetchImpl ?? fetch;
    const response = await fetchWithTimeout(doFetch, requestUrl, { method: 'GET', headers });
    const rawText = await response.text();
    const body = rawText
      ? safeJsonParse<Record<string, unknown>>(rawText, 1_048_576)
      : {};

    if (!response.ok) {
      return {
        ok: false,
        message:
          typeof body.error === 'string'
            ? body.error
            : `History endpoint returned HTTP ${response.status}.`,
      };
    }

    const snapshots = Array.isArray(body.snapshots)
      ? (body.snapshots as SyncSnapshotSummary[]).filter(
          (s) => s && typeof s.serverRevision === 'number' && typeof s.updatedAtIso === 'string'
        )
      : [];
    const currentRevision = typeof body.currentRevision === 'number' ? body.currentRevision : 0;
    return { ok: true, currentRevision, snapshots };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to load snapshot history.',
    };
  }
}

export async function pullSyncHistorySnapshot(params: {
  workspaceId: string;
  endpointUrl: string;
  revision: number;
  allowLocalLanHttp?: boolean;
  passphrase: string;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncPullResult> {
  if (!Number.isInteger(params.revision) || params.revision <= 0) {
    return { status: 'ERROR', message: 'Revision number must be a positive integer.' };
  }
  const urlCheck = validateSyncServerUrl(params.endpointUrl, {
    ...(params.allowLocalLanHttp !== undefined ? { allowLocalLanHttp: params.allowLocalLanHttp } : {}),
  });
  if (!urlCheck.ok) {
    return { status: 'ERROR', message: urlCheck.error };
  }
  const cleanPass = params.passphrase.trim();
  if (cleanPass.length < 8) {
    return { status: 'ERROR', message: 'Sync encryption passphrase must be at least 8 characters.' };
  }

  try {
    const requestUrl = `${buildWorkspaceSyncUrl(urlCheck.baseUrl, params.workspaceId, false)}/history/${params.revision}`;
    const headers: Record<string, string> = {};
    const token = params.bearerToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const doFetch = params.fetchImpl ?? fetch;
    const response = await fetchWithTimeout(doFetch, requestUrl, { method: 'GET', headers });
    if (response.status === 404) {
      return { status: 'NOT_FOUND', message: `Snapshot revision ${params.revision} not found.` };
    }

    const rawText = await response.text();
    const body = rawText
      ? safeJsonParse<Record<string, unknown>>(rawText, IMPORT_LIMITS.MAX_BACKUP_BYTES)
      : {};

    if (!response.ok) {
      return {
        status: 'ERROR',
        message:
          typeof body.error === 'string' ? body.error : `Server returned HTTP ${response.status}.`,
      };
    }

    const candidateEnvelope = body.envelope ?? body;
    if (!isEncryptedBackupEnvelope(JSON.stringify(candidateEnvelope))) {
      return {
        status: 'ERROR',
        message: 'Server response did not contain a valid KOSH_ENCRYPTED_BACKUP envelope.',
      };
    }

    const envelope = candidateEnvelope as EncryptedBackupEnvelope;
    const decryptedJson = await decryptBackupPayload(envelope, cleanPass);
    const restore = verifyAndPrepareRestore(decryptedJson);
    const serverRevision = typeof body.serverRevision === 'number' ? body.serverRevision : params.revision;

    return {
      status: 'OK',
      serverRevision,
      updatedAtIso:
        typeof body.updatedAtIso === 'string' ? body.updatedAtIso : envelope.meta.exportedAtIso,
      envelope,
      restore,
    };
  } catch (err) {
    return {
      status: 'ERROR',
      message: err instanceof Error ? err.message : 'Unable to pull or decrypt archived snapshot.',
    };
  }
}

export interface SyncComparisonRow {
  key: string;
  labelEn: string;
  labelNe: string;
  localValue: number;
  remoteValue: number;
  delta: number;
  isCurrency?: boolean;
}

export interface SyncLedgerComparison {
  localCompany: string;
  remoteCompany: string;
  localFy: string;
  remoteFy: string;
  localLatestBs: string;
  remoteLatestBs: string;
  rows: SyncComparisonRow[];
  hasDifferences: boolean;
}

export function compareLedgerSnapshots(
  local: KoshLedgerState,
  remote: KoshLedgerState
): SyncLedgerComparison {
  const sumPaisa = (values: number[]): number =>
    values.reduce((acc, v) => acc + (Number.isFinite(v) ? toPaisa(v, 'sync comparison') : 0), 0);

  const localInvPaisa = sumPaisa(local.invoices.map((i) => i.totalAmount ?? 0));
  const remoteInvPaisa = sumPaisa(remote.invoices.map((i) => i.totalAmount ?? 0));
  const localPurchPaisa = sumPaisa((local.purchases ?? []).map((p) => p.grossAmount ?? 0));
  const remotePurchPaisa = sumPaisa((remote.purchases ?? []).map((p) => p.grossAmount ?? 0));

  const localInvTotal = fromPaisa(localInvPaisa);
  const remoteInvTotal = fromPaisa(remoteInvPaisa);
  const localPurchTotal = fromPaisa(localPurchPaisa);
  const remotePurchTotal = fromPaisa(remotePurchPaisa);

  const rows: SyncComparisonRow[] = [
    {
      key: 'invoices',
      labelEn: 'Tax Invoices',
      labelNe: 'कर बीजक',
      localValue: local.invoices.length,
      remoteValue: remote.invoices.length,
      delta: remote.invoices.length - local.invoices.length,
    },
    {
      key: 'invoiceTotal',
      labelEn: 'Invoice Total (NPR)',
      labelNe: 'बीजक कुल रकम (रु)',
      localValue: localInvTotal,
      remoteValue: remoteInvTotal,
      delta: fromPaisa(remoteInvPaisa - localInvPaisa),
      isCurrency: true,
    },
    {
      key: 'creditNotes',
      labelEn: 'Credit Notes',
      labelNe: 'क्रेडिट नोट',
      localValue: (local.creditNotes ?? []).length,
      remoteValue: (remote.creditNotes ?? []).length,
      delta: (remote.creditNotes ?? []).length - (local.creditNotes ?? []).length,
    },
    {
      key: 'purchases',
      labelEn: 'Purchase Bills',
      labelNe: 'खरिद बिल',
      localValue: (local.purchases ?? []).length,
      remoteValue: (remote.purchases ?? []).length,
      delta: (remote.purchases ?? []).length - (local.purchases ?? []).length,
    },
    {
      key: 'purchaseTotal',
      labelEn: 'Purchase Total (NPR)',
      labelNe: 'खरिद कुल रकम (रु)',
      localValue: localPurchTotal,
      remoteValue: remotePurchTotal,
      delta: fromPaisa(remotePurchPaisa - localPurchPaisa),
      isCurrency: true,
    },
    {
      key: 'vouchers',
      labelEn: 'Journal Vouchers',
      labelNe: 'जर्नल भौचर',
      localValue: local.journalEntries.length,
      remoteValue: remote.journalEntries.length,
      delta: remote.journalEntries.length - local.journalEntries.length,
    },
    {
      key: 'parties',
      labelEn: 'Parties (Customers/Vendors)',
      labelNe: 'असामी / ग्राहक',
      localValue: (local.parties ?? []).length,
      remoteValue: (remote.parties ?? []).length,
      delta: (remote.parties ?? []).length - (local.parties ?? []).length,
    },
    {
      key: 'auditLogs',
      labelEn: 'Audit Chain Entries',
      labelNe: 'अडिट लग संख्या',
      localValue: local.auditLogs.length,
      remoteValue: remote.auditLogs.length,
      delta: remote.auditLogs.length - local.auditLogs.length,
    },
  ];

  const latestBs = (s: KoshLedgerState): string =>
    s.journalEntries[0]?.dateBs || s.invoices[0]?.dateBs || '—';

  const hasDifferences =
    local.company.legalName !== remote.company.legalName ||
    local.company.fiscalYear !== remote.company.fiscalYear ||
    rows.some((r) => r.delta !== 0);

  return {
    localCompany: local.company.legalName,
    remoteCompany: remote.company.legalName,
    localFy: local.company.fiscalYear,
    remoteFy: remote.company.fiscalYear,
    localLatestBs: latestBs(local),
    remoteLatestBs: latestBs(remote),
    rows,
    hasDifferences,
  };
}

/**
 * Triggers a client-side JSON download of the current local ledger (with sensitive
 * live API tokens redacted) right before applying a remote or historical snapshot.
 */
export function triggerSafetyBackupDownload(state: KoshLedgerState, workspaceId: string): string {
  const safeId = sanitizeWorkspaceIdForSync(workspaceId);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `kosh-safety-backup-${safeId}-${stamp}.json`;
  const redacted = redactSensitiveLedgerFields(state);

  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([JSON.stringify(redacted, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}
