import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRecurringTemplate,
  getDueRecurringTemplates,
  getUpcomingRecurringTemplates,
  postRecurringTemplate,
  runAutoPostRecurringTemplates,
} from './automationEngine';
import { computeTrialBalance } from './doubleEntry';
import {
  addGodown,
  addInventorySku,
  addParty,
  createFreshBusinessLedger,
  dispatchStockTransferVoucher,
  issueTaxInvoice,
  recordPurchaseWithTds,
  verifyAuditChain,
} from './irdEngine';
import { getLowStockReorderAlerts } from './lowStockReorder';
import {
  DEFAULT_POS_HOTKEYS,
  eventToHotkeyBinding,
  matchesPosHotkey,
  normalizeHotkeyBinding,
  resolvePosHotkeys,
  validatePosHotkeys,
} from './posHotkeys';

function makeBaseLedger() {
  const fresh = createFreshBusinessLedger({
    legalName: 'Kosh Test Traders Pvt. Ltd.',
    panVatNo: '601234567',
    address: 'New Road, Kathmandu',
    phone: '9800000000',
    operatorName: 'Owner',
    activeDateAd: '2026-04-20',
    openingCash: 50000,
    openingBank: 250000,
  });
  const cust = addParty(fresh, {
    name: 'Everest Retail Mart',
    role: 'CUSTOMER',
    panVatNo: '609876543',
    isVatRegistered: true,
    phone: '9811111111',
    address: 'Lalitpur',
    creditLimitNpr: 500000,
  });
  const sup = addParty(cust.state, {
    name: 'Nepal Wholesale House',
    role: 'SUPPLIER',
    panVatNo: '605551112',
    isVatRegistered: true,
    phone: '9822222222',
    address: 'Birgunj',
    creditLimitNpr: 0,
  });
  return {
    state: sup.state,
    customerId: cust.party.id,
    supplierId: sup.party.id,
  };
}

test('Wave F: POS hotkeys validate defaults, detect conflicts, and match custom keys', () => {
  assert.equal(validatePosHotkeys(DEFAULT_POS_HOTKEYS).valid, true);
  const conflict = validatePosHotkeys({
    ...DEFAULT_POS_HOTKEYS,
    tenderCash: 'F2',
  });
  assert.equal(conflict.valid, false);
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(conflict.conflicts[0]!.binding, 'F2');

  assert.equal(normalizeHotkeyBinding('alt+k'), 'Alt+K');
  assert.equal(normalizeHotkeyBinding('f4'), 'F4');
  assert.equal(matchesPosHotkey({ key: 'F2' }, DEFAULT_POS_HOTKEYS.focusLookup), true);
  assert.equal(matchesPosHotkey({ key: 'c', altKey: true }, DEFAULT_POS_HOTKEYS.tenderCash), true);
  assert.equal(matchesPosHotkey({ key: '+', shiftKey: true }, DEFAULT_POS_HOTKEYS.qtyIncrement), true);
  assert.equal(matchesPosHotkey({ key: '-' }, DEFAULT_POS_HOTKEYS.qtyDecrement), true);
  assert.equal(eventToHotkeyBinding({ key: 'k', altKey: true }), 'Alt+K');

  const custom = resolvePosHotkeys({ tenderCash: 'F4' });
  assert.equal(custom.tenderCash, 'F4');
  assert.equal(custom.completeBill, 'F8');
});

