import {
  clearCbmsQueue,
  getCbmsQueueKey,
  loadCbmsQueue,
  type CbmsQueue,
  type CbmsQueueItem,
} from '../core/cbmsQueue';
import { DEFAULT_NEPAL_ACCOUNTS } from '../core/doubleEntry';
import { safeJsonParse } from '../core/security';
import { createEmptyKoshState } from '../core/emptyLedger';
import { KoshLedgerState } from '../core/types';
import {
  clearWorkspaceAtRestKey,
  getWorkspaceAtRestKey,
  isSealedIdbRecord,
  sealIdbPayload,
  unsealIdbPayload,
} from './ledgerCrypto';
import {
  DEFAULT_WORKSPACE_ID,
  addSnapshotToVault,
  getActiveWorkspaceId,
  loadWorkspaceRegistry,
  requestPersistentStorage,
  saveWorkspaceRegistry,
  setActiveWorkspaceId,
  upsertWorkspaceMeta,
  workspaceStorageKeys,
  type LocalBackupSnapshot,
  type LocalBackupSnapshotMeta,
  type WorkspaceMeta,
} from './workspaceRegistry';

const DB_NAME = 'kosh_nepal_db';
const DB_VERSION = 6;
const STORE_NAME = 'ledger';
const ENTITY_STORE_NAME = 'entities';
const SNAPSHOT_STORE_NAME = 'snapshots';
const CBMS_QUEUE_STORE_NAME = 'cbms_queue';
const LOCAL_STORAGE_KEY = 'kosh_nepal_ledger_v3';
const BROADCAST_CHANNEL_NAME = 'kosh_state';

export {
  DEFAULT_WORKSPACE_ID,
  BACKUP_TIMESTAMP_KEY,
  FIRST_SEEN_KEY,
  workspaceStorageKeys,
  getActiveWorkspaceId,
  setActiveWorkspaceId,
  loadWorkspaceRegistry,
  saveWorkspaceRegistry,
  upsertWorkspaceMeta,
  addSnapshotToVault,
  computeBackupOverdueDays,
  getLastBackupIso,
  recordLastBackupIso,
  ensureFirstSeenIso,
  requestPersistentStorage,
  evaluateStorageHealth,
  estimateStorageCapacity,
  type WorkspaceMeta,
  type LocalBackupSnapshotMeta,
  type LocalBackupSnapshot,
  type StorageCapacityStatus,
} from './workspaceRegistry';
export {
  clearWorkspaceAtRestKey,
  deriveAndCacheWorkspaceKey,
  generateAtRestSaltBase64,
  getWorkspaceAtRestKey,
  isSealedIdbRecord,
  sealIdbPayload,
  unsealIdbPayload,
} from './ledgerCrypto';

const LEDGER_SCHEMA_VERSION = 3;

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
    if (fy && Number.isInteger(seq) && seq > 0 && seq >= (result[fy] ?? 1)) {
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
  const seeded = createEmptyKoshState();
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
    pdcCheques: Array.isArray(raw.pdcCheques) ? raw.pdcCheques : [],
    advances: Array.isArray(raw.advances) ? raw.advances : [],
    nextAdvanceSeqByFy: reconcileSeqByFy(
      raw.nextAdvanceSeqByFy,
      (Array.isArray(raw.advances) ? raw.advances : []).map((a) => a.advanceNo)
    ),
    closedFiscalYears: Array.isArray(raw.closedFiscalYears) ? raw.closedFiscalYears : [],
    recurringTemplates: Array.isArray(raw.recurringTemplates) ? raw.recurringTemplates : [],
    daybookClosings: Array.isArray(raw.daybookClosings) ? raw.daybookClosings : [],
    autoBackupPolicy: raw.autoBackupPolicy ?? {
      schedule: 'ON_DAYBOOK_CLOSE',
      everyNVouchers: 15,
      maxSnapshots: 14,
      vouchersSinceLastSnapshot: 0,
    },
    importedBankRefs: Array.isArray(raw.importedBankRefs) ? raw.importedBankRefs : [],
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
  revision?: number;
  checksum: string;
  state: KoshLedgerState;
}

