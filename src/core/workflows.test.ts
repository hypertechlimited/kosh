import assert from 'node:assert/strict';
import test from 'node:test';
import { computeTrialBalance } from './doubleEntry';
import { issueTaxInvoice, verifyAuditChain } from './irdEngine';
import {
  cancelPurchaseOrder,
  convertGrnToPurchaseBill,
  createPurchaseOrder,
  receiveGrnForPo,
} from './procurementEngine';
import { canAccessNav } from './security';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { computeCashierShiftSummary } from './shiftReport';
import { buildTallyXmlExport } from './tallyExport';
import { parseTallyVouchers } from './tallyImport';
import type { KoshLedgerState } from './types';

test('buildTallyXmlExport escapes XML entities and round-trips through parseTallyVouchers', () => {
  const base = createInitialKoshState();
  const state: KoshLedgerState = {
    ...base,
    company: {
      ...base.company,
      legalName: 'A & B <Traders> Pvt. Ltd.',
    },
  };

  const exported = buildTallyXmlExport(state, { includeMasters: true });
  assert.ok(exported.xml.includes('&lt;Traders&gt;'), 'should escape angle brackets');
  assert.ok(exported.xml.includes('A &amp; B'), 'should escape ampersand');
  assert.equal(exported.ledgerCount, state.accounts.length);
  assert.equal(exported.voucherCount, state.journalEntries.length);

  const reparsed = parseTallyVouchers(exported.xml);
  assert.equal(reparsed.length, state.journalEntries.length);
  for (const v of reparsed) {
    const dr = v.lines.reduce((s, l) => s + (l.isDeemedPositive ? l.amount : 0), 0);
    const cr = v.lines.reduce((s, l) => s + (!l.isDeemedPositive ? l.amount : 0), 0);
    assert.ok(Math.abs(dr - cr) < 0.02, `Voucher ${v.voucherNo} should balance`);
  }
});

test('procurement workflow: PO -> partial GRN -> final GRN -> Purchase Bill maintains balanced TB and audit chain', () => {
  let state: KoshLedgerState = createInitialKoshState();
  const supplier = state.parties.find((p) => p.role === 'SUPPLIER' || p.role === 'BOTH');
  assert.ok(supplier, 'seed must have a supplier');
  const sku = state.inventory[0];
  assert.ok(sku, 'seed must have an inventory item');
  const startQty = sku.stockQty;

  const poRes = createPurchaseOrder(state, {
    dateAd: '2026-12-17',
    expectedDateAd: '2026-12-22',
    partyId: supplier.id,
    lines: [
      {
        itemId: sku.id,
        sku: sku.sku,
        description: sku.name,
        unit: sku.unit,
        orderedQty: 10,
        unitCost: 500,
        isVatApplicable: true,
      },
    ],
    actor: 'Sita Sharma',
  });
  state = poRes.state;
  assert.equal(poRes.po.status, 'OPEN');
  assert.equal(poRes.po.estimatedSubtotal, 5000);
  assert.equal(poRes.po.estimatedVat, 650);
  assert.equal(poRes.po.estimatedTotal, 5650);
  assert.equal(state.auditLogs[state.auditLogs.length - 1].actor, 'Sita Sharma');

  const lineId = poRes.po.lines[0].id;
  const grn1 = receiveGrnForPo(state, {
    poId: poRes.po.id,
    dateAd: '2026-12-18',
    quantitiesByLineId: { [lineId]: 4 },
    actor: 'Store Keeper',
  });
  state = grn1.state;
  assert.equal(state.purchaseOrders?.[0].status, 'PARTIAL_GRN');
  assert.equal(grn1.grn.totalValue, 2000);

  const grn2 = receiveGrnForPo(state, {
    poId: poRes.po.id,
    dateAd: '2026-12-19',
    quantitiesByLineId: { [lineId]: 6 },
    actor: 'Store Keeper',
  });
  state = grn2.state;
  assert.equal(state.purchaseOrders?.[0].status, 'RECEIVED');
  assert.equal(grn2.grn.totalValue, 3000);

  const bill1 = convertGrnToPurchaseBill(state, {
    grnId: grn1.grn.id,
    dateAd: '2026-12-18',
    supplierInvoiceNo: 'SUP-PO-001',
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
    actor: 'Accountant Ram',
  });
  state = bill1.state;
  assert.equal(bill1.purchase.baseAmount, 2000);
  assert.equal(state.purchaseOrders?.[0].status, 'RECEIVED');

  const bill2 = convertGrnToPurchaseBill(state, {
    grnId: grn2.grn.id,
    dateAd: '2026-12-19',
    supplierInvoiceNo: 'SUP-PO-002',
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAID_BANK',
    actor: 'Accountant Ram',
  });
  state = bill2.state;
  assert.equal(state.purchaseOrders?.[0].status, 'BILLED');
  const updatedSku = state.inventory.find((i) => i.id === sku.id);
  assert.equal(updatedSku?.stockQty, startQty + 10);

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);

  assert.throws(
    () => cancelPurchaseOrder(state, poRes.po.id),
    /Cannot cancel/,
    'Cannot cancel PO after GRN is received'
  );
});

