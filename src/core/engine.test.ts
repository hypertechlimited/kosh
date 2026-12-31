import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adToBs,
  bsToAd,
  formatBsForCbms,
  formatFyForCbms,
  formatNpr,
  getNepalFiscalYearFromBs,
  getTdsDueDateBs,
} from './bikramSambat';
import {
  buildAnnex13Summary,
  calculateTdsBreakdown,
  computeBalanceSheet,
  computeFinancialSummary,
  computePartyBalances,
  computeTrialBalance,
} from './doubleEntry';
import { KOSH_I18N } from './i18n';
import { computeInventoryValuation } from './inventoryEngine';
import {
  addInventorySku,
  applyCbmsAcks,
  buildCbmsPayload,
  buildMaterializedView,
  getInvoicePrintLabel,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  postStockAdjustment,
  recordInvoicePrint,
  recordPurchaseWithTds,
  verifyAuditChain,
} from './irdEngine';
import type { CbmsAck } from './cbmsQueue';
import {
  addFixedAsset,
  calculateNepalSalaryTds2083,
  calculateSchedule2Depreciation,
  postPayrollRecord,
  recordBankRecon,
  runSchedule2Depreciation,
} from './nepalTaxSuite';
import { postManualJournal } from './fiscalClosingEngine';
import { answerOfflineTaxQuery, runDeterministicComplianceAudit } from './offlineComplianceEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('Bikram Sambat AD <-> BS conversion matches official Nepal dates across 2080-2088 BS', () => {
  const newYear = adToBs('2026-04-14');
  assert.equal(newYear.formatted, '2083-01-01');
  assert.equal(newYear.monthName, 'Baisakh');

  const today = adToBs('2026-12-17');
  assert.equal(today.formatted, '2083-09-02');
  assert.equal(today.display, '02 Poush 2083');

  assert.equal(bsToAd('2083-09-02'), '2026-12-17');
  assert.equal(bsToAd('2083-01-01'), '2026-04-14');
  assert.equal(bsToAd('2081-12-31'), '2025-04-13'); // 2081 BS has 31 days in Chaitra

  // Verify 2086 BS horizon round-trip
  const fy2086StartAd = bsToAd('2086-04-01');
  assert.equal(adToBs(fy2086StartAd).formatted, '2086-04-01');
  assert.equal(getNepalFiscalYearFromBs('2086-04-01'), '2086/87');
  assert.equal(formatBsForCbms('2083-09-02'), '2083.09.02');
  assert.equal(formatFyForCbms('2083/84'), '2083.084');
});

test('Nepal Fiscal Year and TDS 25th deadline follow Shrawan-Ashadh boundary', () => {
  assert.equal(getNepalFiscalYearFromBs('2083-03-32'), '2082/83');
  assert.equal(getNepalFiscalYearFromBs('2083-04-01'), '2083/84');
  assert.equal(getTdsDueDateBs('2083-08-24'), '2083-09-25');
  assert.equal(getTdsDueDateBs('2083-12-15'), '2084-01-25');
});

test('South Asian NPR formatting groups thousands, lakhs, and crores', () => {
  assert.equal(formatNpr(123456.78), 'NPR 1,23,456.78');
  assert.equal(formatNpr(10000000), 'NPR 1,00,00,000.00');
  assert.equal(formatNpr(-5400), '-NPR 5,400.00');
});

test('Seeded ledger maintains balanced Trial Balance, Balance Sheet equality, GL 1300 parity, and Audit Chain', () => {
  const state = createInitialKoshState();
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true);
  assert.equal(tb.totalDebit, tb.totalCredit);

  const bs = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  assert.equal(bs.isBalanced, true);
  assert.equal(bs.totalAssets, bs.totalLiabilitiesAndEquity);

  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const val = computeInventoryValuation(state.inventory);
  assert.ok(Math.abs(val.totalAssetValue - summary.inventoryGlBalance) < 0.02);

  const chainCheck = verifyAuditChain(state.auditLogs);
  assert.equal(chainCheck.valid, true);
  assert.equal(chainCheck.checkedCount, state.auditLogs.length);
});