export async function makeEnvelope(
  state: KoshLedgerState,
  tabId: string,
  savedAt: string,
  revision?: number
): Promise<StoredEnvelope> {
  return {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    savedAt,
    tabId,
    ...(typeof revision === 'number' ? { revision } : {}),
    checksum: await computeChecksum(state),
    state,
  };
}

export function checkRevisionConflict(
  expectedRevision: number | undefined,
  currentRevision: number
): boolean {
  if (expectedRevision === undefined) return false;
  return currentRevision > expectedRevision;
}

const inMemoryLocks = new Map<string, Promise<unknown>>();

export async function withWorkspaceLock<T>(
  workspaceId: string,
  task: () => Promise<T>
): Promise<T> {
  const lockName = `kosh_ws_${workspaceId || DEFAULT_WORKSPACE_ID}`;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const locksApi = nav && 'locks' in nav ? (nav as Navigator & { locks?: LockManager }).locks : undefined;
  if (locksApi && typeof locksApi.request === 'function') {
    return locksApi.request(lockName, { mode: 'exclusive' }, task);
  }
  const previous = inMemoryLocks.get(lockName) ?? Promise.resolve();
  const next = previous.then(task, task);
  inMemoryLocks.set(lockName, next);
  try {
    return await next;
  } finally {
    if (inMemoryLocks.get(lockName) === next) {
      inMemoryLocks.delete(lockName);
    }
  }
}

export const SPLIT_ENTITY_COLLECTIONS = [
  'parties',
  'inventory',
  'stockMovements',
  'invoices',
  'creditNotes',
  'purchases',
  'debitNotes',
  'udharoSettlements',
  'journalEntries',
  'auditLogs',
  'quotations',
  'purchaseOrders',
  'grnRecords',
  'pdcCheques',
  'advances',
] as const;

export type SplitEntityCollectionKey = (typeof SPLIT_ENTITY_COLLECTIONS)[number];

export type SplitLedgerManifestState = KoshLedgerState & {
  __splitEntities?: boolean;
  __absentEntityKeys?: SplitEntityCollectionKey[];
};

export function entityStorageKey(
  workspaceId: string,
  collection: SplitEntityCollectionKey
): string {
  const ws = workspaceId && workspaceId.trim() ? workspaceId.trim() : DEFAULT_WORKSPACE_ID;
  return `${ws}::${collection}`;
}

function isKoshLedgerStateLike(value: Record<string, unknown>): value is KoshLedgerState & Record<string, unknown> {
  return (
    typeof value.company === 'object' &&
    value.company !== null &&
    Array.isArray(value.invoices) &&
    Array.isArray(value.journalEntries)
  );
}

export function splitStateForEntityStore(state: KoshLedgerState): {
  manifest: SplitLedgerManifestState;
  entities: Record<SplitEntityCollectionKey, unknown[]>;
} {
  const entities: Record<SplitEntityCollectionKey, unknown[]> = {
    parties: [],
    inventory: [],
    stockMovements: [],
    invoices: [],
    creditNotes: [],
    purchases: [],
    debitNotes: [],
    udharoSettlements: [],
    journalEntries: [],
    auditLogs: [],
    quotations: [],
    purchaseOrders: [],
    grnRecords: [],
    pdcCheques: [],
    advances: [],
  };
  const absentKeys: SplitEntityCollectionKey[] = [];
  const manifest: SplitLedgerManifestState = {
    ...state,
    __splitEntities: true,
    parties: [],
    inventory: [],
    stockMovements: [],
    invoices: [],
    creditNotes: [],
    purchases: [],
    debitNotes: [],
    udharoSettlements: [],
    journalEntries: [],
    auditLogs: [],
    quotations: [],
    purchaseOrders: [],
    grnRecords: [],
    pdcCheques: [],
    advances: [],
  };
  for (const key of SPLIT_ENTITY_COLLECTIONS) {
    const val = state[key];
    if (Array.isArray(val)) {
      entities[key] = val;
    } else {
      entities[key] = [];
      absentKeys.push(key);
    }
  }
  if (absentKeys.length > 0) {
    manifest.__absentEntityKeys = absentKeys;
  }
  return { manifest, entities };
}

