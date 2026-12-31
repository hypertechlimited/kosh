import test from 'node:test';
import assert from 'node:assert/strict';
import { adToBs } from './bikramSambat';
import {
  buildIrdPurchaseVatBook,
  buildIrdSalesVatBook,
  computeAccountLedger,
  computeBalanceSheet,
  computeFinancialSummary,
  computeMonthlyVatMaskebari,
  computePartyBalances,
  computeTrialBalance,
  computeUdharoAging,
} from './doubleEntry';
import { tx } from './i18n';
import { computeInventoryValuation } from './inventoryEngine';
import { parseAndBuildBulkPartyImport, parseAndBuildBulkSkuImport, parseCsvRows } from './csvImport';
import {
  addInventorySku,
  cancelQuotation,
  convertQuotationToInvoice,
  createFreshBusinessLedger,
  createQuotation,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  markTdsDeposited,
  recordPurchaseWithTds,
  updateParty,
  verifyAndPrepareRestore,
  verifyAuditChain,
} from './irdEngine';
import { computeBackupOverdueDays, hydrateCompatibleState } from '../storage/koshStore';
import {
  addFixedAsset,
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
import { createInitialKoshState } from '../test-fixtures/seedData';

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

  state = runSchedule2Depreciation(state, '2027-07-15').state;
  assert.throws(
    () => runSchedule2Depreciation(state, '2027-07-15'),
    /Schedule 2 depreciation for FY 2083\/84 has already been posted/
  );

  const lowAsset = addFixedAsset(state, {
    name: 'Barcode Cable Pack',
    pool: 'B',
    acquiredDateAd: '2026-08-01',
    costBasis: 1900,
  });
  state = lowAsset.state;

  const calc = calculateSchedule2Depreciation([lowAsset.asset], '2083/84');
  assert.equal(calc.rows[0]?.annualDepreciation, 1900);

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

  const balances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes
  );
  const sagBal = balances.find((b) => b.party.id === 'p_sagarmatha')!.receivableBalance;
  state = updateParty(state, 'p_sagarmatha', { creditLimitNpr: sagBal + 5000 }).state;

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

  assert.throws(() => {
    issueTaxInvoice(state, {
      dateAd: '2026-12-17',
      partyId: 'p_sagarmatha',
      paymentMode: 'UDHARO_CREDIT',
      lines: [{ itemCode: 'TEST', description: 'Bulk Stock', unit: 'Lot', quantity: 1, unitPrice: 10000 }],
    });
  }, /CREDIT_LIMIT_EXCEEDED/);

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

  const tamperedObj = {
    ...fresh,
    auditLogs: fresh.auditLogs.map((l, idx) =>
      idx === 0 ? { ...l, payloadSnapshot: '{"tampered":true}' } : l
    ),
  };
  const rejected = verifyAndPrepareRestore(JSON.stringify(tamperedObj));
  assert.equal(rejected.valid, false);
  assert.match(rejected.error ?? '', /SHA-256/);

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

  const inv = state.invoices[0];
  assert.throws(() => {
    issueCreditNote(state, {
      originalInvoiceId: inv.id,
      dateAd: '2026-01-01',
      reasonCode: 'BILLING_ERROR',
      reasonDetail: 'Backdated attempt',
    });
  }, /cannot be earlier/);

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

  assert.match(qtRes.quotation.quotationNo, /^QT-2083\/84-/);
  assert.equal(qtRes.quotation.status, 'OPEN');
  assert.equal(state.invoices.length, invCountBefore);
  assert.equal(state.journalEntries.length, jvCountBefore);
  assert.equal(state.inventory.find((i) => i.id === 'sku_tea_01')!.stockQty, teaBefore);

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

  assert.throws(() => {
    convertQuotationToInvoice(state, {
      quotationId: qtRes.quotation.id,
      paymentMode: 'CASH',
    });
  }, /already converted/);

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
  assert.equal(parsed[1]?.[0], 'Himalayan, Tea');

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

test('Hydration rebuilds sequence counters and protects monotonic sequence bounds', () => {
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

  const highHydrated = hydrateCompatibleState({
    ...seeded,
    invoices: [{ ...seeded.invoices[0], billNo: 'INV-2083/84-0003', fiscalYear: '2083/84' }],
    nextInvoiceSeqByFy: { '2083/84': 20 },
  } as unknown as Parameters<typeof hydrateCompatibleState>[0]);
  assert.equal(highHydrated.nextInvoiceSeqByFy['2083/84'], 20);

  const staleHydrated = hydrateCompatibleState({
    ...seeded,
    invoices: [{ ...seeded.invoices[0], billNo: 'INV-2083/84-0009', fiscalYear: '2083/84' }],
    nextInvoiceSeqByFy: { '2083/84': 5 },
  } as unknown as Parameters<typeof hydrateCompatibleState>[0]);
  assert.equal(staleHydrated.nextInvoiceSeqByFy['2083/84'], 10);
});

test('Kosh QR payload round-trips and rejects foreign or malformed payloads', () => {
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
  assert.equal(parsed.total, 35482.57);
  assert.equal(parsed.item?.name, 'Basmati Rice 25kg|Premium');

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