test('Multi-UoM sale, Landed Cost, Exact CN Cost Restoration, and GL 1300 parity', () => {
  let state = createInitialKoshState();
  const teaBefore = state.inventory.find((i) => i.id === 'sku_tea_01')!;
  const stockBefore = teaBefore.stockQty; // 20 Boxes (1 Carton = 10 Boxes)

  // Purchase 2 Cartons (= 20 Boxes) for 40,000 + Landed Freight 4,000 = 44,000
  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-17',
    partyId: 'p_pokhara_agro',
    supplierInvoiceNo: 'TEA-IMP-83',
    expenseAccountCode: '1300',
    inventoryItemId: 'sku_tea_01',
    inventoryQty: 2,
    purchaseUnit: 'Carton',
    landedCostAmount: 4000,
    baseAmount: 40000,
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
  }).state;

  const teaAfterPurchase = state.inventory.find((i) => i.id === 'sku_tea_01')!;
  assert.equal(teaAfterPurchase.stockQty, stockBefore + 20);
  const expectedAvg = (stockBefore * teaBefore.weightedAvgCost + 44000) / (stockBefore + 20);
  assert.ok(Math.abs(teaAfterPurchase.weightedAvgCost - expectedAvg) < 0.01);

  // Sell 1 Carton (= 10 Boxes) at NPR 24,000/Carton
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    paymentMode: 'CASH',
    isOnline: true,
    timestampIso: '2026-12-17T11:00:00.000Z',
    lines: [
      {
        itemId: 'sku_tea_01',
        itemCode: 'TEA-01',
        description: teaAfterPurchase.name,
        unit: 'Carton',
        quantity: 1,
        unitPrice: teaAfterPurchase.sellingPrice * 10,
      },
    ],
  });
  state = sale.state;
  const expectedCogs = Math.round(10 * expectedAvg * 100) / 100;
  assert.equal(sale.invoice.lines[0].baseQuantity, 10);
  assert.equal(sale.invoice.cogsAmount, expectedCogs);
  assert.equal(state.inventory.find((i) => i.id === 'sku_tea_01')?.stockQty, stockBefore + 10);

  // Partial Credit Note: return 0.5 Carton (= 5 Boxes) -> invoice becomes PARTIALLY_REVERSED
  const cn1 = issueCreditNote(state, {
    originalInvoiceId: sale.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Returned 5 boxes (half carton)',
    returnQuantities: { [sale.invoice.lines[0].id]: 0.5 },
    isOnline: true,
    timestampIso: '2026-12-17T11:30:00.000Z',
  });
  state = cn1.state;
  assert.equal(state.invoices.find((i) => i.id === sale.invoice.id)?.status, 'PARTIALLY_REVERSED');
  assert.equal(cn1.creditNote.isPartial, true);
  assert.equal(cn1.creditNote.cogsReversed, Math.round(expectedCogs * 0.5 * 100) / 100);
  assert.equal(state.inventory.find((i) => i.id === 'sku_tea_01')?.stockQty, stockBefore + 15);

  // Remaining 0.5 Carton returned -> invoice becomes REVERSED
  const cn2 = issueCreditNote(state, {
    originalInvoiceId: sale.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Remaining half carton returned',
    returnQuantities: { [sale.invoice.lines[0].id]: 0.5 },
    isOnline: true,
    timestampIso: '2026-12-17T11:45:00.000Z',
  });
  state = cn2.state;
  assert.equal(state.invoices.find((i) => i.id === sale.invoice.id)?.status, 'REVERSED');
  assert.equal(state.inventory.find((i) => i.id === 'sku_tea_01')?.stockQty, stockBefore + 20);

  // Verify GL 1300 === Inventory Valuation & Balance Sheet matches
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const val = computeInventoryValuation(state.inventory);
  assert.ok(Math.abs(val.totalAssetValue - summary.inventoryGlBalance) < 0.02);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
});

