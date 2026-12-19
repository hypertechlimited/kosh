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
  buildIrdPurchaseVatBook,
  buildIrdSalesVatBook,
  calculateTdsBreakdown,
  computeAccountLedger,
  computeBalanceSheet,
  computeFinancialSummary,
  computeMonthlyVatMaskebari,
  computePartyBalances,
  computePartyStatement,
  computeTrialBalance,
  computeUdharoAging,
} from './doubleEntry';
import { KOSH_I18N, tx } from './i18n';
import { computeInventoryValuation } from './inventoryEngine';
import { parseAndBuildBulkPartyImport, parseAndBuildBulkSkuImport, parseCsvRows } from './csvImport';
import {
  addInventorySku,
  buildCbmsPayload,
  buildMaterializedView,
  cancelQuotation,
  convertQuotationToInvoice,
  createFreshBusinessLedger,
  createQuotation,
  getInvoicePrintLabel,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  markTdsDeposited,
  postStockAdjustment,
  recordInvoicePrint,
  recordPurchaseWithTds,
  applyCbmsAcks,
  updateParty,
  verifyAndPrepareRestore,
  verifyAuditChain,
} from './irdEngine';
import { computeBackupOverdueDays, hydrateCompatibleState } from '../storage/koshStore';
import type { CbmsAck } from './cbmsQueue';
import type { JournalEntry } from './types';
import {
  addFixedAsset,
  calculateNepalSalaryTds2083,
  calculateSchedule2Depreciation,
  depositPayrollStatutory,
  disposeFixedAsset,
  postPayrollRecord,
  reconcileCashDrawer,
  recordBankRecon,
  runSchedule2Depreciation,
} from './nepalTaxSuite';
import {
  closeFiscalYearAndRollover,
  postManualJournal,
  previewFiscalYearClose,
} from './fiscalClosingEngine';
import { buildKoshQrPayload, parseKoshQrPayload } from './koshQr';
import { parseKoshHash, resolveShortLink, SHORT_LINK_REGISTRY } from './navigation';
import { answerOfflineTaxQuery, runDeterministicComplianceAudit } from './offlineComplianceEngine';
import { createInitialKoshState } from './seedData';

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

  const balancesBefore = computePartyBalances(state.parties, state.journalEntries).find((b) => b.party.id === 'p_pokhara_agro')!.payableBalance;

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

  const balancesAfter = computePartyBalances(state.parties, state.journalEntries).find((b) => b.party.id === 'p_pokhara_agro')!.payableBalance;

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

  const balances = computePartyBalances(state.parties, state.journalEntries);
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

test('Fiscal Year closing zeros P&L into Retained Earnings 3020, preserves Balance Sheet, locks old FY, and rolls bill sequence', () => {
  let state = createInitialKoshState();
  const bsBefore = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  const summaryBefore = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);

  const preview = previewFiscalYearClose(state);
  assert.equal(preview.closingFiscalYear, '2083/84');
  assert.equal(preview.nextFiscalYear, '2084/85');
  assert.equal(preview.closingDateBs, '2084-03-32');
  assert.equal(preview.nextOpeningDateBs, '2084-04-01');
  assert.equal(preview.canClose, true);

  // Require explicit acknowledgment when CBMS queue has pending offline invoices
  assert.throws(() => closeFiscalYearAndRollover(state), /pending sync/);

  const closed = closeFiscalYearAndRollover(state, {
    allowPendingCbms: true,
    timestampIso: '2027-07-16T18:00:00.000Z',
  });
  state = closed.state;

  assert.equal(state.company.fiscalYear, '2084/85');
  assert.equal(closed.closedRecord.netProfitTransferred, summaryBefore.netProfit);
  assert.equal(state.closedFiscalYears?.length, 1);

  // Cumulative Income/Expense reset to 0, while Balance Sheet Assets & Total Equity match exactly
  const summaryAfter = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  assert.equal(summaryAfter.netSales, 0);
  assert.equal(summaryAfter.totalExpenses, 0);
  assert.equal(summaryAfter.netProfit, 0);

  const bsAfter = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  assert.equal(bsAfter.isBalanced, true);
  assert.equal(bsAfter.totalAssets, bsBefore.totalAssets);
  assert.equal(bsAfter.totalEquity, bsBefore.totalEquity);

  // Prior FY operational P&L remains queryable excluding closing transfer
  const oldFySummary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases, {
    fiscalYear: '2083/84',
    excludeClosingEntries: true,
  });
  assert.equal(oldFySummary.netProfit, summaryBefore.netProfit);

  // Posting back into closed FY 2083/84 is blocked
  assert.throws(() => {
    postManualJournal(state, {
      dateAd: '2026-12-17',
      narration: 'Backdated adjustment',
      lines: [
        { accountCode: '5050', debit: 1000, credit: 0 },
        { accountCode: '1010', debit: 0, credit: 1000 },
      ],
    });
  }, /Fiscal Year 2083\/84 is closed/);

  // New FY 2084/85 starts invoice numbering at 0001
  const newFyInv = issueTaxInvoice(state, {
    dateAd: state.company.activeDateAd!,
    partyId: 'p_sagarmatha',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: true,
    lines: [
      {
        itemCode: 'SUGAR-50',
        description: 'Sugar 50kg',
        unit: 'Sack',
        quantity: 1,
        unitPrice: 4400,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });
  assert.equal(newFyInv.invoice.billNo, 'INV-2084/85-0001');
  assert.equal(verifyAuditChain(newFyInv.state.auditLogs).valid, true);
});

