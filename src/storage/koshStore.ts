import { DEFAULT_NEPAL_ACCOUNTS } from '../core/doubleEntry';
import { createInitialKoshState } from '../core/seedData';
import { KoshLedgerState } from '../core/types';

const DB_NAME = 'kosh_nepal_db';
const DB_VERSION = 3;
const STORE_NAME = 'ledger';
const ENVELOPE_KEY = 'ledger_envelope_v1';
const LAST_GOOD_KEY = 'ledger_last_good_v1';
const LEGACY_RECORD_KEY = 'primary_ledger_v3';
const LOCAL_STORAGE_KEY = 'kosh_nepal_ledger_v3';
const BROADCAST_CHANNEL_NAME = 'kosh_state';
export const BACKUP_TIMESTAMP_KEY = 'kosh_last_backup_iso';
export const FIRST_SEEN_KEY = 'kosh_first_seen_iso';

const LEDGER_SCHEMA_VERSION = 3;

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

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export async function computeChecksum(value: unknown): Promise<string> {
  const data = new TextEncoder().encode(stableStringify(value));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface StoredEnvelope {
  schemaVersion: number;
  savedAt: string;
  tabId: string;
  checksum: string;
  state: KoshLedgerState;
}

export async function makeEnvelope(state: KoshLedgerState, tabId: string, savedAt: string): Promise<StoredEnvelope> {
  return {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    savedAt,
    tabId,
    checksum: await computeChecksum(state),
    state,
  };
}

export async function verifyEnvelope(value: unknown): Promise<StoredEnvelope | null> {
  if (!value || typeof value !== 'object') return null;
  const envelope = value as StoredEnvelope;
  if (
    typeof envelope.checksum !== 'string' ||
    typeof envelope.tabId !== 'string' ||
    !envelope.state ||
    typeof envelope.state !== 'object' ||
    !Array.isArray(envelope.state.invoices)
  ) {
    return null;
  }
  const expected = await computeChecksum(envelope.state);
  if (expected !== envelope.checksum) return null;
  return envelope;
}

type AnyLedgerState = Record<string, unknown> & Partial<KoshLedgerState>;

export function migrateV1ToV2(raw: AnyLedgerState): AnyLedgerState {
  return {
    ...raw,
    version: 2,
    quotations: Array.isArray(raw.quotations) ? raw.quotations : [],
    creditNotes: Array.isArray(raw.creditNotes) ? raw.creditNotes : [],
    debitNotes: Array.isArray(raw.debitNotes) ? raw.debitNotes : [],
    nextQuotationSeqByFy: raw.nextQuotationSeqByFy ?? {},
    nextCreditNoteSeqByFy: raw.nextCreditNoteSeqByFy ?? {},
    nextDebitNoteSeqByFy: raw.nextDebitNoteSeqByFy ?? {},
  };
}

export function migrateV2ToV3(raw: AnyLedgerState): AnyLedgerState {
  return {
    ...raw,
    version: 3,
    fixedAssets: Array.isArray(raw.fixedAssets) ? raw.fixedAssets : [],
    payrollRecords: Array.isArray(raw.payrollRecords) ? raw.payrollRecords : [],
    bankReconEntries: Array.isArray(raw.bankReconEntries) ? raw.bankReconEntries : [],
    closedFiscalYears: Array.isArray(raw.closedFiscalYears) ? raw.closedFiscalYears : [],
    nextPurchaseSeqByFy: raw.nextPurchaseSeqByFy ?? {},
    nextUdharoSeqByFy: raw.nextUdharoSeqByFy ?? {},
    nextPayrollSeqByFy: raw.nextPayrollSeqByFy ?? {},
    nextStockAdjSeqByFy: raw.nextStockAdjSeqByFy ?? {},
    nextAssetSeq: raw.nextAssetSeq ?? 1,
  };
}

export interface MigrationResult {
  state: KoshLedgerState;
  migrationsApplied: string[];
}

export function migrateState(raw: unknown): MigrationResult {
  let state = (raw ?? {}) as AnyLedgerState;
  const applied: string[] = [];
  const version = typeof state.version === 'number' ? state.version : 1;
  if (version < 2) {
    state = migrateV1ToV2(state);
    applied.push('v1→v2');
  }
  if (version < 3) {
    state = migrateV2ToV3(state);
    applied.push('v2→v3');
  }
  return { state: hydrateCompatibleState(state as KoshLedgerState), migrationsApplied: applied };
}

export type LoadSource = 'current' | 'last_good' | 'legacy_record' | 'localstorage' | 'seed';

export interface LoadResolution {
  raw: unknown;
  source: LoadSource;
  recovered: boolean;
}

export function resolveLoadCandidate(
  candidates: Array<{ source: LoadSource; raw: unknown; valid: boolean }>
): LoadResolution | null {
  for (const candidate of candidates) {
    if (!candidate.valid) continue;
    return {
      raw: candidate.raw,
      source: candidate.source,
      recovered: candidate.source !== 'current' && candidate.source !== 'seed',
    };
  }
  return null;
}

export function isPlausibleLedgerState(raw: unknown): boolean {
  return (
    !!raw &&
    typeof raw === 'object' &&
    Array.isArray((raw as AnyLedgerState).invoices) &&
    Array.isArray((raw as AnyLedgerState).accounts)
  );
}

function getTabId(): string {
  const globalWindow = typeof window !== 'undefined' ? window : undefined;
  const holder = globalWindow as (Window & { __koshTabId?: string }) | undefined;
  if (holder?.__koshTabId) return holder.__koshTabId;
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  if (holder) holder.__koshTabId = id;
  return id;
}

function broadcastStateUpdate(savedAt: string): void {
  try {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage({ type: 'kosh:state-updated', savedAt, tabId: getTabId() });
    channel.close();
  } catch {
    // cross-tab sync is best-effort
  }
}

export interface StateUpdateEvent {
  savedAt: string;
  fromTabId: string;
  isSelf: boolean;
}

export function subscribeToStateUpdates(callback: (event: StateUpdateEvent) => void): () => void {
  try {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    const tabId = getTabId();
    channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; savedAt?: string; tabId?: string };
      if (data?.type !== 'kosh:state-updated' || !data.savedAt) return;
      callback({ savedAt: data.savedAt, fromTabId: data.tabId ?? '', isSelf: data.tabId === tabId });
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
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

function idbGetAll(store: IDBObjectStore, keys: string[]): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const results: unknown[] = [];
    const tx = store.transaction;
    let pending = keys.length;
    if (pending === 0) {
      resolve(results);
      return;
    }
    for (const key of keys) {
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        results.push(getReq.result);
        pending -= 1;
        if (pending === 0) resolve(results);
      };
      getReq.onerror = () => reject(getReq.error);
    }
    void tx;
  });
}

