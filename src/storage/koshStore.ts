import { DEFAULT_NEPAL_ACCOUNTS } from '../core/doubleEntry';
import { createInitialKoshState } from '../core/seedData';
import { KoshLedgerState } from '../core/types';

const DB_NAME = 'kosh_nepal_db';
const DB_VERSION = 3;
const STORE_NAME = 'ledger';
const RECORD_KEY = 'primary_ledger_v3';
const LOCAL_STORAGE_KEY = 'kosh_nepal_ledger_v3';
export const BACKUP_TIMESTAMP_KEY = 'kosh_last_backup_iso';
export const FIRST_SEEN_KEY = 'kosh_first_seen_iso';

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

export function hydrateCompatibleState(raw: KoshLedgerState): KoshLedgerState {
  const seeded = createInitialKoshState();
  const existingAccounts = Array.isArray(raw.accounts) ? raw.accounts : [];
  const mergedAccounts = [...existingAccounts];
  for (const defAcc of DEFAULT_NEPAL_ACCOUNTS) {
    if (!mergedAccounts.some((a) => a.code === defAcc.code)) {
      mergedAccounts.push(defAcc);
    }
  }
  mergedAccounts.sort((a, b) => a.code.localeCompare(b.code));

  const fy = raw.company?.fiscalYear ?? seeded.company.fiscalYear;

  return {
    ...seeded,
    ...raw,
    version: 3,
    company: {
      ...seeded.company,
      ...raw.company,
      taxSlabScheme: raw.company?.taxSlabScheme ?? 'FY_2083_84_UNIFIED',
      blockOverCreditLimit: raw.company?.blockOverCreditLimit ?? false,
    },
    accounts: mergedAccounts,
    inventory: Array.isArray(raw.inventory) ? raw.inventory : seeded.inventory,
    stockMovements: Array.isArray(raw.stockMovements) ? raw.stockMovements : seeded.stockMovements,
    quotations: Array.isArray(raw.quotations) ? raw.quotations : [],
    debitNotes: Array.isArray(raw.debitNotes) ? raw.debitNotes : [],
    fixedAssets: Array.isArray(raw.fixedAssets) ? raw.fixedAssets : seeded.fixedAssets,
    payrollRecords: Array.isArray(raw.payrollRecords) ? raw.payrollRecords : [],
    bankReconEntries: Array.isArray(raw.bankReconEntries) ? raw.bankReconEntries : [],
    closedFiscalYears: Array.isArray(raw.closedFiscalYears) ? raw.closedFiscalYears : [],
    nextQuotationSeqByFy: raw.nextQuotationSeqByFy ?? { [fy]: 1 },
    nextDebitNoteSeqByFy: raw.nextDebitNoteSeqByFy ?? { [fy]: 1 },
    nextPurchaseSeqByFy: raw.nextPurchaseSeqByFy ?? {
      [fy]: (raw.purchases ?? []).filter((p) => p.fiscalYear === fy).length + 1,
    },
    nextUdharoSeqByFy: raw.nextUdharoSeqByFy ?? {
      [fy]: (raw.udharoSettlements ?? []).filter((u) => u.fiscalYear === fy).length + 1,
    },
    nextPayrollSeqByFy: raw.nextPayrollSeqByFy ?? {
      [fy]: (raw.payrollRecords ?? []).filter((p) => p.fiscalYear === fy).length + 1,
    },
    nextStockAdjSeqByFy: raw.nextStockAdjSeqByFy ?? { [fy]: 1 },
    nextAssetSeq: raw.nextAssetSeq ?? (raw.fixedAssets?.length ?? 0) + 1,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function loadKoshState(): Promise<KoshLedgerState> {
  void requestPersistentStorage();

  try {
    const db = await openDatabase();
    const loaded = await new Promise<KoshLedgerState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(RECORD_KEY);
      getReq.onsuccess = () => resolve(getReq.result as KoshLedgerState | undefined);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    if (loaded && typeof loaded === 'object' && Array.isArray(loaded.invoices)) {
      return hydrateCompatibleState(loaded);
    }
  } catch {
    // Fall back to localStorage below
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as KoshLedgerState;
      if (parsed && Array.isArray(parsed.invoices)) {
        return hydrateCompatibleState(parsed);
      }
    }
  } catch {
    // Fall through to seed
  }

  const seeded = createInitialKoshState();
  await saveKoshState(seeded);
  return seeded;
}

export interface SaveStateResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage' | 'none';
  error?: string;
}

export async function saveKoshState(state: KoshLedgerState): Promise<SaveStateResult> {
  let localSaved = false;
  let localError: string | undefined;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    localSaved = true;
  } catch (err) {
    localError = err instanceof Error ? err.message : 'localStorage quota exceeded';
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(state, RECORD_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
    db.close();
    return { ok: true, backend: 'indexeddb' };
  } catch (err) {
    if (localSaved) {
      return { ok: true, backend: 'localstorage' };
    }
    return {
      ok: false,
      backend: 'none',
      error: err instanceof Error ? err.message : localError ?? 'Browser storage unavailable',
    };
  }
}

export async function resetKoshState(): Promise<KoshLedgerState> {
  const seeded = createInitialKoshState();
  await saveKoshState(seeded);
  return seeded;
}