export function reassembleStateFromEntityStore(
  manifest: unknown,
  entities: Partial<Record<SplitEntityCollectionKey, unknown>>
): KoshLedgerState | null {
  if (!manifest || typeof manifest !== 'object') return null;
  const raw = manifest as SplitLedgerManifestState;
  if (!raw.__splitEntities) {
    return raw as KoshLedgerState;
  }
  const absentSet = new Set(raw.__absentEntityKeys ?? []);
  const rebuilt: Record<string, unknown> = { ...raw };
  delete rebuilt.__splitEntities;
  delete rebuilt.__absentEntityKeys;
  for (const key of SPLIT_ENTITY_COLLECTIONS) {
    const chunk = entities[key];
    if (!Array.isArray(chunk)) {
      return null;
    }
    if (absentSet.has(key) && chunk.length === 0) {
      delete rebuilt[key];
    } else {
      rebuilt[key] = chunk;
    }
  }
  return isKoshLedgerStateLike(rebuilt) ? rebuilt : null;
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
    pdcCheques: Array.isArray(raw.pdcCheques) ? raw.pdcCheques : [],
    advances: Array.isArray(raw.advances) ? raw.advances : [],
    nextAdvanceSeqByFy: reconcileSeqByFy(
      raw.nextAdvanceSeqByFy,
      (Array.isArray(raw.advances) ? raw.advances : []).map((a) => a.advanceNo)
    ),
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

function broadcastStateUpdate(savedAt: string, workspaceId: string): void {
  try {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage({ type: 'kosh:state-updated', savedAt, tabId: getTabId(), workspaceId });
    channel.close();
  } catch {
    // cross-tab sync is best-effort
  }
}

export interface StateUpdateEvent {
  savedAt: string;
  fromTabId: string;
  workspaceId?: string;
  isSelf: boolean;
}

export function subscribeToStateUpdates(callback: (event: StateUpdateEvent) => void): () => void {
  try {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    const tabId = getTabId();
    channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; savedAt?: string; tabId?: string; workspaceId?: string };
      if (data?.type !== 'kosh:state-updated' || !data.savedAt) return;
      callback({
        savedAt: data.savedAt,
        fromTabId: data.tabId ?? '',
        ...(data.workspaceId !== undefined ? { workspaceId: data.workspaceId } : {}),
        isSelf: data.tabId === tabId,
      });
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
      if (!db.objectStoreNames.contains(ENTITY_STORE_NAME)) {
        db.createObjectStore(ENTITY_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE_NAME)) {
        db.createObjectStore(SNAPSHOT_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(CBMS_QUEUE_STORE_NAME)) {
        db.createObjectStore(CBMS_QUEUE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function idbGetAll(store: IDBObjectStore, keys: string[]): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    // Index results by key position: completion order is not contractual,
    // and callers destructure positionally (envelope/lastGood/legacy, and
    // split-entity collections by index). Never rely on callback order.
    const results: unknown[] = new Array(keys.length);
    let pending = keys.length;
    if (pending === 0) {
      resolve(results);
      return;
    }
    keys.forEach((key, index) => {
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        results[index] = getReq.result;
        pending -= 1;
        if (pending === 0) resolve(results);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  });
}

async function readEnvelopeWithEntities(
  db: IDBDatabase,
  workspaceId: string,
  rawEnvelope: unknown
): Promise<unknown> {
  const keyEntry = getWorkspaceAtRestKey(workspaceId);
  const unsealed = await unsealIdbPayload(rawEnvelope, keyEntry?.key ?? null);
  if (!unsealed.ok) return { __atRestError: unsealed.reason };
  const decoded = unsealed.value;
  if (!decoded || typeof decoded !== 'object') return decoded;
  const env = decoded as StoredEnvelope;
  const maybeSplit = env.state as SplitLedgerManifestState | undefined;
  if (!maybeSplit || !maybeSplit.__splitEntities) return decoded;
  if (!db.objectStoreNames.contains(ENTITY_STORE_NAME)) return null;
  const entityStore = db.transaction(ENTITY_STORE_NAME, 'readonly').objectStore(ENTITY_STORE_NAME);
  const entityKeys = SPLIT_ENTITY_COLLECTIONS.map((col) => entityStorageKey(workspaceId, col));
  const entityValues = await idbGetAll(entityStore, entityKeys);
  const entityMap: Partial<Record<SplitEntityCollectionKey, unknown>> = {};
  for (let idx = 0; idx < SPLIT_ENTITY_COLLECTIONS.length; idx += 1) {
    const col = SPLIT_ENTITY_COLLECTIONS[idx];
    if (!col) continue;
    const unsealedEntity = await unsealIdbPayload(entityValues[idx], keyEntry?.key ?? null);
    if (!unsealedEntity.ok) return { __atRestError: unsealedEntity.reason };
    entityMap[col] = unsealedEntity.value;
  }
  const rebuilt = reassembleStateFromEntityStore(maybeSplit, entityMap);
  if (!rebuilt) return null;
  return { ...env, state: rebuilt };
}

export async function loadKoshState(
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<KoshLedgerState & { __recovered?: boolean; __revision?: number; __atRestLocked?: boolean }> {
  void requestPersistentStorage();
  const keys = workspaceStorageKeys(workspaceId);
  let candidates: Array<{ source: LoadSource; raw: unknown; valid: boolean }> = [];

  let loadedRevision = 0;
  // True only when a stored payload actually existed but failed verification /
  // plausibility. Distinguishes data-loss recovery (banner warranted) from a
  // clean first run (nothing stored yet) at the seed fallthrough below.
  let sawStoredPayload = false;

  try {
    const db = await openDatabase();
    const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
    const readKeys = keys.legacyKey
      ? [keys.envelopeKey, keys.lastGoodKey, keys.legacyKey]
      : [keys.envelopeKey, keys.lastGoodKey];
    const [envelopeRaw, lastGoodRaw, legacyRaw] = await idbGetAll(store, readKeys);
    sawStoredPayload = envelopeRaw != null || lastGoodRaw != null || legacyRaw != null;
    const reassembledCurrentRaw = await readEnvelopeWithEntities(db, workspaceId, envelopeRaw);
    const reassembledLastGoodRaw = await readEnvelopeWithEntities(db, workspaceId, lastGoodRaw);
    db.close();

    const currentAtRestErr =
      reassembledCurrentRaw &&
      typeof reassembledCurrentRaw === 'object' &&
      '__atRestError' in reassembledCurrentRaw
        ? String((reassembledCurrentRaw as { __atRestError: unknown }).__atRestError)
        : null;
    if (currentAtRestErr === 'LOCKED' || currentAtRestErr === 'WRONG_KEY') {
      const emptyLocked = createEmptyKoshState() as KoshLedgerState & {
        __revision?: number;
        __recovered?: boolean;
        __atRestLocked?: boolean;
      };
      emptyLocked.__revision = 0;
      emptyLocked.__recovered = false;
      emptyLocked.__atRestLocked = true;
      return emptyLocked;
    }

    const verifiedCurrent = await verifyEnvelope(reassembledCurrentRaw);
    const verifiedLastGood = await verifyEnvelope(reassembledLastGoodRaw);
    if (typeof verifiedCurrent?.revision === 'number') {
      loadedRevision = verifiedCurrent.revision;
    } else if (typeof verifiedLastGood?.revision === 'number') {
      loadedRevision = verifiedLastGood.revision;
    }

    candidates = [
      { source: 'current', raw: verifiedCurrent?.state, valid: !!verifiedCurrent },
      { source: 'last_good', raw: verifiedLastGood?.state, valid: !!verifiedLastGood },
    ];
    if (keys.legacyKey) {
      candidates.push({
        source: 'legacy_record',
        raw: legacyRaw,
        valid: isPlausibleLedgerState(legacyRaw),
      });
    }
  } catch {
    // IndexedDB unavailable or failed: fall through to the mirror for default workspace
  }

  if (workspaceId === DEFAULT_WORKSPACE_ID) {
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        sawStoredPayload = true;
        const parsed = safeJsonParse(raw);
        candidates.push({
          source: 'localstorage',
          raw: parsed,
          valid: isPlausibleLedgerState(parsed),
        });
      }
    } catch {
      // Fall through to seed
    }
  }

  const resolution = resolveLoadCandidate(candidates);
  if (resolution) {
    const { state, migrationsApplied } = migrateState(resolution.raw);
    const result = state as KoshLedgerState & { __recovered?: boolean; __revision?: number };
    result.__revision = loadedRevision;
    if (resolution.recovered) {
      result.__recovered = true;
      void saveKoshState(state, workspaceId);
    }
    if (migrationsApplied.length > 0) {
      void saveKoshState(state, workspaceId);
    }
    saveWorkspaceRegistry(upsertWorkspaceMeta(loadWorkspaceRegistry(), workspaceId, state));
    return result;
  }

  const empty = createEmptyKoshState();
  const emptyWithMeta = empty as KoshLedgerState & { __revision?: number; __recovered?: boolean };
  emptyWithMeta.__revision = 0;
  // Do NOT persist fake seed records on a clean first run; the UI renders
  // the Business & Owner Registration Walkthrough until the user registers.
  // Flag recovery only when a stored payload existed but failed verification.
  emptyWithMeta.__recovered = sawStoredPayload;
  return emptyWithMeta;
}

export interface SaveStateResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage' | 'none';
  revision?: number;
  conflict?: boolean;
  latestRevision?: number;
  degraded?: boolean;
  mirrorSkipped?: boolean;
  error?: string;
}

export async function saveKoshState(
  state: KoshLedgerState,
  workspaceId: string = DEFAULT_WORKSPACE_ID,
  options?: { expectedRevision?: number; force?: boolean }
): Promise<SaveStateResult> {
  return withWorkspaceLock(workspaceId, async () => {
    const keys = workspaceStorageKeys(workspaceId);
    const previousRaw = await (async () => {
      try {
        const db = await openDatabase();
        const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
        const [currentRaw] = await idbGetAll(store, [keys.envelopeKey]);
        const reassembledPrev = await readEnvelopeWithEntities(db, workspaceId, currentRaw);
        db.close();
        return reassembledPrev ?? currentRaw;
      } catch {
        return undefined;
      }
    })();

    const prevAtRestErr =
      previousRaw &&
      typeof previousRaw === 'object' &&
      '__atRestError' in previousRaw
        ? String((previousRaw as { __atRestError: unknown }).__atRestError)
        : null;
    if (prevAtRestErr === 'LOCKED' || prevAtRestErr === 'WRONG_KEY') {
      return {
        ok: false,
        backend: 'indexeddb',
        error: 'Workspace ledger is sealed. Unlock with the workspace PIN before saving.',
      };
    }

    const currentRevision =
      previousRaw &&
      typeof previousRaw === 'object' &&
      typeof (previousRaw as StoredEnvelope).revision === 'number'
        ? (previousRaw as StoredEnvelope).revision!
        : 0;

    if (!options?.force && checkRevisionConflict(options?.expectedRevision, currentRevision)) {
      return {
        ok: false,
        backend: 'indexeddb',
        conflict: true,
        latestRevision: currentRevision,
        error: 'Another tab saved newer changes. Reload the latest ledger before posting.',
      };
    }

    const nextRevision = currentRevision + 1;
    const envelope = await makeEnvelope(state, getTabId(), new Date().toISOString(), nextRevision);
    const { manifest, entities } = splitStateForEntityStore(state);
    const manifestEnvelope = {
      ...envelope,
      state: manifest,
    };

    const keyEntry = getWorkspaceAtRestKey(workspaceId);
    const storedManifest = keyEntry
      ? await sealIdbPayload(manifestEnvelope, keyEntry.key, keyEntry.saltBase64)
      : manifestEnvelope;
    const storedFullEnvelope = keyEntry
      ? await sealIdbPayload(envelope, keyEntry.key, keyEntry.saltBase64)
      : envelope;
    const sealedEntities = new Map<SplitEntityCollectionKey, unknown>();
    if (keyEntry) {
      for (const col of SPLIT_ENTITY_COLLECTIONS) {
        sealedEntities.set(col, await sealIdbPayload(entities[col], keyEntry.key, keyEntry.saltBase64));
      }
    }

    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const storeNames = db.objectStoreNames.contains(ENTITY_STORE_NAME)
          ? [STORE_NAME, ENTITY_STORE_NAME]
          : [STORE_NAME];
        const tx = db.transaction(storeNames, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        if (db.objectStoreNames.contains(ENTITY_STORE_NAME)) {
          const entityStore = tx.objectStore(ENTITY_STORE_NAME);
          for (const col of SPLIT_ENTITY_COLLECTIONS) {
            entityStore.put(
              keyEntry ? sealedEntities.get(col) : entities[col],
              entityStorageKey(workspaceId, col)
            );
          }
          store.put(storedManifest, keys.envelopeKey);
        } else {
          store.put(storedFullEnvelope, keys.envelopeKey);
        }
        if (previousRaw !== undefined) {
          const prevToStore =
            keyEntry && !isSealedIdbRecord(previousRaw)
              ? storedFullEnvelope
              : previousRaw;
          store.put(prevToStore, keys.lastGoodKey);
        } else {
          store.put(storedFullEnvelope, keys.lastGoodKey);
        }
        if (keys.legacyKey) {
          if (keyEntry) {
            store.delete(keys.legacyKey);
          } else {
            store.put(state, keys.legacyKey);
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Snapshot transaction aborted'));
      });
      db.close();

      // Full-ledger localStorage mirroring is retired once IndexedDB succeeds
      // to avoid the ~5 MB quota wall and O(N) main-thread serialization overhead.
      // Clear any stale legacy mirror only for the default workspace so quota stays free.
      const mirrorSkipped = true;
      if (workspaceId === DEFAULT_WORKSPACE_ID) {
        try {
          window.localStorage.removeItem(LOCAL_STORAGE_KEY);
        } catch {
          // ignore storage cleanup errors
        }
      }

      saveWorkspaceRegistry(upsertWorkspaceMeta(loadWorkspaceRegistry(), workspaceId, state, envelope.savedAt));
      broadcastStateUpdate(envelope.savedAt, workspaceId);
      return { ok: true, backend: 'indexeddb', revision: nextRevision, mirrorSkipped };
    } catch (err) {
      // Full-ledger localStorage fallback is permanently retired: never spill plaintext
      // accounting books into the 5 MB store or silently truncate multi-year ledgers.
      const reason =
        err instanceof Error
          ? err.message
          : 'IndexedDB write failed';
      return {
        ok: false,
        backend: 'none',
        mirrorSkipped: true,
        error: `${reason}. Export an emergency backup JSON before closing this tab.`,
      };
    }
  });
}

export async function createWorkspaceRecord(
  initialState: KoshLedgerState,
  branchName?: string
): Promise<{ workspaceId: string; meta: WorkspaceMeta }> {
  const workspaceId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const stateWithBranch: KoshLedgerState = {
    ...initialState,
    company: {
      ...initialState.company,
      branchName: branchName?.trim() || initialState.company.branchName || 'Branch',
    },
  };
  await saveKoshState(stateWithBranch, workspaceId);
  const registry = upsertWorkspaceMeta(loadWorkspaceRegistry(), workspaceId, stateWithBranch);
  saveWorkspaceRegistry(registry);
  const meta = registry.find((w) => w.id === workspaceId)!;
  return { workspaceId, meta };
}

export async function deleteWorkspaceData(workspaceId: string): Promise<void> {
  if (!workspaceId || workspaceId === DEFAULT_WORKSPACE_ID) {
    throw new Error('Cannot delete the primary default workspace.');
  }
  const keys = workspaceStorageKeys(workspaceId);
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const stores = db.objectStoreNames.contains(ENTITY_STORE_NAME)
        ? [STORE_NAME, SNAPSHOT_STORE_NAME, ENTITY_STORE_NAME]
        : [STORE_NAME, SNAPSHOT_STORE_NAME];
      const tx = db.transaction(stores, 'readwrite');
      const ledgerStore = tx.objectStore(STORE_NAME);
      ledgerStore.delete(keys.envelopeKey);
      ledgerStore.delete(keys.lastGoodKey);
      tx.objectStore(SNAPSHOT_STORE_NAME).delete(`vault:${workspaceId}`);
      if (db.objectStoreNames.contains(CBMS_QUEUE_STORE_NAME)) {
        tx.objectStore(CBMS_QUEUE_STORE_NAME).delete(getCbmsQueueKey(workspaceId));
      }
      if (db.objectStoreNames.contains(ENTITY_STORE_NAME)) {
        const entityStore = tx.objectStore(ENTITY_STORE_NAME);
        for (const col of SPLIT_ENTITY_COLLECTIONS) {
          entityStore.delete(entityStorageKey(workspaceId, col));
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
  const nextRegistry = loadWorkspaceRegistry().filter((w) => w.id !== workspaceId);
  saveWorkspaceRegistry(nextRegistry);
  clearWorkspaceAtRestKey(workspaceId);
  if (getActiveWorkspaceId() === workspaceId) {
    setActiveWorkspaceId(DEFAULT_WORKSPACE_ID);
  }
}

export async function loadBackupVault(workspaceId: string): Promise<LocalBackupSnapshot[]> {
  try {
    const db = await openDatabase();
    const store = db.transaction(SNAPSHOT_STORE_NAME, 'readonly').objectStore(SNAPSHOT_STORE_NAME);
    const [raw] = await idbGetAll(store, [`vault:${workspaceId}`]);
    db.close();
    if (!Array.isArray(raw)) return [];
    return raw as LocalBackupSnapshot[];
  } catch {
    return [];
  }
}

export async function saveLocalBackupSnapshot(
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

    const existing = await loadBackupVault(workspaceId);
    const maxSnapshots = state.autoBackupPolicy?.maxSnapshots ?? 14;
    const nextVault = addSnapshotToVault(existing, snapshot, maxSnapshots);

    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOT_STORE_NAME, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE_NAME).put(nextVault, `vault:${workspaceId}`);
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

/**
 * Loads the workspace-scoped offline CBMS queue from IndexedDB, automatically
 * performing a one-way migration from any legacy localStorage queue entry.
 */
export async function loadCbmsQueueFromDb(workspaceId?: string): Promise<CbmsQueue> {
  const key = getCbmsQueueKey(workspaceId);
  try {
    const db = await openDatabase();
    const [stored] = await idbGetAll(
      db.transaction(CBMS_QUEUE_STORE_NAME, 'readonly').objectStore(CBMS_QUEUE_STORE_NAME),
      [key]
    );
    db.close();
    if (isValidCbmsQueueArray(stored)) {
      return stored;
    }
    // One-way migration from legacy localStorage key if present
    if (typeof window !== 'undefined') {
      const legacy = loadCbmsQueue(window.localStorage, workspaceId);
      if (legacy.length > 0) {
        const saved = await saveCbmsQueueToDb(workspaceId, legacy);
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

/**
 * Persists the workspace-scoped offline CBMS queue into IndexedDB.
 * Removes the key when the queue is empty and clears any legacy localStorage copy.
 */
export async function saveCbmsQueueToDb(workspaceId: string | undefined, queue: CbmsQueue): Promise<boolean> {
  const key = getCbmsQueueKey(workspaceId);
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CBMS_QUEUE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CBMS_QUEUE_STORE_NAME);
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

export async function resetKoshState(workspaceId: string = DEFAULT_WORKSPACE_ID): Promise<KoshLedgerState> {
  await deleteWorkspaceData(workspaceId);
  return createEmptyKoshState();
}

