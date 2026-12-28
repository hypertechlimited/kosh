import { safeJsonParse } from '../core/security';
import type { KoshLedgerState } from '../core/types';

export const DEFAULT_WORKSPACE_ID = 'default';
export const BACKUP_TIMESTAMP_KEY = 'kosh_last_backup_iso';
export const FIRST_SEEN_KEY = 'kosh_first_seen_iso';

export const ENVELOPE_KEY = 'ledger_envelope_v1';
export const LAST_GOOD_KEY = 'ledger_last_good_v1';
export const LEGACY_RECORD_KEY = 'primary_ledger_v3';
const WORKSPACE_REGISTRY_KEY = 'kosh_workspaces_registry_v1';
const ACTIVE_WORKSPACE_KEY = 'kosh_active_workspace_id_v1';

export interface WorkspaceMeta {
  id: string;
  label: string;
  branchName?: string;
  panVatNo: string;
  fiscalYear: string;
  createdAtIso: string;
  lastOpenedAtIso: string;
  archived?: boolean;
}

export interface LocalBackupSnapshotMeta {
  id: string;
  workspaceId: string;
  label: string;
  trigger: 'AUTO_DAILY' | 'AUTO_VOUCHER' | 'DAYBOOK_CLOSE' | 'MANUAL';
  savedAtIso: string;
  checksum: string;
  sizeBytes: number;
  invoiceCount: number;
  voucherCount: number;
}

export interface LocalBackupSnapshot extends LocalBackupSnapshotMeta {
  state: KoshLedgerState;
}

export function workspaceStorageKeys(workspaceId: string): {
  envelopeKey: string;
  lastGoodKey: string;
  legacyKey: string | null;
} {
  if (!workspaceId || workspaceId === DEFAULT_WORKSPACE_ID) {
    return {
      envelopeKey: ENVELOPE_KEY,
      lastGoodKey: LAST_GOOD_KEY,
      legacyKey: LEGACY_RECORD_KEY,
    };
  }
  return {
    envelopeKey: `ws:${workspaceId}:envelope`,
    lastGoodKey: `ws:${workspaceId}:last_good`,
    legacyKey: null,
  };
}

export function getActiveWorkspaceId(): string {
  try {
    if (typeof window === 'undefined') return DEFAULT_WORKSPACE_ID;
    const saved = window.localStorage.getItem(ACTIVE_WORKSPACE_KEY);
    return saved && saved.trim() ? saved.trim() : DEFAULT_WORKSPACE_ID;
  } catch {
    return DEFAULT_WORKSPACE_ID;
  }
}

export function setActiveWorkspaceId(workspaceId: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadWorkspaceRegistry(): WorkspaceMeta[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(WORKSPACE_REGISTRY_KEY);
    if (!raw) return [];
    const parsed: unknown = safeJsonParse(raw, 256_000);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is WorkspaceMeta =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as WorkspaceMeta).id === 'string' &&
        typeof (item as WorkspaceMeta).label === 'string'
    );
  } catch {
    return [];
  }
}

export function saveWorkspaceRegistry(workspaces: WorkspaceMeta[]): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WORKSPACE_REGISTRY_KEY, JSON.stringify(workspaces));
    }
  } catch {
    // ignore storage errors
  }
}

export function upsertWorkspaceMeta(
  registry: WorkspaceMeta[],
  workspaceId: string,
  state: KoshLedgerState,
  nowIso?: string
): WorkspaceMeta[] {
  const stamp = nowIso ?? new Date().toISOString();
  const existing = registry.find((w) => w.id === workspaceId);
  const nextMeta: WorkspaceMeta = {
    id: workspaceId,
    label: state.company.legalName || existing?.label || 'Kosh Business',
    branchName: state.company.branchName || existing?.branchName || 'Main',
    panVatNo: state.company.panVatNo || existing?.panVatNo || '',
    fiscalYear: state.company.fiscalYear || existing?.fiscalYear || '',
    createdAtIso: existing?.createdAtIso ?? stamp,
    lastOpenedAtIso: stamp,
    archived: existing?.archived ?? false,
  };
  return existing
    ? registry.map((w) => (w.id === workspaceId ? nextMeta : w))
    : [nextMeta, ...registry];
}