test('Wave F: Recurring billing auto-posts due subscription invoice, rent TDS, and journal idempotently', () => {
  let { state, customerId, supplierId } = makeBaseLedger();

  const invTpl = createRecurringTemplate(state, {
    name: 'Monthly Software Retainer',
    kind: 'TAX_INVOICE',
    cadence: 'MONTHLY',
    enabled: true,
    autoRemind: true,
    autoPostOnOpen: true,
    nextDueDateAd: '2026-04-20',
    partyId: customerId,
    paymentMode: 'UDHARO_CREDIT',
    invoiceLines: [
      {
        description: 'Monthly Maintenance Fee',
        unit: 'Month',
        quantity: 1,
        unitPrice: 20000,
        isVatExempt: false,
      },
    ],
  });
  state = invTpl.state;

  const rentTpl = createRecurringTemplate(state, {
    name: 'Monthly Shop Rent',
    kind: 'PURCHASE_TDS',
    cadence: 'MONTHLY',
    enabled: true,
    autoRemind: true,
    autoPostOnOpen: true,
    nextDueDateAd: '2026-04-20',
    partyId: supplierId,
    expenseAccountCode: '5030',
    baseAmount: 30000,
    vatApplicable: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAYABLE',
  });
  state = rentTpl.state;

  const futureTpl = createRecurringTemplate(state, {
    name: 'Future Quarterly Audit Accrual',
    kind: 'MANUAL_JOURNAL',
    cadence: 'QUARTERLY',
    enabled: true,
    autoRemind: true,
    autoPostOnOpen: false,
    nextDueDateAd: '2026-07-01',
    journalNarration: 'Audit accrual',
    journalLines: [
      { accountCode: '5030', debit: 10000, credit: 0 },
      { accountCode: '2010', debit: 0, credit: 10000 },
    ],
  });
  state = futureTpl.state;

  assert.equal(getDueRecurringTemplates(state, '2026-04-20').length, 2);
  assert.equal(getUpcomingRecurringTemplates(state, '2026-04-20').length, 1);

  const autoRun = runAutoPostRecurringTemplates(state, { asOfDateAd: '2026-04-20' });
  assert.deepEqual(autoRun.errors, []);
  assert.equal(autoRun.posted.length, 2);
  state = autoRun.state;

  const repeatRun = runAutoPostRecurringTemplates(state, { asOfDateAd: '2026-04-20' });
  assert.equal(repeatRun.posted.length, 0);

  const futurePost = postRecurringTemplate(state, futureTpl.template.id, { asOfDateAd: '2026-07-01' });
  assert.ok(futurePost.refNo);
  state = futurePost.state;

  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});

test('Wave F: Low-stock multi-branch reorder alerts link last supplier and preserve GL balance', () => {
  let { state, supplierId, customerId } = makeBaseLedger();
  const g2 = addGodown(state, { name: 'Pokhara Branch', kind: 'BRANCH_DEPOT' });
  state = g2.state;

  const rice = addInventorySku(state, {
    sku: 'RICE-25',
    name: 'Basmati Rice 25kg',
    unit: 'Bag',
    reorderLevel: 10,
    sellingPrice: 3200,
    isVatExempt: true,
    initialCost: 2600,
    initialQty: 6,
  });
  state = rice.state;

  const oil = addInventorySku(state, {
    sku: 'OIL-1L',
    name: 'Mustard Oil 1L',
    unit: 'Bottle',
    reorderLevel: 15,
    sellingPrice: 380,
    isVatExempt: false,
    initialCost: 300,
    initialQty: 0,
  });
  state = oil.state;

  const pur = recordPurchaseWithTds(state, {
    dateAd: '2026-04-20',
    partyId: supplierId,
    supplierInvoiceNo: 'SUP-77',
    expenseAccountCode: '1300',
    baseAmount: 2600 * 2,
    hasVatInvoice: false,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
    inventoryItemId: rice.item.id,
    inventoryQty: 2,
  });
  state = pur.state;

  const mainGodownId = state.godowns?.[0]?.id ?? 'MAIN';
  const stv = dispatchStockTransferVoucher(state, {
    dateAd: '2026-04-20',
    fromGodownId: mainGodownId,
    toGodownId: g2.godown.id,
    instantReceive: true,
    lines: [{ itemId: rice.item.id, qty: 2 }],
  });
  state = stv.state;

  const sale = issueTaxInvoice(state, {
    dateAd: '2026-04-20',
    partyId: customerId,
    paymentMode: 'CASH',
    lines: [
      {
        itemId: rice.item.id,
        itemCode: rice.item.sku,
        description: rice.item.name,
        unit: rice.item.unit,
        quantity: 1,
        unitPrice: rice.item.sellingPrice,
        isVatExempt: true,
      },
    ],
  });
  state = sale.state;

  const alerts = getLowStockReorderAlerts(state);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0]!.item.id, oil.item.id);
  assert.equal(alerts[0]!.severity, 'OUT_OF_STOCK');
  assert.equal(alerts[0]!.suggestedReorderQty, 30);

  const riceAlert = alerts[1]!;
  assert.equal(riceAlert.item.id, rice.item.id);
  assert.equal(riceAlert.severity, 'LOW_STOCK');
  assert.equal(riceAlert.stockQty, 7);
  assert.equal(riceAlert.lastSupplierId, supplierId);
  assert.equal(riceAlert.branches.length, 2);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});