test('Schedule 2 prevents duplicate FY depreciation, writes off pools under NPR 2,000, and posts asset disposal balancing charge/loss', () => {
  let state = createInitialKoshState();

  // First depreciation run succeeds
  state = runSchedule2Depreciation(state, '2027-07-15').state;
  // Second run in the same FY is blocked
  assert.throws(
    () => runSchedule2Depreciation(state, '2027-07-15'),
    /Schedule 2 depreciation for FY 2083\/84 has already been posted/
  );

  // Add a small asset (< NPR 2,000 residual after depreciation -> written off cleanly)
  const lowAsset = addFixedAsset(state, {
    name: 'Barcode Cable Pack',
    pool: 'B',
    acquiredDateAd: '2026-08-01', // Shrawan 2083 -> 3/3 absorption
    costBasis: 1900,
  });
  state = lowAsset.state;

  const calc = calculateSchedule2Depreciation([lowAsset.asset], '2083/84');
  assert.equal(calc.rows[0].annualDepreciation, 1900);

  // Dispose an existing seeded asset at proceeds > book WDV -> Balancing Charge (4030)
  const firstAsset = state.fixedAssets.find((a) => !a.isDisposed)!;
  const bookWdv = Math.round((firstAsset.costBasis - firstAsset.accumulatedDepreciation) * 100) / 100;
  const disp = disposeFixedAsset(state, {
    assetId: firstAsset.id,
    dateAd: '2026-12-17',
    disposalProceeds: bookWdv + 12500,
    paymentMethod: 'BANK_QR',
    reasonDetail: 'Sold upgraded unit to third party',
  });
  state = disp.state;

  assert.equal(disp.gainOrLoss, 12500);
  assert.equal(state.fixedAssets.find((a) => a.id === firstAsset.id)?.isDisposed, true);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
});

test('Purchase Debit Note reverses proportional undeposited TDS and Deposit Payroll Statutory clears GL 2200 & 2300', () => {
  let state = createInitialKoshState();

  // Purchase with 10% Rent TDS (undeposited): Base 50,000, TDS 5,000, Net Payable 45,000
  const pur = recordPurchaseWithTds(state, {
    dateAd: '2026-12-17',
    partyId: 'p_ktm_plaza',
    supplierInvoiceNo: 'SVC-TDS-500',
    expenseAccountCode: '5030',
    baseAmount: 50000,
    hasVatInvoice: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAYABLE',
  });
  state = pur.state;
  const tdsBefore = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases).tdsPayable;

  // Return 20,000 base via Debit Note -> proportional 10% TDS reversed = 2,000
  const dn = issuePurchaseDebitNote(state, {
    originalPurchaseId: pur.purchase.id,
    dateAd: '2026-12-17',
    returnBaseAmount: 20000,
    reasonDetail: 'Billing overcharge adjusted by debit note',
  });
  state = dn.state;
  assert.equal(dn.debitNote.reversedTdsAmount, 2000);
  const tdsAfterDn = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases).tdsPayable;
  assert.equal(Math.round((tdsBefore - tdsAfterDn) * 100) / 100, 2000);

  // Post payroll with SSF + Salary TDS and then deposit both via statutory challan
  const pay = postPayrollRecord(state, {
    dateAd: '2026-12-17',
    employeeName: 'Bikash Adhikari',
    isMarriedCouple: true,
    isSsfEnrolled: true,
    isFemaleResident: false,
    annualGrossSalary: 1440000,
    annualRetirementContribution: 288000,
    taxSlabScheme: 'FY_2083_84_UNIFIED',
  });
  state = pay.state;
  const beforeDep = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);

  const dep = depositPayrollStatutory(state, {
    payrollId: pay.payroll.id,
    depositType: 'BOTH',
    dateAd: '2026-12-17',
    challanNo: 'IRD-CH-2083',
  });
  state = dep.state;

  const afterDep = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const updatedPayroll = state.payrollRecords.find((p) => p.id === pay.payroll.id)!;
  assert.equal(updatedPayroll.tdsDeposited, true);
  assert.equal(updatedPayroll.ssfDeposited, true);
  assert.equal(Math.round((beforeDep.tdsPayable - afterDep.tdsPayable) * 100) / 100, pay.payroll.monthlySalaryTds);
  assert.equal(
    Math.round((beforeDep.ssfPayable - afterDep.ssfPayable) * 100) / 100,
    Math.round((pay.payroll.monthlyRetirementEmployee + pay.payroll.monthlyRetirementEmployer) * 100) / 100
  );
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
});