test('FEFO blocks selling expired batches and Stock Adjustment writes them off cleanly', () => {
  let state = createInitialKoshState();
  const added = addInventorySku(state, {
    sku: 'YOG-01',
    name: 'Fresh Curd 1L',
    unit: 'Cup',
    reorderLevel: 5,
    sellingPrice: 180,
    isVatExempt: true,
  });
  state = added.state;

  // Add an already-expired batch (5 cups) + fresh batch (5 cups)
  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-10',
    partyId: 'p_pokhara_agro',
    supplierInvoiceNo: 'EXP-LOT-1',
    expenseAccountCode: '1300',
    inventoryItemId: added.item.id,
    inventoryQty: 5,
    baseAmount: 500,
    hasVatInvoice: false,
    tdsCategory: 'NONE',
    paymentStatus: 'PAID',
    batchNo: 'LOT-OLD',
    expiryDateAd: '2026-12-15',
  }).state;

  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-16',
    partyId: 'p_pokhara_agro',
    supplierInvoiceNo: 'FRESH-LOT-2',
    expenseAccountCode: '1300',
    inventoryItemId: added.item.id,
    inventoryQty: 5,
    baseAmount: 500,
    hasVatInvoice: false,
    tdsCategory: 'NONE',
    paymentStatus: 'PAID',
    batchNo: 'LOT-FRESH',
    expiryDateAd: '2027-01-20',
  }).state;

  // Total stockQty is 10, but only 5 are non-expired -> selling 6 must be blocked!
  assert.throws(() => {
    issueTaxInvoice(state, {
      dateAd: '2026-12-17',
      partyId: 'p_walkin',
      paymentMode: 'CASH',
      lines: [
        { itemId: added.item.id, itemCode: 'YOG-01', description: 'Fresh Curd 1L', unit: 'Cup', quantity: 6, unitPrice: 180, isVatExempt: true },
      ],
    });
  }, /non-expired/);

  // Write off the 5 expired cups via Stock Adjustment
  state = postStockAdjustment(state, {
    itemId: added.item.id,
    direction: 'ADJUSTMENT_OUT',
    qty: 5,
    batchNo: 'LOT-OLD',
    dateAd: '2026-12-17',
    reasonDetail: 'Expired dairy lot write-off',
  }).state;

  assert.equal(state.inventory.find((i) => i.id === added.item.id)?.stockQty, 5);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
});

test('Purchase Debit Note reverses Input VAT, Supplier Payable, Stock, and Annex 13 totals', () => {
  let state = createInitialKoshState();
  const pur = recordPurchaseWithTds(state, {
    dateAd: '2026-12-17',
    partyId: 'p_pokhara_agro',
    supplierInvoiceNo: 'PAD-SUGAR-99',
    expenseAccountCode: '1300',
    inventoryItemId: 'sku_sugar_50',
    inventoryQty: 10,
    baseAmount: 35000,
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
  });
  state = pur.state;

  const balancesBefore = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes
  ).find((b) => b.party.id === 'p_pokhara_agro')!.payableBalance;

  const dn = issuePurchaseDebitNote(state, {
    originalPurchaseId: pur.purchase.id,
    dateAd: '2026-12-17',
    returnBaseAmount: 7000,
    inventoryQtyReturned: 2,
    reasonDetail: '2 torn sacks returned to Pokhara Agro',
  });
  state = dn.state;

  assert.equal(dn.debitNote.vatAmount, 910);
  assert.equal(dn.debitNote.totalAmount, 7910);

  const balancesAfter = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes
  ).find((b) => b.party.id === 'p_pokhara_agro')!.payableBalance;

  assert.equal(Math.round((balancesBefore - balancesAfter) * 100) / 100, 7910);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
});