export function addSnapshotToVault(
  vault: LocalBackupSnapshot[],
  snapshot: LocalBackupSnapshot,
  maxSnapshots = 14
): LocalBackupSnapshot[] {
  const limit = Math.max(1, Math.min(50, Math.floor(maxSnapshots)));
  const filtered = vault.filter((s) => s.id !== snapshot.id);
  const combined = [snapshot, ...filtered].sort((a, b) =>
    b.savedAtIso.localeCompare(a.savedAtIso)
  );
  return combined.slice(0, limit);
}

export function computeBackupOverdueDays(
  lastBackupIso: string | null | undefined,
  referenceNowIso: string,
  firstSeenIso?: string | null
): { daysSinceBackup: number; isOverdue: boolean; neverExported: boolean } {
  const referenceMs = Date.parse(referenceNowIso);
  const safeNowMs = Number.isFinite(referenceMs) ? referenceMs : Date.now();
  const neverExported = !lastBackupIso;
  const anchorIso = lastBackupIso || firstSeenIso;
  if (!anchorIso) {
    return { daysSinceBackup: 0, isOverdue: false, neverExported };
  }
  const anchorMs = Date.parse(anchorIso);
  if (!Number.isFinite(anchorMs)) {
    return { daysSinceBackup: 0, isOverdue: false, neverExported };
  }
  const diffDays = Math.max(0, Math.floor((safeNowMs - anchorMs) / (1000 * 60 * 60 * 24)));
  return {
    daysSinceBackup: diffDays,
    isOverdue: diffDays >= 7,
    neverExported,
  };
}

export function getLastBackupIso(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(BACKUP_TIMESTAMP_KEY) : null;
  } catch {
    return null;
  }
}

export function recordLastBackupIso(iso?: string): string {
  const stamp = iso ?? new Date().toISOString();
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BACKUP_TIMESTAMP_KEY, stamp);
    }
  } catch {
    // ignore storage errors
  }
  return stamp;
}

export function ensureFirstSeenIso(nowIso?: string): string {
  const fallback = nowIso ?? new Date().toISOString();
  try {
    if (typeof window !== 'undefined') {
      const existing = window.localStorage.getItem(FIRST_SEEN_KEY);
      if (existing) return existing;
      window.localStorage.setItem(FIRST_SEEN_KEY, fallback);
      return fallback;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore unsupported environments
  }
  return false;
}

export interface StorageCapacityStatus {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  usedPercent: number;
  level: 'ok' | 'warning' | 'critical';
}

export function evaluateStorageHealth(usageBytes: number, quotaBytes: number): StorageCapacityStatus {
  if (!Number.isFinite(usageBytes) || !Number.isFinite(quotaBytes) || quotaBytes <= 0) {
    return { supported: false, usageBytes: 0, quotaBytes: 0, usedPercent: 0, level: 'ok' };
  }
  const safeUsage = Math.max(0, usageBytes);
  const usedPercent = Math.min(100, Math.round((safeUsage / quotaBytes) * 1000) / 10);
  const level: StorageCapacityStatus['level'] =
    usedPercent >= 95 ? 'critical' : usedPercent >= 80 ? 'warning' : 'ok';
  return { supported: true, usageBytes: safeUsage, quotaBytes, usedPercent, level };
}

export async function estimateStorageCapacity(): Promise<StorageCapacityStatus> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.usage === 'number' && typeof estimate.quota === 'number') {
        return evaluateStorageHealth(estimate.usage, estimate.quota);
      }
    }
  } catch {
    // ignore unsupported environments
  }
  return { supported: false, usageBytes: 0, quotaBytes: 0, usedPercent: 0, level: 'ok' };
}