test('Udharo credit limit enforcement, party update, aging buckets, and monthly VAT Maskebari operate deterministically', () => {
  let state = createInitialKoshState();

  // Set Sagarmatha credit limit to NPR 5,000 above current balance
  const balances = computePartyBalances(state.parties, state.journalEntries);
  const sagBal = balances.find((b) => b.party.id === 'p_sagarmatha')!.receivableBalance;
  state = updateParty(state, 'p_sagarmatha', { creditLimitNpr: sagBal + 5000 }).state;

  // Hard block mode prevents override
  const hardBlockedState: typeof state = {
    ...state,
    company: { ...state.company, blockOverCreditLimit: true },
  };
  assert.throws(() => {
    issueTaxInvoice(hardBlockedState, {
      dateAd: '2026-12-17',
      partyId: 'p_sagarmatha',
      paymentMode: 'UDHARO_CREDIT',
      allowCreditLimitOverride: true,
      lines: [{ itemCode: 'TEST', description: 'Bulk Stock', unit: 'Lot', quantity: 1, unitPrice: 10000 }],
    });
  }, /Credit limit blocked/);

  // Soft warn mode throws [CREDIT_LIMIT_EXCEEDED] unless explicitly overridden
  assert.throws(() => {
    issueTaxInvoice(state, {
      dateAd: '2026-12-17',
      partyId: 'p_sagarmatha',
      paymentMode: 'UDHARO_CREDIT',
      lines: [{ itemCode: 'TEST', description: 'Bulk Stock', unit: 'Lot', quantity: 1, unitPrice: 10000 }],
    });
  }, /CREDIT_LIMIT_EXCEEDED/);

  // Explicit supervisor override succeeds when hard-block is disabled
  const overridden = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_sagarmatha',
    paymentMode: 'UDHARO_CREDIT',
    allowCreditLimitOverride: true,
    lines: [{ itemCode: 'TEST', description: 'Bulk Stock', unit: 'Lot', quantity: 1, unitPrice: 10000 }],
  });
  state = overridden.state;

  const aging = computeUdharoAging(state, adToBs('2026-12-17').formatted);
  assert.ok(aging.some((r) => r.party.id === 'p_sagarmatha' && r.receivableTotal > 0));

  const maskebari = computeMonthlyVatMaskebari(state, '2083/84', '2083-09');
  assert.ok(maskebari.netTaxableSales > 0);
  assert.equal(Math.round(maskebari.netTaxableSales * 0.13 * 100) / 100, maskebari.netOutputVat);
});

test('Fresh Business Ledger, Verified JSON Restore integrity rejection, and Encyclopedia short links work cleanly', () => {
  const fresh = createFreshBusinessLedger({
    legalName: 'Everest Traders Pvt. Ltd.',
    panVatNo: '601234567',
    address: 'Pokhara-8, Kaski',
    phone: '061-555123',
    operatorName: 'Ramesh Gurung',
    activeDateAd: '2026-12-17',
    openingCash: 25000,
    openingBank: 100000,
  });

  assert.equal(fresh.company.fiscalYear, '2083/84');
  assert.equal(fresh.invoices.length, 0);
  assert.equal(computeTrialBalance(fresh.accounts, fresh.journalEntries).isBalanced, true);
  assert.equal(verifyAuditChain(fresh.auditLogs).valid, true);

  const validJson = JSON.stringify(fresh);
  const verified = verifyAndPrepareRestore(validJson);
  assert.equal(verified.valid, true);
  assert.equal(verified.summary?.companyName, 'Everest Traders Pvt. Ltd.');

  // Tamper audit log payloadSnapshot -> restore must reject via SHA-256 verification
  const tamperedObj = {
    ...fresh,
    auditLogs: fresh.auditLogs.map((l, idx) =>
      idx === 0 ? { ...l, payloadSnapshot: '{"tampered":true}' } : l
    ),
  };
  const rejected = verifyAndPrepareRestore(JSON.stringify(tamperedObj));
  assert.equal(rejected.valid, false);
  assert.match(rejected.error ?? '', /SHA-256/);

  // Navigation short-link registry integrity
  const posIntent = parseKoshHash('#go/pos-sale');
  assert.equal(posIntent?.section, 'pos');
  assert.equal(posIntent?.subTab, 'pos');
  assert.equal(posIntent?.focusId, 'pos-cart-card');

  const guideIntent = parseKoshHash('#guide/safety');
  assert.equal(guideIntent?.section, 'architecture');
  assert.equal(guideIntent?.guideTopic, 'safety');

  assert.equal(resolveShortLink('backup-restore').focusId, 'backup-restore-card');
  assert.ok(Object.keys(SHORT_LINK_REGISTRY).length >= 18);
});

