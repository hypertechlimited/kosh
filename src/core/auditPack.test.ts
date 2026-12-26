import test from 'node:test';
import assert from 'node:assert/strict';
import { issueTaxInvoice } from './irdEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { runCaAuditVerification, scanSequenceGaps } from './auditPack';

test('scanSequenceGaps detects missing bill numbers and duplicate references', () => {
  assert.deepEqual(
    scanSequenceGaps(['INV-2083/84-0001', 'INV-2083/84-0002', 'INV-2083/84-0003']),
    []
  );
  const gaps = scanSequenceGaps(['INV-2083/84-0001', 'INV-2083/84-0003', 'INV-2083/84-0003']);
  assert.equal(gaps.some((g) => g.includes('Missing gap INV-2083/84-0002')), true);
  assert.equal(gaps.some((g) => g.includes('Duplicate sequence INV-2083/84-0003')), true);
});

test('runCaAuditVerification passes double-entry, subledgers, sequence continuity, and tax control tie-outs', () => {
  const seed = createInitialKoshState();
  const withExcise = issueTaxInvoice(seed, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    paymentMode: 'CASH',
    lines: [
      {
        itemCode: 'EXC-TEST',
        description: 'Excisable Item',
        unit: 'Pcs',
        quantity: 2,
        unitPrice: 500,
        exciseRatePercent: 10,
      },
    ],
  }).state;

  const report = runCaAuditVerification(withExcise);
  assert.equal(report.checks.length, 10);
  assert.equal(report.checks.find((c) => c.id === 'tb-balance')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'ar-ap-tie')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'inv-1300-tie')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'tax-control-tie')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'sequence-continuity')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'hash-chain')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'b2b-pan-threshold')?.status, 'PASS');
  assert.equal(report.checks.find((c) => c.id === 'inventory-godown-integrity')?.status, 'PASS');
  assert.equal(report.financialSnapshot.trialDebit, report.financialSnapshot.trialCredit);
});

test('runCaAuditVerification flags high-value bills without PAN and negative stock/godown anomalies', () => {
  const seed = createInitialKoshState();
  const flagged = issueTaxInvoice(seed, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    paymentMode: 'CASH',
    lines: [
      {
        itemCode: 'BIG-SALE',
        description: 'Commercial Generator',
        unit: 'Unit',
        quantity: 1,
        unitPrice: 110000,
      },
    ],
  }).state;

  const corruptedStock = {
    ...flagged,
    inventory: flagged.inventory.map((item, idx) =>
      idx === 0 ? { ...item, stockQty: -2 } : item
    ),
  };

  const report = runCaAuditVerification(corruptedStock);
  assert.equal(report.checks.find((c) => c.id === 'b2b-pan-threshold')?.status, 'WARN');
  assert.equal(report.checks.find((c) => c.id === 'inventory-godown-integrity')?.status, 'FAIL');
  assert.equal(report.overallStatus, 'FAIL');
});
