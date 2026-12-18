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

const FY_SEQ_REF_PATTERN = /-(\d{4}\/\d{2})-(\d+)$/;

function reconcileSeqByFy(
  counters: Record<string, number> | undefined,
  refs: Array<string | undefined>
): Record<string, number> {
  const result: Record<string, number> = { ...(counters ?? {}) };
  for (const ref of refs) {
    const match = FY_SEQ_REF_PATTERN.exec(ref ?? '');
    if (!match) continue;
    const fy = match[1];
    const seq = Number(match[2]);
    if (Number.isInteger(seq) && seq > 0 && seq >= (result[fy] ?? 1)) {
      result[fy] = seq + 1;
    }
  }
  return result;
}

function reconcileNextAssetSeq(
  current: number | undefined,
  assets: Array<{ assetCode?: string }>
): number {
  let max = 0;
  for (const asset of assets ?? []) {
    const match = /(\d+)$/.exec(asset?.assetCode ?? '');
    if (match) {
      const num = Number(match[1]);
      if (Number.isInteger(num) && num > max) max = num;
    }
  }
  return Math.max(current ?? 0, max + 1);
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

  const invoices = Array.isArray(raw.invoices) ? raw.invoices : seeded.invoices;
  const quotations = Array.isArray(raw.quotations) ? raw.quotations : [];
  const creditNotes = Array.isArray(raw.creditNotes) ? raw.creditNotes : [];
  const debitNotes = Array.isArray(raw.debitNotes) ? raw.debitNotes : [];
  const purchases = Array.isArray(raw.purchases) ? raw.purchases : seeded.purchases;
  const udharoSettlements = Array.isArray(raw.udharoSettlements)
    ? raw.udharoSettlements
    : seeded.udharoSettlements;
  const payrollRecords = Array.isArray(raw.payrollRecords) ? raw.payrollRecords : [];
  const stockMovements = Array.isArray(raw.stockMovements) ? raw.stockMovements : seeded.stockMovements;
  const fixedAssets = Array.isArray(raw.fixedAssets) ? raw.fixedAssets : seeded.fixedAssets;
  const journalEntries = Array.isArray(raw.journalEntries) ? raw.journalEntries : seeded.journalEntries;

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
    stockMovements,
    quotations,
    debitNotes,
    fixedAssets,
    payrollRecords,
    bankReconEntries: Array.isArray(raw.bankReconEntries) ? raw.bankReconEntries : [],
    closedFiscalYears: Array.isArray(raw.closedFiscalYears) ? raw.closedFiscalYears : [],
    nextInvoiceSeqByFy: reconcileSeqByFy(
      raw.nextInvoiceSeqByFy,
      invoices.map((i) => i.billNo)
    ),
    nextQuotationSeqByFy: reconcileSeqByFy(
      raw.nextQuotationSeqByFy,
      quotations.map((q) => q.quotationNo)
    ),
    nextCreditNoteSeqByFy: reconcileSeqByFy(
      raw.nextCreditNoteSeqByFy,
      creditNotes.map((c) => c.creditNoteNo)
    ),
    nextDebitNoteSeqByFy: reconcileSeqByFy(
      raw.nextDebitNoteSeqByFy,
      debitNotes.map((d) => d.debitNoteNo)
    ),
    nextPurchaseSeqByFy: reconcileSeqByFy(
      raw.nextPurchaseSeqByFy,
      purchases.map((p) => p.billRefNo)
    ),
    nextUdharoSeqByFy: reconcileSeqByFy(
      raw.nextUdharoSeqByFy,
      udharoSettlements.map((u) => u.receiptNo)
    ),
    nextPayrollSeqByFy: reconcileSeqByFy(
      raw.nextPayrollSeqByFy,
      payrollRecords.map((p) => p.payrollNo)
    ),
    nextStockAdjSeqByFy: reconcileSeqByFy(
      raw.nextStockAdjSeqByFy,
      stockMovements.map((m) => m.referenceNo)
    ),
    nextVoucherSeqByFy: reconcileSeqByFy(
      raw.nextVoucherSeqByFy,
      journalEntries.map((j) => j.voucherNo)
    ),
    nextAssetSeq: reconcileNextAssetSeq(raw.nextAssetSeq, fixedAssets),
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
