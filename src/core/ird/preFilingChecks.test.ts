import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialKoshState } from '../../test-fixtures/seedData';
import { runPreFilingChecks } from './preFilingChecks';

test('preFilingChecks reports clean blockers on fresh seed ledger', () => {
  const state = createInitialKoshState();
  const report = runPreFilingChecks(state);

  assert.equal(report.annexSummaries.length, 3);
  assert.equal(report.fiscalYear, state.company.fiscalYear);
  assert.equal(report.blockerCount, 0, `Expected 0 blockers on seed, got: ${report.issues.filter((i) => i.severity === 'blocker').map((i) => i.code).join(', ')}`);
  assert.equal(report.isFilingReady, true);
});

test('preFilingChecks catches Annex 5 invalid PAN, VAT mismatch, duplicate billNo, and serial gap', () => {
  const state = createInitialKoshState();
  const base = state.invoices[0];
  state.invoices.push(
    {
      ...base,
      id: 'inv-bad-1',
      billNo: 'INV-2083/84-0099',
      customerPan: '12345', // invalid
      taxableAmount: 1000,
      nonTaxableAmount: 0,
      vatAmount: 100, // should be 130
      totalAmount: 1100,
      cbmsStatus: 'PENDING_SYNC',
    },
    {
      ...base,
      id: 'inv-dup-1',
      billNo: base.billNo, // duplicate
    }
  );

  const report = runPreFilingChecks(state);
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('INVALID_BUYER_PAN'));
  assert.ok(codes.has('SALES_VAT_MISMATCH'));
  assert.ok(codes.has('DUP_BILL_NO'));
  assert.ok(codes.has('SERIAL_SEQUENCE_GAP'));
  assert.ok(codes.has('CBMS_PENDING_SYNC'));
  assert.equal(report.isFilingReady, false);
  assert.ok((report.issuesByInvoiceId['inv-bad-1']?.length ?? 0) >= 3);
});

test('preFilingChecks catches Annex 7 missing supplier PAN on VAT bill and duplicate supplier invoice', () => {
  const state = createInitialKoshState();
  const base = state.purchases[0];
  state.purchases.push(
    {
      ...base,
      id: 'pur-bad-1',
      billRefNo: 'PUR-BAD-1',
      supplierInvoiceNo: 'SUP-999',
      supplierPan: '',
      baseAmount: 2000,
      vatAmount: 260,
      grossAmount: 2260,
      tdsDeposited: false,
      tdsAmount: 30,
    },
    {
      ...base,
      id: 'pur-dup-1',
      billRefNo: 'PUR-DUP-1',
      supplierInvoiceNo: base.supplierInvoiceNo,
      supplierPan: base.supplierPan,
    }
  );

  const report = runPreFilingChecks(state);
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('MISSING_SUPPLIER_PAN_VAT'));
  assert.ok(codes.has('DUP_SUPPLIER_BILL'));
  assert.ok(codes.has('TDS_NOT_DEPOSITED'));
  assert.ok((report.issuesByPurchaseId['pur-bad-1']?.length ?? 0) >= 2);
});

test('preFilingChecks catches Annex 13 threshold party without PAN and invalid party PAN', () => {
  const state = createInitialKoshState();
  const partyA = state.parties.find((p) => p.role === 'CUSTOMER') ?? state.parties[0];
  partyA.panVatNo = '';
  const partyB = {
    ...partyA,
    id: 'party-bad-pan',
    name: 'Bad PAN Traders',
    panVatNo: '6012',
  };
  state.parties.push(partyB);

  const baseInv = state.invoices[0];
  state.invoices.push({
    ...baseInv,
    id: 'inv-big-1',
    billNo: 'INV-BIG-0001',
    partyId: partyA.id,
    customerName: partyA.name,
    customerPan: '',
    taxableAmount: 100000,
    nonTaxableAmount: 0,
    vatAmount: 13000,
    totalAmount: 113000,
    status: 'ISSUED',
  });

  const report = runPreFilingChecks(state);
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('MISSING_ANNEX13_PAN'));
  assert.ok(codes.has('INVALID_PARTY_PAN'));
  assert.ok((report.issuesByPartyId[partyB.id]?.length ?? 0) === 1);
});
