import {
  clearCbmsQueue,
  getCbmsQueueKey,
  loadCbmsQueue,
  type CbmsQueue,
  type CbmsQueueItem,
} from '../core/cbmsQueue';
import type { KoshLedgerState } from '../core/types';
import { getWorkspaceAtRestKey, sealIdbPayload, unsealIdbPayload } from './ledgerCrypto';
import { computeChecksum } from './ledgerMigration';
import {
  addSnapshotToVault,
  type LocalBackupSnapshot,
  type LocalBackupSnapshotMeta,
} from './workspaceRegistry';

export interface VaultCbmsDbDeps {
  openDatabase: () => Promise<IDBDatabase>;
  idbGetAll: (store: IDBObjectStore, keys: string[]) => Promise<unknown[]>;
  snapshotStoreName: string;
  cbmsQueueStoreName: string;
}

export async function loadBackupVaultWithDeps(
  deps: VaultCbmsDbDeps,
  workspaceId: string
): Promise<LocalBackupSnapshot[]> {
  try {
    const db = await deps.openDatabase();
    const store = db.transaction(deps.snapshotStoreName, 'readonly').objectStore(deps.snapshotStoreName);
    const [raw] = await deps.idbGetAll(store, [`vault:${workspaceId}`]);
    db.close();
    if (!raw) return [];
    const keyEntry = getWorkspaceAtRestKey(workspaceId);
    const unsealed = await unsealIdbPayload(raw, keyEntry?.key ?? null);
    if (!unsealed.ok || !Array.isArray(unsealed.value)) return [];
    return unsealed.value as LocalBackupSnapshot[];
  } catch {
    return [];
  }
}

export async function saveLocalBackupSnapshotWithDeps(
  deps: VaultCbmsDbDeps,
  workspaceId: string,
  state: KoshLedgerState,
  trigger: LocalBackupSnapshotMeta['trigger'],
  label?: string
): Promise<LocalBackupSnapshotMeta | null> {
  try {
    const savedAtIso = new Date().toISOString();
    const checksum = await computeChecksum(state);
    const serialized = JSON.stringify(state);
    const snapshot: LocalBackupSnapshot = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      workspaceId,
      label: label?.trim() || `${trigger.replace(/_/g, ' ')} · ${savedAtIso.slice(0, 10)}`,
      trigger,
      savedAtIso,
      checksum,
      sizeBytes: serialized.length,
      invoiceCount: state.invoices.length,
      voucherCount: state.journalEntries.length,
      state,
    };

    const existing = await loadBackupVaultWithDeps(deps, workspaceId);
    const maxSnapshots = state.autoBackupPolicy?.maxSnapshots ?? 14;
    const nextVault = addSnapshotToVault(existing, snapshot, maxSnapshots);
    const keyEntry = getWorkspaceAtRestKey(workspaceId);
    const payloadToStore = keyEntry
      ? await sealIdbPayload(nextVault, keyEntry.key, keyEntry.saltBase64)
      : nextVault;

    const db = await deps.openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(deps.snapshotStoreName, 'readwrite');
      tx.objectStore(deps.snapshotStoreName).put(payloadToStore, `vault:${workspaceId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    const { state: _omit, ...meta } = snapshot;
    void _omit;
    return meta;
  } catch {
    return null;
  }
}

function isValidCbmsQueueArray(value: unknown): value is CbmsQueue {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as CbmsQueueItem).docNo === 'string' &&
      (item as CbmsQueueItem).docNo.trim().length > 0 &&
      ((item as CbmsQueueItem).docType === 'INVOICE' ||
        (item as CbmsQueueItem).docType === 'CREDIT_NOTE') &&
      typeof (item as CbmsQueueItem).attempts === 'number' &&
      Number.isFinite((item as CbmsQueueItem).attempts) &&
      (item as CbmsQueueItem).attempts >= 0 &&
      typeof (item as CbmsQueueItem).payload === 'object' &&
      (item as CbmsQueueItem).payload !== null
  );
}

export async function saveCbmsQueueToDbWithDeps(
  deps: VaultCbmsDbDeps,
  workspaceId: string | undefined,
  queue: CbmsQueue
): Promise<boolean> {
  const key = getCbmsQueueKey(workspaceId);
  try {
    const db = await deps.openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(deps.cbmsQueueStoreName, 'readwrite');
      const store = tx.objectStore(deps.cbmsQueueStoreName);
      if (queue.length === 0) {
        store.delete(key);
      } else {
        store.put(queue, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    if (typeof window !== 'undefined') {
      clearCbmsQueue(window.localStorage, workspaceId);
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadCbmsQueueFromDbWithDeps(
  deps: VaultCbmsDbDeps,
  workspaceId?: string
): Promise<CbmsQueue> {
  const key = getCbmsQueueKey(workspaceId);
  try {
    const db = await deps.openDatabase();
    const [stored] = await deps.idbGetAll(
      db.transaction(deps.cbmsQueueStoreName, 'readonly').objectStore(deps.cbmsQueueStoreName),
      [key]
    );
    db.close();
    if (isValidCbmsQueueArray(stored)) {
      return stored;
    }
    if (typeof window !== 'undefined') {
      const legacy = loadCbmsQueue(window.localStorage, workspaceId);
      if (legacy.length > 0) {
        const saved = await saveCbmsQueueToDbWithDeps(deps, workspaceId, legacy);
        if (saved) clearCbmsQueue(window.localStorage, workspaceId);
        return legacy;
      }
    }
    return [];
  } catch {
    if (typeof window !== 'undefined') {
      return loadCbmsQueue(window.localStorage, workspaceId);
    }
    return [];
  }
}