test('FY 2083/84 Payroll Salary TDS, Schedule 2 Fixed Asset Depreciation, Bank Recon, and CBMS JSON work deterministically', () => {
  let state = createInitialKoshState();

  // Single SSF vs Non-SSF 1% waiver
  const ssfCalc = calculateNepalSalaryTds2083({
    annualGrossSalary: 600000,
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: false,
    annualRetirementContribution: 120000,
  });
  assert.equal(ssfCalc.sstOrFirstSlabTax, 0);
  assert.equal(ssfCalc.netAnnualTax, 0);

  // Female resident rebate (10%) + Life insurance cap (40,000)
  const femaleCalc = calculateNepalSalaryTds2083({
    annualGrossSalary: 940000,
    isMarriedCouple: false,
    isSsfEnrolled: false,
    isFemaleResident: true,
    annualRetirementContribution: 100000,
    annualLifeInsurancePremium: 60000, // capped at 40,000
  });
  assert.equal(femaleCalc.lifeInsuranceDeduction, 40000);
  assert.equal(femaleCalc.taxableIncome, 800000);
  // 5L @ 1% = 5000, 2L @ 10% = 20000, 1L @ 20% = 20000 -> 45000 * 0.9 = 40500
  assert.equal(femaleCalc.grossAnnualTax, 45000);
  assert.equal(femaleCalc.femaleRebate, 4500);
  assert.equal(femaleCalc.netAnnualTax, 40500);

  // FY 2083/84 inferred from fiscalYear + Remote Area Category A (50k) + differently-abled (50% of 10L = 5L)
  const fy83AllowanceCalc = calculateNepalSalaryTds2083({
    annualGrossSalary: 1800000,
    fiscalYear: '2083/84',
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: false,
    annualRetirementContribution: 0,
    remoteAreaCategory: 'A',
    isDifferentlyAbled: true,
  });
  assert.equal(fy83AllowanceCalc.taxSlabScheme, 'FY_2083_84_UNIFIED');
  assert.equal(fy83AllowanceCalc.remoteAreaDeduction, 50000);
  assert.equal(fy83AllowanceCalc.disabledExemptionDeduction, 500000);
  assert.equal(fy83AllowanceCalc.taxableIncome, 1250000);
  // First 10L exempt (SSF), next 2.5L @ 10% = 25,000
  assert.equal(fy83AllowanceCalc.netAnnualTax, 25000);

  state = postPayrollRecord(state, {
    dateAd: '2026-12-17',
    employeeName: 'Sita Sharma',
    isMarriedCouple: false,
    isSsfEnrolled: false,
    isFemaleResident: true,
    annualGrossSalary: 940000,
    annualRetirementContribution: 100000,
    annualLifeInsurancePremium: 60000,
  }).state;

  // Schedule 2 asset addition in Magh (2/3 absorption) & depreciation run
  state = addFixedAsset(state, {
    name: 'Laptop Dell Latitude',
    pool: 'B',
    acquiredDateAd: '2027-01-20', // Magh 2083 -> 2/3 absorption
    costBasis: 120000,
  }).state;

  const previewDep = calculateSchedule2Depreciation(state.fixedAssets, '2083/84');
  const laptopRow = previewDep.rows.find((r) => r.asset.name === 'Laptop Dell Latitude')!;
  // 120,000 * (2/3) * 25% = 20,000
  assert.equal(laptopRow.annualDepreciation, 20000);

  state = runSchedule2Depreciation(state, '2027-07-15').state;
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);

  // Bank QR recon with MDR fee
  state = recordBankRecon(state, {
    dateAd: '2026-12-17',
    channel: 'ESEWA',
    referenceId: 'ESW-99402',
    grossSettlement: 10000,
    mdrFee: 150,
  }).state;
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);

  // CBMS JSON format check & Terminal ID prefix
  const t1Inv = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_sagarmatha',
    paymentMode: 'BANK_QR',
    terminalId: 'T1',
    isOnline: true,
    lines: [{ itemCode: 'SVC', description: 'Delivery Charge', unit: 'Trip', quantity: 1, unitPrice: 1000 }],
  });
  assert.match(t1Inv.invoice.billNo, /^T1-INV-2083\/84-/);
  const cbmsJson = buildCbmsPayload(t1Inv.state, { type: 'INVOICE', invoice: t1Inv.invoice });
  assert.equal(cbmsJson.fiscal_year, '2083.084');
  assert.equal(cbmsJson.invoice_date, '2083.09.02');
  assert.equal(cbmsJson.seller_pan, state.company.panVatNo);
  assert.equal(cbmsJson.vat, 130);
});

