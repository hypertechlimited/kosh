#!/usr/bin/env node
/**
 * Kosh Synthetic Scale Benchmark (50,000 vouchers / 25,000 invoices)
 * Run with: npx tsx scripts/bench-50k.ts
 *
 * Verifies that core double-entry Trial Balance, SHA-256 audit chain verification,
 * and FY Annex 13 aggregation stay well within interactive budgets on a busy
 * multi-year Nepali retail/wholesale ledger.
 */
import { performance } from 'node:perf_hooks';
import { DEFAULT_NEPAL_ACCOUNTS, computeTrialBalance } from '../src/core/doubleEntry';
import { aggregateAnnex13 } from '../src/core/ledger/vatBooks';
import { appendAuditLog, verifyAuditChain } from '../src/core/ird/auditAndSeq';
import type { AuditLogEntry, JournalEntry, Party, TaxInvoice } from '../src/core/types';

const VOUCHER_COUNT = Number(process.env.KOSH_BENCH_VOUCHERS ?? 50_000);
const INVOICE_COUNT = Math.min(VOUCHER_COUNT, 25_000);
const AUDIT_COUNT = Math.min(VOUCHER_COUNT, 5_000);

function fmtMs(ms: number): string {
  return `${ms.toFixed(1)} ms`;
}

const tBuildStart = performance.now();
const accounts = DEFAULT_NEPAL_ACCOUNTS.map((a) => ({ ...a }));
const parties: Party[] = Array.from({ length: 500 }, (_, i) => ({
  id: `p_${i}`,
  name: `Merchant ${i + 1}`,
  role: 'CUSTOMER' as const,
  panVatNo: String(600_000_000 + i),
  isVatRegistered: true,
  phone: `98000${String(i).padStart(5, '0')}`,
  address: 'Kathmandu',
  creditLimitNpr: 500_000,
}));

const journalEntries: JournalEntry[] = Array.from({ length: VOUCHER_COUNT }, (_, i) => {
  const amt = 1000 + (i % 500);
  const vat = Math.round(amt * 13) / 100;
  const total = Math.round((amt + vat) * 100) / 100;
  return {
    id: `je_${i}`,
    voucherNo: `JV-2083/84-${String(i + 1).padStart(6, '0')}`,
    dateAd: '2026-12-15',
    dateBs: '2083-08-30',
    fiscalYear: '2083/84',
    sourceType: 'TAX_INVOICE' as const,
    sourceId: `inv_${i}`,
    narration: `Synthetic sale ${i + 1}`,
    createdAtIso: '2026-12-15T06:00:00.000Z',
    createdBy: 'Benchmark',
    lines: [
      { accountCode: '1010', accountName: 'Cash in Hand', debit: total, credit: 0 },
      { accountCode: '4010', accountName: 'Sales Revenue', debit: 0, credit: amt },
      { accountCode: '2110', accountName: 'Output VAT Payable', debit: 0, credit: vat },
    ],
  };
});

const invoices: TaxInvoice[] = Array.from({ length: INVOICE_COUNT }, (_, i) => {
  const amt = 1000 + (i % 500);
  const vat = Math.round(amt * 13) / 100;
  const total = Math.round((amt + vat) * 100) / 100;
  const party = parties[i % parties.length];
  return {
    id: `inv_${i}`,
    billNo: `TI-2083/84-${String(i + 1).padStart(6, '0')}`,
    fiscalYear: '2083/84',
    dateAd: '2026-12-15',
    dateBs: '2083-08-30',
    partyId: party?.id ?? 'p_0',
    customerName: party?.name ?? 'Merchant 1',
    customerPan: party?.panVatNo ?? '600000000',
    lines: [],
    grossAmount: amt,
    discountAmount: 0,
    taxableAmount: amt,
    nonTaxableAmount: 0,
    vatAmount: vat,
    totalAmount: total,
    paymentMode: 'CASH' as const,
    printCount: 1,
    cbmsStatus: 'PENDING_SYNC' as const,
    status: 'ISSUED' as const,
    enteredBy: 'Benchmark',
    createdAtIso: '2026-12-15T06:00:00.000Z',
  };
});

let auditLogs: AuditLogEntry[] = [];
for (let i = 0; i < AUDIT_COUNT; i += 1) {
  auditLogs = appendAuditLog(auditLogs, {
    timestampIso: '2026-12-15T06:00:00.000Z',
    dateBs: '2083-08-30',
    action: 'CREATE_INVOICE',
    entityType: 'TAX_INVOICE',
    entityRef: `TI-2083/84-${String(i + 1).padStart(6, '0')}`,
    actor: 'Benchmark',
    summary: `Issued synthetic bill ${i + 1}`,
    payloadSnapshot: `{"i":${i}}`,
  });
}
const buildMs = performance.now() - tBuildStart;

const tTbStart = performance.now();
const tb = computeTrialBalance(accounts, journalEntries);
const tbMs = performance.now() - tTbStart;

const tAnnexStart = performance.now();
const annex13 = aggregateAnnex13(invoices, [], [], []);
const annexMs = performance.now() - tAnnexStart;

const tAuditStart = performance.now();
const chain = verifyAuditChain(auditLogs);
const auditMs = performance.now() - tAuditStart;

const heapMb = (process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(1);

console.log(`Kosh Scale Benchmark (${VOUCHER_COUNT.toLocaleString()} journals, ${INVOICE_COUNT.toLocaleString()} invoices, ${AUDIT_COUNT.toLocaleString()} audit rows)`);
console.log(`  Dataset build:   ${fmtMs(buildMs)} (heap: ${heapMb} MB)`);
console.log(`  Trial Balance:   ${fmtMs(tbMs)} (balanced=${tb.isBalanced}, rows=${tb.rows.length})`);
console.log(`  Annex 13 (FY):   ${fmtMs(annexMs)} (parties=${annex13.length})`);
console.log(`  Audit Chain:     ${fmtMs(auditMs)} (valid=${chain.valid}, checked=${chain.checkedCount})`);

if (!tb.isBalanced) {
  console.error('FAIL: Synthetic Trial Balance is not balanced.');
  process.exit(1);
}
if (!chain.valid) {
  console.error(`FAIL: Audit chain broken at seq ${chain.brokenAtSeq}.`);
  process.exit(1);
}
if (tbMs > 1000) {
  console.error(`FAIL: Trial balance exceeded 1000ms budget (${fmtMs(tbMs)}).`);
  process.exit(1);
}
if (annexMs > 1500) {
  console.error(`FAIL: Annex 13 exceeded 1500ms budget (${fmtMs(annexMs)}).`);
  process.exit(1);
}
console.log('Scale benchmark PASSED.');
