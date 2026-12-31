/**
 * Pure ledger hydration, sequence reconciliation, deterministic serialization,
 * and SHA-256 envelope checksum helpers extracted from `koshStore.ts`.
 */
import { DEFAULT_NEPAL_ACCOUNTS } from '../core/doubleEntry';
import { createEmptyKoshState } from '../core/emptyLedger';
import type { KoshLedgerState } from '../core/types';

export const LEDGER_SCHEMA_VERSION = 3;

const FY_SEQ_REF_PATTERN = /-(\d{4}\/\d{2})-(\d+)$/;

export function reconcileSeqByFy(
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

export function reconcileNextAssetSeq(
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