test('IRD Tax Invoice enforces 13% VAT math, reprint Copy of Original, Credit Note reversal, and CBMS sync', () => {
  let state = createInitialKoshState();

  const created = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_sagarmatha',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: false,
    timestampIso: '2026-12-17T12:00:00.000Z',
    lines: [
      { itemCode: 'ITEM-A', description: 'Custom Service Package', unit: 'Lot', quantity: 10, unitPrice: 2800 },
    ],
  });
  state = created.state;

  assert.equal(created.invoice.taxableAmount, 28000);
  assert.equal(created.invoice.vatAmount, 3640);
  assert.equal(created.invoice.totalAmount, 31640);
  assert.equal(created.invoice.cbmsStatus, 'PENDING_SYNC');

  const p1 = recordInvoicePrint(state, created.invoice.id, '2026-12-17T12:01:00.000Z');
  state = p1.state;
  assert.equal(p1.printLabel, 'ORIGINAL TAX INVOICE');

  const p2 = recordInvoicePrint(state, created.invoice.id, '2026-12-17T12:02:00.000Z');
  state = p2.state;
  assert.equal(p2.printLabel, 'COPY OF ORIGINAL - 1');
  assert.equal(getInvoicePrintLabel(3), 'COPY OF ORIGINAL - 2');

  const cn = issueCreditNote(state, {
    originalInvoiceId: created.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'DAMAGED_GOODS',
    reasonDetail: 'Water damage in transit',
    isOnline: false,
    timestampIso: '2026-12-17T12:05:00.000Z',
  });
  state = cn.state;
  assert.equal(cn.creditNote.vatAmount, 3640);
  assert.equal(state.invoices.find((i) => i.id === created.invoice.id)?.status, 'REVERSED');

  const acks: CbmsAck[] = [
    ...state.invoices
      .filter((i) => i.cbmsStatus === 'PENDING_SYNC')
      .map((i) => ({ docType: 'INVOICE' as const, docNo: i.billNo, ackId: `ACK-${i.billNo}`, syncedAtIso: '2026-12-17T12:10:00.000Z' })),
    ...state.creditNotes
      .filter((c) => c.cbmsStatus === 'PENDING_SYNC')
      .map((c) => ({ docType: 'CREDIT_NOTE' as const, docNo: c.creditNoteNo, ackId: `ACK-${c.creditNoteNo}`, syncedAtIso: '2026-12-17T12:10:00.000Z' })),
  ];
  const synced = applyCbmsAcks(state, acks, '2026-12-17T12:10:00.000Z');
  state = synced.state;
  assert.ok(synced.appliedCount >= 2);
  assert.equal(state.invoices.every((i) => i.cbmsStatus === 'SYNCED'), true);
  assert.equal(state.creditNotes.every((c) => c.cbmsStatus === 'SYNCED'), true);

  const mv = buildMaterializedView(state.invoices, state.creditNotes);
  assert.ok(mv.some((r) => r.billNo === created.invoice.billNo && !r.isActive));
  assert.ok(mv.some((r) => r.billNo === cn.creditNote.creditNoteNo && r.totalAmount === -31640));

  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
});