test('Hardened guards: net TDS deposit after Debit Note, opening SKU GL 1300 parity, duplicate blockers, and cash drawer recon', () => {
  let state = createInitialKoshState();

  // 1. Opening SKU with initialQty & initialCost maintains GL 1300 === Inventory Valuation
  const skuRes = addInventorySku(state, {
    sku: 'OIL-5L',
    name: 'Mustard Oil 5L Jar',
    unit: 'Jar',
    reorderLevel: 5,
    sellingPrice: 1450,
    isVatExempt: false,
    initialQty: 10,
    initialCost: 1100,
  });
  state = skuRes.state;
  const valAfterSku = computeInventoryValuation(state.inventory);
  const sumAfterSku = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  assert.ok(Math.abs(valAfterSku.totalAssetValue - sumAfterSku.inventoryGlBalance) < 0.02);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);

  // 2. Duplicate supplier invoice in same FY is blocked
  const pur = recordPurchaseWithTds(state, {
    dateAd: '2026-12-17',
    partyId: 'p_ktm_plaza',
    supplierInvoiceNo: 'DUP-INV-77',
    expenseAccountCode: '5020',
    baseAmount: 50000,
    hasVatInvoice: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAYABLE',
  });
  state = pur.state;
  assert.throws(() => {
    recordPurchaseWithTds(state, {
      dateAd: '2026-12-17',
      partyId: 'p_ktm_plaza',
      supplierInvoiceNo: 'dup-inv-77',
      expenseAccountCode: '5020',
      baseAmount: 50000,
      hasVatInvoice: false,
      tdsCategory: 'RENT_10',
      paymentStatus: 'PAYABLE',
    });
  }, /Duplicate supplier invoice/);

  // 3. Partial Purchase Debit Note reverses 2,000 TDS -> markTdsDeposited deposits exact net 3,000 TDS
  const tdsBefore = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases).tdsPayable;
  state = issuePurchaseDebitNote(state, {
    originalPurchaseId: pur.purchase.id,
    dateAd: '2026-12-17',
    returnBaseAmount: 20000,
    reasonDetail: 'Partial rent credit',
  }).state;
  state = markTdsDeposited(state, pur.purchase.id, '2026-12-17');
  const tdsAfterDeposit = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases).tdsPayable;
  assert.equal(Math.round((tdsBefore - tdsAfterDeposit) * 100) / 100, 5000);

  // 4. Credit Note earlier than original invoice date is blocked
  const inv = state.invoices[0];
  assert.throws(() => {
    issueCreditNote(state, {
      originalInvoiceId: inv.id,
      dateAd: '2026-01-01',
      reasonCode: 'BILLING_ERROR',
      reasonDetail: 'Backdated attempt',
    });
  }, /cannot be earlier/);

  // 5. Duplicate Bank Recon reference is blocked
  state = recordBankRecon(state, {
    dateAd: '2026-12-17',
    channel: 'CONNECTIPS',
    referenceId: 'CIPS-9090',
    grossSettlement: 5000,
    mdrFee: 10,
  }).state;
  assert.throws(() => {
    recordBankRecon(state, {
      dateAd: '2026-12-17',
      channel: 'CONNECTIPS',
      referenceId: 'cips-9090',
      grossSettlement: 5000,
      mdrFee: 10,
    });
  }, /Duplicate reconciliation/);

  // 6. Cash Drawer Reconciliation posts variance + bank deposit cleanly
  const glCashBefore = computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance;
  const counted = Math.max(0, Math.round((glCashBefore - 150) * 100) / 100);
  const deposit = counted >= 5000 ? 5000 : 0;
  const cashRecon = reconcileCashDrawer(state, {
    dateAd: '2026-12-17',
    physicalCashCount: counted,
    depositToBankAmount: deposit,
    note: 'Closing shift count & bank drop',
  });
  state = cashRecon.state;
  assert.equal(cashRecon.variance, -150);
  const glCashAfter = computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance;
  assert.equal(Math.round(glCashAfter * 100) / 100, cashRecon.closingCashInHand);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});

test('Proforma Quotation does not post GL/stock until 1-click conversion into Tax Invoice', () => {
  let state = createInitialKoshState();
  const invCountBefore = state.invoices.length;
  const jvCountBefore = state.journalEntries.length;
  const teaBefore = state.inventory.find((i) => i.id === 'sku_tea_01')!.stockQty;

  const qtRes = createQuotation(state, {
    dateAd: '2026-12-17',
    validUntilAd: '2026-12-27',
    partyId: 'p_sagarmatha',
    note: 'Festival wholesale estimate',
    lines: [
      {
        itemId: 'sku_tea_01',
        itemCode: 'TEA-01',
        description: 'Ilam Orthodox Tea 1Kg',
        unit: 'Box',
        quantity: 2,
        unitPrice: 2400,
      },
    ],
  });
  state = qtRes.state;

  // Non-posting estimate leaves invoices, GL journals, and stock untouched
  assert.match(qtRes.quotation.quotationNo, /^QT-2083\/84-/);
  assert.equal(qtRes.quotation.status, 'OPEN');
  assert.equal(state.invoices.length, invCountBefore);
  assert.equal(state.journalEntries.length, jvCountBefore);
  assert.equal(state.inventory.find((i) => i.id === 'sku_tea_01')!.stockQty, teaBefore);

  // Convert into real Tax Invoice
  const conv = convertQuotationToInvoice(state, {
    quotationId: qtRes.quotation.id,
    paymentMode: 'BANK_QR',
    isOnline: true,
  });
  state = conv.state;
  assert.equal(conv.quotation.status, 'CONVERTED');
  assert.equal(conv.quotation.convertedBillNo, conv.invoice.billNo);
  assert.equal(state.invoices.length, invCountBefore + 1);
  assert.equal(state.inventory.find((i) => i.id === 'sku_tea_01')!.stockQty, teaBefore - 2);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);

  // Duplicate conversion is blocked
  assert.throws(() => {
    convertQuotationToInvoice(state, {
      quotationId: qtRes.quotation.id,
      paymentMode: 'CASH',
    });
  }, /already converted/);

  // Open quotation can be cancelled cleanly
  const qt2 = createQuotation(state, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    lines: [{ itemCode: 'MISC', description: 'Sample Estimate', unit: 'Pcs', quantity: 1, unitPrice: 500 }],
  });
  const cancelled = cancelQuotation(qt2.state, qt2.quotation.id);
  assert.equal(cancelled.quotation.status, 'CANCELLED');
});

