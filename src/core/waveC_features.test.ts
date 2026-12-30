import assert from 'node:assert/strict';
import test from 'node:test';
import { createRecurringTemplate, postRecurringTemplate } from './automationEngine';
import { computePartyStatement, computeTrialBalance } from './doubleEntry';
import {
  buildInventoryValuationCsv,
  buildInventoryValuationXlsx,
  computeInventoryMethodValuation,
} from './inventoryValuation';
import { addParty, createFreshBusinessLedger } from './irdEngine';
import { sanitizePrintHtmlFragment } from './printEngine';

test('FIFO, LIFO, and WAC inventory valuation produce exact layer costs and spreads', () => {
  const base = createFreshBusinessLedger({
    legalName: 'Everest Traders Pvt. Ltd.',
    panVatNo: '601234567',
    operatorName: 'Sita Sharma',
    phone: '9800000000',
    address: 'Putalisadak, Kathmandu',
    activeDateAd: '2026-08-01',
  });

  // 10 units @ 100 = 1000, then 10 units @ 150 = 1500, sell 12 units -> 8 left
  // FIFO remaining: 8 @ 150 = 1200, COGS = 10*100 + 2*150 = 1300
  // LIFO remaining: 8 @ 100 = 800,  COGS = 10*150 + 2*100 = 1700
  // WAC avg = 125 -> remaining 8 @ 125 = 1000
  const state = {
    ...base,
    inventory: [
      {
        id: 'sku_rice',
        sku: 'RICE-25',
        name: 'Basmati Rice 25kg',
        unit: 'Bag',
        stockQty: 8,
        reorderLevel: 5,
        weightedAvgCost: 125,
        sellingPrice: 110, // intentionally below WAC to verify NRV alert
        isVatExempt: true,
      },
    ],
    stockMovements: [
      {
        id: 'mv_1',
        dateAd: '2026-08-01',
        dateBs: '2083-04-16',
        itemId: 'sku_rice',
        sku: 'RICE-25',
        itemName: 'Basmati Rice 25kg',
        movementType: 'PURCHASE_IN' as const,
        qtyDelta: 10,
        unitCost: 100,
        totalCost: 1000,
        referenceNo: 'PB-001',
      },
      {
        id: 'mv_2',
        dateAd: '2026-08-05',
        dateBs: '2083-04-20',
        itemId: 'sku_rice',
        sku: 'RICE-25',
        itemName: 'Basmati Rice 25kg',
        movementType: 'PURCHASE_IN' as const,
        qtyDelta: 10,
        unitCost: 150,
        totalCost: 1500,
        referenceNo: 'PB-002',
      },
      {
        id: 'mv_3',
        dateAd: '2026-08-10',
        dateBs: '2083-04-25',
        itemId: 'sku_rice',
        sku: 'RICE-25',
        itemName: 'Basmati Rice 25kg',
        movementType: 'SALE_OUT' as const,
        qtyDelta: -12,
        unitCost: 125,
        totalCost: 1500,
        referenceNo: 'TI-001',
      },
    ],
  };

  const report = computeInventoryMethodValuation(state);
  assert.equal(report.skuCount, 1);
  assert.equal(report.totalUnits, 8);
  assert.equal(report.totalFifoValue, 1200);
  assert.equal(report.totalLifoValue, 800);
  assert.equal(report.totalWacValue, 1000);
  assert.equal(report.totalFifoCogs, 1300);
  assert.equal(report.totalLifoCogs, 1700);
  assert.equal(report.fifoVsLifoSpread, 400);
  assert.equal(report.nrvAlertCount, 1);

  const csv = buildInventoryValuationCsv(report);
  assert.ok(csv.includes('RICE-25'));
  assert.ok(csv.includes('1200.00'));
  assert.ok(csv.includes('800.00'));

  const xlsx = buildInventoryValuationXlsx(report, 'Everest Traders', '2083/84');
  assert.equal(xlsx[0], 0x50); // 'P' ZIP signature
  assert.equal(xlsx[1], 0x4b); // 'K' ZIP signature
});

test('Recurring expense wizard template posts balanced rent + 10% TDS double-entry voucher', () => {
  let state = createFreshBusinessLedger({
    legalName: 'Koshi Mart',
    panVatNo: '609876543',
    operatorName: 'Ram Thapa',
    phone: '9800000002',
    address: 'Biratnagar',
    activeDateAd: '2026-08-01',
  });

  const reg = addParty(state, {
    name: 'Biratnagar Property Trust',
    role: 'SUPPLIER',
    panVatNo: '301122334',
    phone: '9800000001',
    address: 'Main Road, Biratnagar',
    isVatRegistered: false,
    creditLimitNpr: 0,
  });
  state = reg.state;

  const created = createRecurringTemplate(state, {
    name: 'Monthly Shop Rent',
    kind: 'PURCHASE_TDS',
    cadence: 'MONTHLY',
    dayOfMonth: 1,
    enabled: true,
    autoRemind: true,
    nextDueDateAd: '2026-08-01',
    partyId: reg.party.id,
    expenseAccountCode: '5030',
    baseAmount: 25000,
    vatApplicable: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAYABLE',
  });

  const posted = postRecurringTemplate(created.state, created.template.id);
  const tb = computeTrialBalance(posted.state.accounts, posted.state.journalEntries);
  assert.equal(tb.isBalanced, true);
  assert.equal(posted.state.purchases.length, 1);
  assert.equal(posted.state.purchases[0]?.tdsAmount, 2500);
  assert.equal(posted.state.purchases[0]?.netPayable, 22500);
  assert.equal(posted.state.recurringTemplates?.[0]?.lastPostedRef, posted.refNo);
});

test('Udharo party statement engine returns rows and print sanitizer strips active payloads', () => {
  let state = createFreshBusinessLedger({
    legalName: 'Nepal Supplies',
    panVatNo: '602223334',
    operatorName: 'Hari Gurung',
    phone: '9841000001',
    address: 'Pokhara',
    activeDateAd: '2026-08-01',
  });
  const reg = addParty(state, {
    name: 'Lakeside Cafe <script>alert(1)</script>',
    role: 'CUSTOMER',
    panVatNo: '305556667',
    phone: '9841000000',
    address: 'Lakeside, Pokhara',
    isVatRegistered: true,
    creditLimitNpr: 50000,
  });
  state = reg.state;

  const rows = computePartyStatement(reg.party.id, state);
  assert.deepEqual(rows, []);

  const sanitized = sanitizePrintHtmlFragment(
    `<h2>${reg.party.name}</h2><img src="x" onerror="alert(2)">`
  );
  assert.ok(!sanitized.toLowerCase().includes('<script'));
  assert.ok(!sanitized.toLowerCase().includes('onerror'));
});