test('Tampering an audit log entry breaks SHA-256 verification', () => {
  const state = createInitialKoshState();
  const tamperedPayload = state.auditLogs.map((log, idx) =>
    idx === 2 ? { ...log, payloadSnapshot: '{"tampered":true}' } : log
  );
  const check = verifyAuditChain(tamperedPayload);
  assert.equal(check.valid, false);
  assert.equal(check.brokenAtSeq, 3);
});

test('Nepal TDS calculation excludes 13% VAT before computing withholding tax', () => {
  const serviceVat = calculateTdsBreakdown({
    baseAmount: 100000,
    hasVatInvoice: true,
    tdsCategory: 'SERVICE_VAT_1_5',
  });
  assert.equal(serviceVat.vatAmount, 13000);
  assert.equal(serviceVat.grossAmount, 113000);
  assert.equal(serviceVat.tdsAmount, 1500);
  assert.equal(serviceVat.netPayable, 111500);

  const rent = calculateTdsBreakdown({
    baseAmount: 50000,
    hasVatInvoice: false,
    tdsCategory: 'RENT_10',
  });
  assert.equal(rent.tdsAmount, 5000);
  assert.equal(rent.netPayable, 45000);
});

test('Offline deterministic compliance audit and query engine work without network', () => {
  const state = createInitialKoshState();
  const audit = runDeterministicComplianceAudit(state);
  assert.equal(audit.overallReady, true);
  assert.equal(audit.checks.length, 6);

  const vatAns = answerOfflineTaxQuery('Review my VAT Maskebari position', state);
  assert.match(vatAns, /VAT Maskebari Deterministic Summary/);

  const tdsAns = answerOfflineTaxQuery('What is my TDS liability?', state);
  assert.match(tdsAns, /Income Tax Act 2058/);

  assert.ok(KOSH_I18N.ne.nav.overview.length > 0);
  assert.ok(KOSH_I18N.en.nav.pos.length > 0);
});

test('Purchase with TDS, Udharo balances, Financial Summary, and Annex 13 aggregate accurately', () => {
  let state = createInitialKoshState();
  const beforeSummary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);

  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-17',
    partyId: 'p_ktm_plaza',
    supplierInvoiceNo: 'RENT-POUSH-83',
    expenseAccountCode: '5020',
    baseAmount: 40000,
    hasVatInvoice: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAYABLE',
    timestampIso: '2026-12-17T13:00:00.000Z',
  }).state;

  const afterSummary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  assert.equal(afterSummary.tdsPayable - beforeSummary.tdsPayable, 4000);

  const balances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes
  );
  const plaza = balances.find((b) => b.party.id === 'p_ktm_plaza');
  assert.equal(plaza?.payableBalance, 36000);

  const annex13 = buildAnnex13Summary(
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.debitNotes
  );
  assert.ok(annex13.length >= 4);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
});

test('Manual double-entry journal voucher enforces balance, updates accounts, and blocks unbalanced lines', () => {
  let state = createInitialKoshState();

  assert.throws(() => {
    postManualJournal(state, {
      dateAd: '2026-12-17',
      narration: 'Unbalanced entry',
      lines: [
        { accountCode: '1020', debit: 5000, credit: 0 },
        { accountCode: '1010', debit: 0, credit: 4500 },
      ],
    });
  }, /Unbalanced double-entry journal/);

  const res = postManualJournal(state, {
    dateAd: '2026-12-17',
    narration: 'Owner personal drawings from bank',
    lines: [
      { accountCode: '3030', debit: 15000, credit: 0 },
      { accountCode: '1020', debit: 0, credit: 15000 },
    ],
    timestampIso: '2026-12-17T14:00:00.000Z',
  });
  state = res.state;

  assert.equal(res.journal.sourceType, 'MANUAL_JOURNAL');
  assert.match(res.journal.voucherNo, /^JV-2083\/84-/);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});