test('Bulk CSV import parses quoted fields, validates barcodes/PANs, skips invalid rows, and keeps GL 1300 parity', () => {
  let state = createInitialKoshState();

  const parsed = parseCsvRows('name,note\n"Himalayan, Tea",OK\n');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1][0], 'Himalayan, Tea');

  const skuCsv = [
    'sku,name,unit,sellingPrice,isVatExempt,reorderLevel,barcode,initialQty,initialCost',
    'NOODLE-1,Wai Wai 75g,Pcs,22,false,24,8901491101837,100,17',
    'BAD-PRICE,Zero Item,Pcs,0,false,5,8900000000001,1,1',
    'DUP-BC,Duplicate Barcode Item,Pcs,50,false,5,8901491101837,5,25',
  ].join('\n');

  const skuImport = parseAndBuildBulkSkuImport(state, skuCsv);
  assert.equal(skuImport.importedCount, 1);
  assert.equal(skuImport.skippedRows.length, 2);
  state = skuImport.state;

  const val = computeInventoryValuation(state.inventory);
  const sum = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  assert.ok(Math.abs(val.totalAssetValue - sum.inventoryGlBalance) < 0.02);
  assert.equal(computeBalanceSheet(state.accounts, state.journalEntries, state.purchases).isBalanced, true);

  const partyCsv = [
    'name,panVatNo,role,phone,address,creditLimitNpr',
    'Mustang Apple Mart,608887776,CUSTOMER,9841001122,Jomsom,25000',
    'Invalid PAN Traders,12345,SUPPLIER,9800000000,Butwal,0',
  ].join('\n');
  const partyImport = parseAndBuildBulkPartyImport(state, partyCsv);
  assert.equal(partyImport.importedCount, 1);
  assert.equal(partyImport.skippedRows.length, 1);
  assert.equal(verifyAuditChain(partyImport.state.auditLogs).valid, true);
});

test('IRD Sales VAT Book, IRD Purchase VAT Book, 7-day backup reminder, and bilingual tx helper operate cleanly', () => {
  const state = createInitialKoshState();

  const salesBook = buildIrdSalesVatBook(state.invoices, state.creditNotes, '2083/84');
  assert.ok(salesBook.rows.length > 0);
  const maskebari = computeMonthlyVatMaskebari(state, '2083/84');
  assert.equal(salesBook.totals.taxableSales, maskebari.netTaxableSales);
  assert.equal(salesBook.totals.vatAmount, maskebari.netOutputVat);

  const purchaseBook = buildIrdPurchaseVatBook(state.purchases, state.debitNotes ?? [], '2083/84');
  assert.ok(purchaseBook.rows.length > 0);
  assert.equal(purchaseBook.totals.vatAmount, maskebari.netInputVat);

  // Overdue backup calculation (<7 days vs >=7 days)
  const freshCheck = computeBackupOverdueDays('2026-12-12T10:00:00.000Z', '2026-12-17T10:00:00.000Z');
  assert.equal(freshCheck.daysSinceBackup, 5);
  assert.equal(freshCheck.isOverdue, false);

  const overdueCheck = computeBackupOverdueDays('2026-12-09T10:00:00.000Z', '2026-12-17T10:00:00.000Z');
  assert.equal(overdueCheck.daysSinceBackup, 8);
  assert.equal(overdueCheck.isOverdue, true);

  const neverExportedOverdue = computeBackupOverdueDays(null, '2026-12-17T10:00:00.000Z', '2026-12-08T10:00:00.000Z');
  assert.equal(neverExportedOverdue.neverExported, true);
  assert.equal(neverExportedOverdue.isOverdue, true);

  assert.equal(tx('en', 'Hello', 'नमस्ते'), 'Hello');
  assert.equal(tx('ne', 'Hello', 'नमस्ते'), 'नमस्ते');
});



