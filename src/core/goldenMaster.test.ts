/**
 * Golden-master contracts for the de-slop unification pass.
 *
 * These tests pin the behaviour that must survive future core decomposition:
 *  - a full issue-invoice -> CBMS-payload -> trial-balance cycle with exact
 *    paisa arithmetic (IRD fiscal formats are compatibility-locked),
 *  - the unified Annex-13 aggregation (cleaned-PAN party identity, gross vs
 *    return counts, threshold filing adapter, return-only-party drop),
 *  - the single canonical CSV parser behind both historic aliases,
 *  - the single XML escaper behind the Excel and Tally exporters.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvRows } from './csvImport';
import { parseCsvMatrix } from './bankCsvImport';
import { computeTrialBalance } from './doubleEntry';
import { buildCbmsPayload, issueTaxInvoice } from './irdEngine';
import {
  aggregateAnnex13,
  buildAnnex13Summary as buildAnnex13VatBooks,
} from './ledger/vatBooks';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { buildAnnex13Summary as buildAnnex13Filing } from './shareTemplates';
import type { CreditNote } from './types';
import { escapeXml } from './xmlEscape';

function goldenCreditNote(overrides: Partial<CreditNote>): CreditNote {
  return {
    id: 'cn_golden',
    creditNoteNo: 'CN-2083/84-9001',
    fiscalYear: '2083/84',
    originalInvoiceId: 'inv_golden_1',
    originalBillNo: 'INV-2083/84-9001',
    dateAd: '2026-12-17',
    dateBs: '2083-09-02',
    partyId: 'p_golden',
    customerName: 'Golden Party',
    customerPan: '600001234',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Golden-master return',
    taxableAmount: 0,
    nonTaxableAmount: 0,
    vatAmount: 0,
    totalAmount: 0,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: 'Owner',
    createdAtIso: '2026-12-17T00:00:00.000Z',
    ...overrides,
  };
}

test('golden cycle: issued invoice produces paisa-exact CBMS payload and balanced trial balance', () => {
  const state = createInitialKoshState();
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_sagarmatha',
    paymentMode: 'CASH',
    isOnline: false,
    timestampIso: '2026-12-17T12:00:00.000Z',
    lines: [
      { itemCode: 'ITEM-A', description: 'Custom Service Package', unit: 'Lot', quantity: 10, unitPrice: 2800 },
    ],
  });

  // 10 x 2,800 = 28,000 taxable; 13% VAT = 3,640; total = 31,640.
  assert.equal(sale.invoice.taxableAmount, 28000);
  assert.equal(sale.invoice.vatAmount, 3640);
  assert.equal(sale.invoice.totalAmount, 31640);
  assert.match(sale.invoice.billNo, /2083\/84-/);

  const payload = buildCbmsPayload(sale.state, { type: 'INVOICE', invoice: sale.invoice });
  assert.equal(payload.fiscal_year, '2083.084');
  assert.equal(payload.seller_pan, sale.state.company.panVatNo);
  assert.equal(payload.taxable_sales_vat, 28000);
  assert.equal(payload.vat, 3640);
  assert.equal(payload.total_sales, 31640);
  // CBMS invariant: total = taxable + VAT + exempt, exact in paisa.
  assert.equal(
    Math.round((payload.taxable_sales_vat + payload.vat + payload.tax_exempted_sales) * 100),
    Math.round(payload.total_sales * 100)
  );

  assert.equal(computeTrialBalance(sale.state.accounts, sale.state.journalEntries).isBalanced, true);
});

test('Annex-13 unification: cleaned-PAN merging, return-only drop, threshold filing adapter', () => {
  const base = createInitialKoshState();
  const invA = {
    ...base.invoices[0],
    id: 'g-inv-1',
    partyId: 'p_g1',
    customerName: 'Golden Party',
    customerPan: '60-000-1234',
    fiscalYear: '2083/84',
    taxableAmount: 100000,
    nonTaxableAmount: 5000,
    vatAmount: 13000,
    totalAmount: 118000,
  };
  const invB = {
    ...base.invoices[0],
    id: 'g-inv-2',
    partyId: 'p_other',
    customerName: 'Golden Party',
    customerPan: '600001234',
    fiscalYear: '2083/84',
    taxableAmount: 10000,
    nonTaxableAmount: 0,
    vatAmount: 1300,
    totalAmount: 11300,
  };
  const cn = goldenCreditNote({
    id: 'g-cn-1',
    partyId: 'p_g1',
    customerPan: '600001234',
    taxableAmount: 10000,
    vatAmount: 1300,
    totalAmount: 11300,
  });
  const cnOnly = goldenCreditNote({
    id: 'g-cn-2',
    creditNoteNo: 'CN-2083/84-9002',
    partyId: 'p_g2',
    customerName: 'Return Only',
    customerPan: '600009999',
    taxableAmount: 2000,
    vatAmount: 260,
    totalAmount: 2260,
  });

  const buckets = aggregateAnnex13([invA, invB], [cn, cnOnly], [], []);
  const golden = buckets.find((b) => b.partyKey === '600001234');
  assert.ok(golden, 'formatted and plain PAN spellings must merge into one party bucket');
  assert.equal(golden.grossCount, 2);
  assert.equal(golden.returnCount, 1);
  assert.equal(golden.taxableAmount, 100000);
  assert.equal(golden.exemptAmount, 5000);
  assert.equal(golden.vatAmount, 13000);
  assert.equal(golden.totalAmount, 118000);

  // VatBooks adapter: split fields, gross-only count, return-only party dropped.
  const vatRows = buildAnnex13VatBooks([invA, invB], [cn, cnOnly], [], []);
  assert.equal(vatRows.length, 1);
  assert.equal(vatRows[0].panVatNo, '600001234');
  assert.equal(vatRows[0].txCount, 2);
  assert.equal(vatRows[0].taxableSalesOrPurchase, 100000);
  assert.equal(vatRows[0].vatAmount, 13000);
  assert.equal(vatRows[0].totalAmount, 118000);

  // Filing adapter: per-FY net at/above the NPR 1,00,000 threshold only.
  const filingState = { ...base, invoices: [invA, invB], creditNotes: [cn, cnOnly], purchases: [], debitNotes: [] };
  const filingRows = buildAnnex13Filing(filingState);
  assert.equal(filingRows.length, 1);
  assert.equal(filingRows[0].fiscalYear, '2083/84');
  assert.equal(filingRows[0].docType, 'SALES');
  assert.equal(filingRows[0].docCount, 2);
  assert.equal(filingRows[0].partyPan, '600001234');
  assert.equal(filingRows[0].netCumulativeAmount, 118000);
});

test('canonical CSV parser: parseCsvRows and parseCsvMatrix are identical, quoted CRLF preserved', () => {
  const text =
    '\uFEFFDate,Note,Amount\r\n2026-12-17,"Line1\r\nLine2 ""quoted""",100\r\n2026-12-18,Plain,200\n';
  const viaRows = parseCsvRows(text);
  const viaMatrix = parseCsvMatrix(text);
  assert.deepEqual(viaMatrix, viaRows);
  assert.equal(viaRows.length, 3);
  assert.equal(viaRows[1][1], 'Line1\r\nLine2 "quoted"');
  assert.equal(viaRows[2][2], '200');
});

test('shared escapeXml: entities escaped, XML-illegal control chars stripped, non-strings coerced once', () => {
  assert.equal(
    escapeXml('A&B <x> "q" \'a\' \u0001\u0007end'),
    'A&amp;B &lt;x&gt; &quot;q&quot; &apos;a&apos; end'
  );
  assert.equal(escapeXml(42), '42');
  assert.equal(escapeXml(null), '');
  assert.equal(escapeXml(undefined), '');
});