export async function loadKoshState(): Promise<KoshLedgerState & { __recovered?: boolean }> {
  void requestPersistentStorage();

  let candidates: Array<{ source: LoadSource; raw: unknown; valid: boolean }> = [];

  try {
    const db = await openDatabase();
    const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
    const [envelopeRaw, lastGoodRaw, legacyRaw] = await idbGetAll(store, [
      ENVELOPE_KEY,
      LAST_GOOD_KEY,
      LEGACY_RECORD_KEY,
    ]);
    db.close();

    const verifiedCurrent = await verifyEnvelope(envelopeRaw);
    const verifiedLastGood = await verifyEnvelope(lastGoodRaw);

    candidates = [
      { source: 'current', raw: verifiedCurrent?.state, valid: !!verifiedCurrent },
      { source: 'last_good', raw: verifiedLastGood?.state, valid: !!verifiedLastGood },
      { source: 'legacy_record', raw: legacyRaw, valid: isPlausibleLedgerState(legacyRaw) },
    ];
  } catch {
    // IndexedDB unavailable or failed: fall through to the mirror
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      candidates.push({ source: 'localstorage', raw: parsed, valid: isPlausibleLedgerState(parsed) });
    }
  } catch {
    // Fall through to seed
  }

  const resolution = resolveLoadCandidate(candidates);
  if (resolution) {
    const { state, migrationsApplied } = migrateState(resolution.raw);
    const result = state as KoshLedgerState & { __recovered?: boolean };
    if (resolution.recovered) {
      result.__recovered = true;
      void saveKoshState(state);
    }
    if (migrationsApplied.length > 0) {
      void saveKoshState(state);
    }
    return result;
  }

  const seeded = createInitialKoshState();
  await saveKoshState(seeded);
  return seeded;
}

export interface SaveStateResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage' | 'none';
  degraded?: boolean;
  error?: string;
}

export async function saveKoshState(state: KoshLedgerState): Promise<SaveStateResult> {
  const envelope = await makeEnvelope(state, getTabId(), new Date().toISOString());
  const previousRaw = await (async () => {
    try {
      const db = await openDatabase();
      const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
      const [currentRaw] = await idbGetAll(store, [ENVELOPE_KEY]);
      db.close();
      return currentRaw;
    } catch {
      return undefined;
    }
  })();

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(envelope, ENVELOPE_KEY);
      if (previousRaw !== undefined) {
        store.put(previousRaw, LAST_GOOD_KEY);
      } else {
        store.put(envelope, LAST_GOOD_KEY);
      }
      store.put(state, LEGACY_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Snapshot transaction aborted'));
    });
    db.close();

    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // mirror is best-effort; the durable record succeeded
    }

    broadcastStateUpdate(envelope.savedAt);
    return { ok: true, backend: 'indexeddb' };
  } catch (err) {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
      return {
        ok: true,
        backend: 'localstorage',
        degraded: true,
        error: err instanceof Error ? err.message : 'IndexedDB write failed; localStorage mirror kept',
      };
    } catch (localErr) {
      return {
        ok: false,
        backend: 'none',
        error:
          localErr instanceof Error
            ? localErr.message
            : err instanceof Error
              ? err.message
              : 'Browser storage unavailable',
      };
    }
  }
}

export async function resetKoshState(): Promise<KoshLedgerState> {
  const seeded = createInitialKoshState();
  await saveKoshState(seeded);
  return seeded;
}