test('Hydration rebuilds sequence counters from real document numbers instead of record counts', () => {
  const seeded = createInitialKoshState();
  const raw = {
    ...seeded,
    invoices: [
      { ...seeded.invoices[0], billNo: 'INV-2083/84-0007', fiscalYear: '2083/84' },
      { ...seeded.invoices[0], id: 'inv_2', billNo: 'T2-INV-2082/83-0042', fiscalYear: '2082/83' },
    ],
    purchases: [
      { ...seeded.purchases[0], billRefNo: 'PUR-2083/84-0003', fiscalYear: '2083/84' },
    ],
    quotations: [{ id: 'qt_1', quotationNo: 'QT-2083/84-0002' }],
    creditNotes: [{ id: 'cn_1', creditNoteNo: 'CN-2083/84-0001' }],
    debitNotes: [{ id: 'dn_1', debitNoteNo: 'DN-2083/84-0001' }],
    udharoSettlements: [{ id: 'udh_1', receiptNo: 'UDH-2083/84-0005' }],
    payrollRecords: [{ id: 'pay_1', payrollNo: 'PAY-2083/84-0002' }],
    stockMovements: [
      { ...seeded.stockMovements[0], referenceNo: 'ADJ-2083/84-0004' },
    ],
    journalEntries: [{ ...seeded.journalEntries[0], voucherNo: 'JV-2083/84-0011' }],
    fixedAssets: [{ ...seeded.fixedAssets[0], assetCode: 'FA-BUILDING-003' }],
    nextInvoiceSeqByFy: {},
    nextQuotationSeqByFy: undefined,
    nextCreditNoteSeqByFy: {},
    nextDebitNoteSeqByFy: {},
    nextPurchaseSeqByFy: {},
    nextUdharoSeqByFy: {},
    nextPayrollSeqByFy: {},
    nextStockAdjSeqByFy: {},
    nextVoucherSeqByFy: {},
    nextAssetSeq: undefined,
  } as unknown as Parameters<typeof hydrateCompatibleState>[0];

  const hydrated = hydrateCompatibleState(raw);

  assert.equal(hydrated.nextInvoiceSeqByFy['2083/84'], 8);
  assert.equal(hydrated.nextInvoiceSeqByFy['2082/83'], 43);
  assert.equal(hydrated.nextPurchaseSeqByFy!['2083/84'], 4);
  assert.equal(hydrated.nextQuotationSeqByFy!['2083/84'], 3);
  assert.equal(hydrated.nextCreditNoteSeqByFy['2083/84'], 2);
  assert.equal(hydrated.nextDebitNoteSeqByFy['2083/84'], 2);
  assert.equal(hydrated.nextUdharoSeqByFy!['2083/84'], 6);
  assert.equal(hydrated.nextPayrollSeqByFy!['2083/84'], 3);
  assert.equal(hydrated.nextStockAdjSeqByFy!['2083/84'], 5);
  assert.equal(hydrated.nextVoucherSeqByFy['2083/84'], 12);
  assert.equal(hydrated.nextAssetSeq, 4);
});

test('Hydration never lowers a higher existing sequence counter', () => {
  const seeded = createInitialKoshState();
  const raw = {
    ...seeded,
    invoices: [
      { ...seeded.invoices[0], billNo: 'INV-2083/84-0003', fiscalYear: '2083/84' },
    ],
    nextInvoiceSeqByFy: { '2083/84': 20 },
  } as unknown as Parameters<typeof hydrateCompatibleState>[0];

  const hydrated = hydrateCompatibleState(raw);

  assert.equal(hydrated.nextInvoiceSeqByFy['2083/84'], 20);
});

test('Hydration raises a stale counter that is below the highest issued document number', () => {
  const seeded = createInitialKoshState();
  const raw = {
    ...seeded,
    invoices: [
      { ...seeded.invoices[0], billNo: 'INV-2083/84-0009', fiscalYear: '2083/84' },
    ],
    nextInvoiceSeqByFy: { '2083/84': 5 },
  } as unknown as Parameters<typeof hydrateCompatibleState>[0];

  const hydrated = hydrateCompatibleState(raw);

  assert.equal(hydrated.nextInvoiceSeqByFy['2083/84'], 10);
});

test('Kosh QR payload round-trips seller, bill, totals, and item hint with escaping', () => {
  const payload = {
    v: 1 as const,
    pan: '601928374',
    seller: 'Sagarmatha; Mart & Sons',
    bill: 'INV-2083/84-0002',
    dateAd: '2026-12-18',
    taxable: 31400.5,
    vat: 4082.07,
    total: 35482.57,
    item: { name: 'Basmati Rice 25kg|Premium', sku: 'SKU-001', qty: 2, unit: 'BAG', rate: 15700.25, isVatExempt: false },
  };
  const encoded = buildKoshQrPayload(payload);
  assert.ok(encoded.startsWith('KOSH-QR-V1;'));
  assert.ok(!encoded.includes('Sagarmatha;'), 'raw semicolons must be escaped');

  const parsed = parseKoshQrPayload(encoded);
  assert.ok(parsed);
  assert.equal(parsed.pan, '601928374');
  assert.equal(parsed.seller, 'Sagarmatha; Mart & Sons');
  assert.equal(parsed.bill, 'INV-2083/84-0002');
  assert.equal(parsed.dateAd, '2026-12-18');
  assert.equal(parsed.taxable, 31400.5);
  assert.equal(parsed.vat, 4082.07);
  assert.equal(parsed.total, 35482.57);
  assert.ok(parsed.item);
  assert.equal(parsed.item.name, 'Basmati Rice 25kg|Premium');
  assert.equal(parsed.item.sku, 'SKU-001');
  assert.equal(parsed.item.qty, 2);
  assert.equal(parsed.item.rate, 15700.25);
  assert.equal(parsed.item.isVatExempt, false);
});

test('Kosh QR parser rejects foreign payloads and malformed data', () => {
  assert.equal(parseKoshQrPayload('https://example.com/some-qr'), null);
  assert.equal(parseKoshQrPayload('KOSH-QR-V1;B=;D=2026-12-18;G=10.00'), null);
  assert.equal(parseKoshQrPayload('KOSH-QR-V1;B=INV-1;D=18-12-2026;G=10.00'), null);
  assert.equal(parseKoshQrPayload('KOSH-QR-V1;B=INV-1;D=2026-12-18;G=abc'), null);
  assert.equal(parseKoshQrPayload(''), null);

  const noItem = parseKoshQrPayload('KOSH-QR-V1;P=123;S=Shop;B=INV-2083/84-9;D=2026-12-18;T=100.00;V=13.00;G=113.00');
  assert.ok(noItem);
  assert.equal(noItem.item, undefined);
  assert.equal(noItem.total, 113);
});

