import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeTrialBalance } from './doubleEntry';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { KoshLedgerState } from './types';
import {
  applyTallyImport,
  buildTallyImportPlan,
  checkTrialBalanceParity,
  parseTallyClosingBalances,
  parseTallyVouchers,
} from './tallyImport';

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'tallyFixtures');

function fixture(name: string): string {
  return readFileSync(join(FIXTURE_DIR, name), 'utf-8');
}

function seededState(): KoshLedgerState {
  return createInitialKoshState();
}

const MAPPING: Record<string, string> = {
  'Himalayan Traders': '1100',
  'Sales - Local': '4010',
  'Output VAT 13%': '2100',
  'Purchase - Local': '5010',
  'Input VAT 13%': '1200',
  'Everest Suppliers': '2010',
  'Rent Expense': '5020',
  'Outstanding Liabilities': '2300',
};

const SALES_XML = fixture('sales_vouchers.xml');
const PURCHASE_JOURNAL_XML = fixture('purchase_journal.xml');
const TB_XML = fixture('trial_balance.xml');

test('parses Tally voucher exports: dates, Dr/Cr direction, amounts, vouchers', () => {
  const vouchers = parseTallyVouchers(SALES_XML);
  assert.equal(vouchers.length, 2);

  const [sale, creditNote] = vouchers;
  assert.equal(sale.vchType, 'Sales');
  assert.equal(sale.voucherNo, 'INV-2083/84-0101');
  assert.equal(sale.dateAd, '2026-05-15');
  assert.equal(sale.party, 'Himalayan Traders');
  assert.equal(sale.lines.length, 3);
  const dr = sale.lines.find((l) => l.ledger === 'Himalayan Traders')!;
  assert.equal(dr.isDeemedPositive, true);
  assert.equal(dr.amount, 113000);
  const crVat = sale.lines.find((l) => l.ledger === 'Output VAT 13%')!;
  assert.equal(crVat.isDeemedPositive, false);
  assert.equal(crVat.amount, 13000);

  assert.equal(creditNote.vchType, 'Credit Note');
  assert.equal(creditNote.lines.find((l) => l.ledger === 'Sales - Local')!.isDeemedPositive, true);

  const pj = parseTallyVouchers(PURCHASE_JOURNAL_XML);
  assert.equal(pj.length, 2);
  assert.equal(pj[0].vchType, 'Purchase');
  assert.equal(pj[1].vchType, 'Journal');
  assert.equal(pj[0].dateAd, '2026-05-10');
});

test('Gate F.2 — zero silent coercion: unmapped ledgers refuse the import and appear in the report', () => {
  const state = seededState();
  const partialMapping = { 'Himalayan Traders': '1100', 'Sales - Local': '4010' };
  const plan = buildTallyImportPlan(SALES_XML, partialMapping, state);
  assert.equal(plan.ok, false);
  assert.deepEqual(plan.unmappedLedgers.sort(), ['Output VAT 13%']);
  assert.ok(plan.refusals.some((r) => r.includes('INV-2083/84-0101')));
  assert.equal(plan.vouchers.length, 0);

  assert.throws(() => applyTallyImport(state, plan), /Refusing to import/);
});

test('Gate F.2 — suspense mode maps unmapped ledgers explicitly and flags them in the report', () => {
  const state = seededState();
  const partialMapping = { 'Himalayan Traders': '1100', 'Sales - Local': '4010' };
  const plan = buildTallyImportPlan(SALES_XML, partialMapping, state, { suspenseAccountCode: '5060' });
  assert.equal(plan.ok, true);
  assert.ok(plan.unmappedLedgers.includes('Output VAT 13%'));
  const suspenseLine = plan.vouchers[0].lines.find((l) => l.accountCode === '5060');
  assert.ok(suspenseLine, 'unmapped ledger must be routed to the declared Suspense account');
});

test('Gate F.3 — full import posts balanced vouchers and the trial balance equals Tally row by row', () => {
  const before = seededState();
  const plan = buildTallyImportPlan(`${SALES_XML}${PURCHASE_JOURNAL_XML}`, MAPPING, before);
  assert.equal(plan.ok, true, `plan refused: ${plan.refusals.join('; ')}`);
  assert.equal(plan.vouchers.length, 4);
  assert.equal(plan.totalDebit, plan.totalCredit);

  const { state: after, importedCount } = applyTallyImport(before, plan);
  assert.equal(importedCount, 4);

  const tb = computeTrialBalance(after.accounts, after.journalEntries);
  assert.equal(tb.isBalanced, true, 'imported books must balance');

  const balances = parseTallyClosingBalances(TB_XML);
  assert.equal(balances.length, 8);
  const parity = checkTrialBalanceParity(before, after, balances, MAPPING);
  assert.equal(
    parity.ok,
    true,
    `TB parity failed: ${parity.rows.filter((r) => !r.matches).map((r) => `${r.ledger} tally=${r.tallyClosing} kosh=${r.koshDelta}`).join('; ')}`
  );
});

test('Gate F.4 — import advances Kosh sequences and never lowers a counter', () => {
  const state = seededState();
  const before = {
    voucher: { ...state.nextVoucherSeqByFy },
  };
  const plan = buildTallyImportPlan(PURCHASE_JOURNAL_XML, MAPPING, state);
  const { state: after } = applyTallyImport(state, plan);
  for (const [fy, seq] of Object.entries(before.voucher)) {
    assert.ok(
      (after.nextVoucherSeqByFy[fy] ?? 0) >= seq,
      `counter for ${fy} must never be lowered`
    );
  }
  const imported = after.journalEntries.filter((j) => j.sourceId?.startsWith('tally:'));
  assert.equal(imported.length, 2);
  for (const entry of imported) {
    assert.ok(
      !before.voucher[entry.fiscalYear] || Number(entry.voucherNo.split('-').pop()) < after.nextVoucherSeqByFy[entry.fiscalYear],
      'imported vouchers take fresh Kosh sequence numbers, never reuse issued ones'
    );
  }
});

test('Gate F.5 — importing the same file twice is idempotent (no duplicate vouchers)', () => {
  const state = seededState();
  const plan = buildTallyImportPlan(SALES_XML, MAPPING, state);
  const first = applyTallyImport(state, plan);
  const planAgain = buildTallyImportPlan(SALES_XML, MAPPING, first.state);
  assert.equal(planAgain.vouchers.length, 0, 'all vouchers must be recognized as duplicates');
  assert.deepEqual(planAgain.duplicateVouchers.sort(), ['CN-2083/84-0004', 'INV-2083/84-0101']);
  const second = applyTallyImport(first.state, planAgain);
  assert.equal(second.importedCount, 0);
  assert.equal(second.state.journalEntries.length, first.state.journalEntries.length);

  const exported = JSON.parse(JSON.stringify(second.state)) as KoshLedgerState;
  assert.equal(exported.journalEntries.length, second.state.journalEntries.length);
});

test('unbalanced Tally vouchers are quarantined, never imported', () => {
  const state = seededState();
  const badXml = SALES_XML.replace('<AMOUNT>13000.00</AMOUNT>', '<AMOUNT>13001.00</AMOUNT>');
  const plan = buildTallyImportPlan(badXml, MAPPING, state);
  assert.ok(plan.unbalancedVouchers.includes('INV-2083/84-0101'));
  assert.equal(plan.vouchers.length, 1, 'the balanced credit note still imports');
});