test('computeCashierShiftSummary aggregates cash, digital sub-channels, split bills, and drawer cash', () => {
  const base = createInitialKoshState();
  let state: KoshLedgerState = {
    ...base,
    invoices: [],
    creditNotes: [],
    udharoSettlements: [],
  };
  const customer = state.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH');
  const sku = state.inventory[0];
  assert.ok(customer && sku);

  const cashInv = issueTaxInvoice(state, {
    dateAd: '2026-12-20',
    partyId: customer.id,
    paymentMode: 'CASH',
    paymentChannel: 'CASH',
    lines: [{ itemId: sku.id, itemCode: sku.sku, description: sku.name, unit: sku.unit, quantity: 1, unitPrice: 1000, isVatExempt: true }],
    isOnline: false,
  });
  state = cashInv.state;

  const qrInv = issueTaxInvoice(state, {
    dateAd: '2026-12-20',
    partyId: customer.id,
    paymentMode: 'BANK_QR',
    paymentChannel: 'KHALTI',
    paymentReferenceId: 'KH-123',
    lines: [{ itemId: sku.id, itemCode: sku.sku, description: sku.name, unit: sku.unit, quantity: 1, unitPrice: 500, isVatExempt: true }],
    isOnline: false,
  });
  state = qrInv.state;

  const splitInv = issueTaxInvoice(state, {
    dateAd: '2026-12-20',
    partyId: customer.id,
    paymentMode: 'SPLIT',
    paymentChannel: 'FONEPAY_QR',
    splitBreakdown: { cash: 200, bankQr: 300, udharo: 100 },
    lines: [{ itemId: sku.id, itemCode: sku.sku, description: sku.name, unit: sku.unit, quantity: 1, unitPrice: 600, isVatExempt: true }],
    isOnline: false,
  });
  state = splitInv.state;

  const summary = computeCashierShiftSummary(state, '2026-12-20', 'Rita Cashier');
  assert.equal(summary.operatorName, 'Rita Cashier');
  assert.equal(summary.invoiceCount, 3);
  assert.equal(summary.cashCollected, 1200);
  assert.equal(summary.digitalCollected, 800);
  assert.equal(summary.creditSales, 100);
  assert.equal(summary.expectedCashInDrawer, 1200);
  assert.equal(summary.byChannel.find((c) => c.channel === 'KHALTI')?.amount, 500);
  assert.equal(summary.byChannel.find((c) => c.channel === 'FONEPAY_QR')?.amount, 300);
});

test('canAccessNav restricts CASHIER to POS, Invoices, and Encyclopedia', () => {
  assert.equal(canAccessNav('CASHIER', 'pos'), true);
  assert.equal(canAccessNav('CASHIER', 'invoices'), true);
  assert.equal(canAccessNav('CASHIER', 'architecture'), true);
  assert.equal(canAccessNav('CASHIER', 'overview'), false);
  assert.equal(canAccessNav('CASHIER', 'reports'), false);
  assert.equal(canAccessNav('CASHIER', 'compliance'), false);
  assert.equal(canAccessNav('CASHIER', 'udharo'), false);
  assert.equal(canAccessNav('CASHIER', 'purchases'), false);

  assert.equal(canAccessNav('ACCOUNTANT', 'reports'), true);
  assert.equal(canAccessNav('ACCOUNTANT', 'purchases'), true);
  assert.equal(canAccessNav('OWNER', 'compliance'), true);
  assert.equal(canAccessNav(null, 'overview'), true);
});