function assertPaisaNear(actual: number, expected: number, label = '') {
  assert.ok(Math.abs(actual - expected) < 0.01, `${label} ${actual} != ${expected}`);
}

test('Annex 13 summary scopes to a single fiscal year', () => {
  const state = createInitialKoshState();
  const original = state.invoices[0];
  const nextFyInvoice = {
    ...original,
    id: 'inv_next_fy_probe',
    billNo: 'INV-2084/85-0001',
    fiscalYear: '2084/85',
    dateBs: '2084-01-15',
    dateAd: '2027-04-28',
  };
  const invoices = [...state.invoices, nextFyInvoice];
  const dns = state.debitNotes ?? [];

  const all = buildAnnex13Summary(invoices, state.creditNotes, state.purchases, dns);
  const currentFy = buildAnnex13Summary(invoices, state.creditNotes, state.purchases, dns, '2083/84');
  const nextFy = buildAnnex13Summary(invoices, state.creditNotes, state.purchases, dns, '2084/85');

  const customerTotal = (rows: typeof all) =>
    rows.filter((r) => r.type === 'CUSTOMER').reduce((s, r) => s + r.totalAmount, 0);
  const supplierTotal = (rows: typeof all) =>
    rows.filter((r) => r.type === 'SUPPLIER').reduce((s, r) => s + r.totalAmount, 0);

  assertPaisaNear(customerTotal(nextFy), nextFyInvoice.totalAmount, 'next FY customer total');
  assert.equal(nextFy.filter((r) => r.type === 'CUSTOMER').length, 1);
  assert.equal(nextFy.find((r) => r.type === 'CUSTOMER')!.txCount, 1);
  assertPaisaNear(customerTotal(all) - customerTotal(currentFy), nextFyInvoice.totalAmount, 'FY filter excludes other years');
  assertPaisaNear(supplierTotal(all), supplierTotal(currentFy), 'suppliers unaffected by customer invoice in another FY');
  assertPaisaNear(supplierTotal(nextFy), 0, 'no supplier documents in probe FY');
});

test('Annex 13 fiscal-year totals reconcile with the VAT Maskebari', () => {
  const state = createInitialKoshState();
  const fy = state.company.fiscalYear;
  const annex = buildAnnex13Summary(state.invoices, state.creditNotes, state.purchases, state.debitNotes ?? [], fy);
  const maskebari = computeMonthlyVatMaskebari(state, fy);
  const sum = (type: 'CUSTOMER' | 'SUPPLIER', field: 'taxableSalesOrPurchase' | 'exemptAmount' | 'vatAmount') =>
    annex.filter((r) => r.type === type).reduce((s, r) => s + r[field], 0);

  assertPaisaNear(sum('CUSTOMER', 'taxableSalesOrPurchase'), maskebari.netTaxableSales, 'customer taxable = net taxable sales');
  assertPaisaNear(sum('CUSTOMER', 'exemptAmount'), maskebari.salesExempt, 'customer exempt = net exempt sales');
  assertPaisaNear(sum('CUSTOMER', 'vatAmount'), maskebari.netOutputVat, 'customer VAT = net output VAT');
  assertPaisaNear(sum('SUPPLIER', 'taxableSalesOrPurchase'), maskebari.netTaxablePurchases, 'supplier taxable = net taxable purchases');
  assertPaisaNear(sum('SUPPLIER', 'exemptAmount'), maskebari.purchasesNonVatOrExempt, 'supplier exempt = non-VAT purchases');
  assertPaisaNear(sum('SUPPLIER', 'vatAmount'), maskebari.netInputVat, 'supplier VAT = net input VAT');
});

test('Account ledger brings forward the opening balance under a fiscal-year filter', () => {
  let state = createInitialKoshState();
  const posted = postManualJournal(state, {
    dateAd: '2027-07-20',
    narration: 'Next FY bank withdrawal',
    lines: [
      { accountCode: '1010', debit: 10000, credit: 0 },
      { accountCode: '1020', debit: 0, credit: 10000 },
    ],
  });
  state = posted.state;

  const all = computeAccountLedger('1010', state.accounts, state.journalEntries);
  const priorFy = computeAccountLedger('1010', state.accounts, state.journalEntries, '2083/84');
  const nextFy = computeAccountLedger('1010', state.accounts, state.journalEntries, '2084/85');

  assert.equal(priorFy.openingBalance, 0);
  assertPaisaNear(nextFy.openingBalance, priorFy.closingBalance, 'next FY opening = prior FY closing');
  assertPaisaNear(nextFy.closingBalance, all.closingBalance, 'FY closing = cumulative closing');
  assertPaisaNear(nextFy.openingBalance + nextFy.totalDebit - nextFy.totalCredit, nextFy.closingBalance, 'closing = opening + Dr - Cr');
  assertPaisaNear(priorFy.openingBalance + priorFy.totalDebit - priorFy.totalCredit, priorFy.closingBalance, 'prior FY invariant');
  assert.ok(nextFy.rows.length > 0);
  const first = nextFy.rows[0];
  assertPaisaNear(first.runningBalance, nextFy.openingBalance + first.debit - first.credit, 'running balance includes opening');
});

test('Party statement exposes opening and closing balances that reconcile with its rows', () => {
  const state = createInitialKoshState();
  for (const party of state.parties) {
    const statement = computePartyStatement(party.id, state);
    assert.equal(statement.openingBalance, 0);
    const net = statement.rows.reduce((s, r) => s + r.debitReceivableOrPayableChange - r.creditReceivableOrPayableChange, 0);
    assertPaisaNear(statement.closingBalance, statement.openingBalance + net, party.id);
    if (statement.rows.length > 0) {
      assertPaisaNear(statement.closingBalance, statement.rows[statement.rows.length - 1].runningNetReceivable, party.id);
    }
  }
});

test('Fiscal close audit log says balances carry forward and posts no fabricated opening vouchers', () => {
  const state = createInitialKoshState();
  const openingBefore = state.journalEntries.filter((j) => j.sourceType === 'OPENING').length;
  const closed = closeFiscalYearAndRollover(state, { allowPendingCbms: true, timestampIso: '2027-07-16T18:00:00.000Z' });
  const log = closed.state.auditLogs.find((l) => l.action === 'CLOSE_FISCAL_YEAR');
  assert.ok(log);
  assert.match(log.summary, /carry forward/);
  assert.ok(!log.summary.includes('rolled opening balances'));
  assert.equal(closed.state.journalEntries.filter((j) => j.sourceType === 'OPENING').length, openingBefore);
  assert.equal(verifyAuditChain(closed.state.auditLogs).valid, true);
});

test('Party statement and party balances derive from the GL with full parity', () => {
  const state = createInitialKoshState();
  const balances = computePartyBalances(state.parties, state.journalEntries);
  for (const party of state.parties) {
    const statement = computePartyStatement(party.id, state);
    const balance = balances.find((b) => b.party.id === party.id)!;
    assertPaisaNear(statement.closingBalance, balance.receivableBalance - balance.payableBalance, `${party.id} parity`);
    const net = statement.rows.reduce((s, r) => s + r.debitReceivableOrPayableChange - r.creditReceivableOrPayableChange, 0);
    assertPaisaNear(statement.closingBalance, statement.openingBalance + net, `${party.id} invariant`);
  }
});

test('Opening party balances posted with partyId flow into statements and balances', () => {
  const state = createInitialKoshState();
  const party = state.parties.find((p) => p.id === 'p_sagarmatha')!;
  const beforeStatement = computePartyStatement(party.id, state);
  const beforeBalance = computePartyBalances([party], state.journalEntries)[0];

  const opening: JournalEntry = {
    id: 'je_opening_party_probe',
    voucherNo: 'OP-2083/84-0002',
    dateAd: '2026-07-17',
    dateBs: '2083-04-01',
    fiscalYear: '2083/84',
    sourceType: 'OPENING',
    sourceId: 'opening-party-probe',
    narration: 'Opening party dues',
    lines: [
      { accountCode: '1100', debit: 50000, credit: 0, partyId: party.id },
      { accountCode: '2010', debit: 0, credit: 20000, partyId: party.id },
      { accountCode: '3010', debit: 0, credit: 30000 },
    ],
    createdAtIso: '2026-07-17T10:00:00.000Z',
    createdBy: 'Probe',
  };
  const withOpening = { ...state, journalEntries: [...state.journalEntries, opening] };

  const statement = computePartyStatement(party.id, withOpening);
  assertPaisaNear(statement.openingBalance, 30000, 'opening = Dr 1100 - Cr 2010');
  assert.ok(!statement.rows.some((r) => r.docNo === 'OP-2083/84-0002'), 'opening voucher is represented by the opening row');
  assertPaisaNear(statement.closingBalance, beforeStatement.closingBalance + 30000, 'closing includes opening dues');

  const balance = computePartyBalances([party], withOpening.journalEntries)[0];
  assertPaisaNear(balance.receivableBalance, beforeBalance.receivableBalance + 50000, 'receivable includes opening Dr');
  assertPaisaNear(balance.payableBalance, beforeBalance.payableBalance + 20000, 'payable includes opening Cr');
  assertPaisaNear(statement.closingBalance, balance.receivableBalance - balance.payableBalance, 'parity with opening dues');
});

test('Manual journal lines with partyId appear in the party statement and balances', () => {
  let state = createInitialKoshState();
  const party = state.parties.find((p) => p.id === 'p_sagarmatha')!;
  const before = computePartyStatement(party.id, state);

  const posted = postManualJournal(state, {
    dateAd: '2026-12-17',
    narration: 'Opening dues adjustment',
    lines: [
      { accountCode: '1100', debit: 5000, credit: 0, partyId: party.id },
      { accountCode: '1010', debit: 0, credit: 5000 },
    ],
  });
  state = posted.state;

  const after = computePartyStatement(party.id, state);
  assertPaisaNear(after.closingBalance, before.closingBalance + 5000, 'closing moves by the journal delta');
  assert.ok(
    after.rows.some((r) => r.docNo === posted.journal.voucherNo && r.debitReceivableOrPayableChange === 5000),
    'journal voucher listed in the statement'
  );
  const balance = computePartyBalances([party], state.journalEntries)[0];
  assertPaisaNear(balance.receivableBalance - balance.payableBalance, after.closingBalance, 'parity after manual journal');
});
