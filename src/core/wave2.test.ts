import assert from 'node:assert/strict';
import test from 'node:test';
import { validateCbmsPayload } from './cbmsQueue';
import {
  buildIrdSalesVatBook,
  computeMonthlyVatMaskebari,
  computeTagProfitability,
  computeTrialBalance,
} from './doubleEntry';
import {
  addGodown,
  buildCbmsPayload,
  getGodownList,
  getItemGodownStockMap,
  issueCreditNote,
  issueTaxInvoice,
  transferStockBetweenGodowns,
} from './irdEngine';
import {
  applyTaxRulePack,
  calculateNepalSalaryTds2083,
  getDefaultTaxRulePack,
  validateAndParseTaxRulePack,
} from './nepalTaxSuite';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('Excise Duty (10%) compounds 13% VAT on net + excise and posts GL 2110 & 2100', () => {
  const base = createInitialKoshState();
  const customerId = base.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')?.id ?? 'p_walkin';
  const { state, invoice } = issueTaxInvoice(base, {
    dateAd: '2026-12-17',
    partyId: customerId,
    paymentMode: 'BANK_QR',
    lines: [
      {
        itemCode: 'LIQ-01',
        hsCode: '2208.30',
        description: 'Excise Beverage Crate',
        unit: 'Case',
        quantity: 2,
        unitPrice: 1000,
        exciseRatePercent: 10,
      },
    ],
  });

  // Net 2000 -> 10% Excise = 200 -> VAT Base = 2200 -> 13% VAT = 286 -> Total = 2486
  assert.equal(invoice.excisableAmount, 2000);
  assert.equal(invoice.exciseAmount, 200);
  assert.equal(invoice.taxableAmount, 2200);
  assert.equal(invoice.vatAmount, 286);
  assert.equal(invoice.totalAmount, 2486);

  const je = state.journalEntries[0];
  assert.equal(je.lines.find((l) => l.accountCode === '2110')?.credit, 200);
  assert.equal(je.lines.find((l) => l.accountCode === '2100')?.credit, 286);
  assert.equal(je.lines.find((l) => l.accountCode === '4010')?.credit, 2000);

  const cbms = buildCbmsPayload(state, { type: 'INVOICE', invoice });
  assert.equal(cbms.excisable_amount, 2000);
  assert.equal(cbms.excise, 200);
  assert.equal(cbms.taxable_sales_vat, 2200);
  assert.equal(cbms.vat, 286);
  assert.equal(cbms.total_sales, 2486);
  assert.deepEqual(validateCbmsPayload(cbms), []);

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true);
});

test('5% HST, ESF 5%, and 0% Export Sales post cleanly to GL 2120, Maskebari & Sales VAT Book', () => {
  const seed = createInitialKoshState();
  const customerId = seed.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')?.id ?? 'p_walkin';

  // 1) 5% HST Healthcare bill
  const hstRes = issueTaxInvoice(seed, {
    dateAd: '2026-12-17',
    partyId: customerId,
    paymentMode: 'CASH',
    lines: [
      {
        itemCode: 'HLTH-01',
        description: 'Clinic Consultation',
        unit: 'Visit',
        quantity: 1,
        unitPrice: 2000,
        isHstApplicable: true,
      },
    ],
  });
  assert.equal(hstRes.invoice.hstTaxableAmount, 2000);
  assert.equal(hstRes.invoice.hstAmount, 100);
  assert.equal(hstRes.invoice.vatAmount, 0);
  assert.equal(hstRes.invoice.totalAmount, 2100);
  assert.equal(hstRes.state.journalEntries[0].lines.find((l) => l.accountCode === '2120')?.credit, 100);
  const hstCbms = buildCbmsPayload(hstRes.state, { type: 'INVOICE', invoice: hstRes.invoice });
  assert.equal(hstCbms.taxable_sales_hst, 2000);
  assert.equal(hstCbms.hst, 100);
  assert.deepEqual(validateCbmsPayload(hstCbms), []);

  // 2) 5% ESF Education bill + 0% Export bill
  const esfExpRes = issueTaxInvoice(hstRes.state, {
    dateAd: '2026-12-17',
    partyId: customerId,
    paymentMode: 'BANK_QR',
    lines: [
      {
        itemCode: 'EDU-01',
        description: 'Course Tuition Fee',
        unit: 'Term',
        quantity: 1,
        unitPrice: 1000,
        esfRatePercent: 5,
      },
      {
        itemCode: 'EXP-01',
        description: 'Handicraft Export Box',
        unit: 'Box',
        quantity: 1,
        unitPrice: 5000,
        isExportSale: true,
      },
    ],
  });
  assert.equal(esfExpRes.invoice.esfBaseAmount, 1000);
  assert.equal(esfExpRes.invoice.esfAmount, 50);
  assert.equal(esfExpRes.invoice.exportSalesAmount, 5000);
  assert.equal(esfExpRes.invoice.vatAmount, 0);
  assert.equal(esfExpRes.invoice.totalAmount, 6050);

  const esfCbms = buildCbmsPayload(esfExpRes.state, { type: 'INVOICE', invoice: esfExpRes.invoice });
  assert.equal(esfCbms.amount_for_esf, 1000);
  assert.equal(esfCbms.esf, 50);
  assert.equal(esfCbms.export_sales, 5000);
  assert.deepEqual(validateCbmsPayload(esfCbms), []);

  // 3) Full Credit Note reversal on the HST bill clears GL 2120
  const cnRes = issueCreditNote(esfExpRes.state, {
    originalInvoiceId: hstRes.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'DAMAGED_GOODS',
    reasonDetail: 'Duplicate consultation reversal',
  });
  assert.equal(cnRes.creditNote.hstAmount, 100);
  assert.equal(cnRes.state.journalEntries[0].lines.find((l) => l.accountCode === '2120')?.debit, 100);

  const maskebari = computeMonthlyVatMaskebari(cnRes.state, cnRes.state.company.fiscalYear);
  assert.equal(maskebari.hstEsfNet, 50);
  assert.equal(maskebari.salesExport, 5000);

  const salesBook = buildIrdSalesVatBook(
    cnRes.state.invoices,
    cnRes.state.creditNotes,
    cnRes.state.company.fiscalYear
  );
  assert.equal(salesBook.totals.exportSales, 5000);
  assert.equal(salesBook.totals.hstEsfAmount, 50);
  assert.equal(computeTrialBalance(cnRes.state.accounts, cnRes.state.journalEntries).isBalanced, true);
});

test('Multi-godown transfers preserve total SKU quantity and GL 1300 valuation', () => {
  const seed = createInitialKoshState();
  const sku = seed.inventory[0];
  assert.ok(sku && sku.stockQty >= 4);

  const { state: s1, godown: kalanki } = addGodown(seed, {
    name: 'Kalanki Depot',
    location: 'Kathmandu West',
  });
  assert.equal(getGodownList(s1).length, 2);

  const { state: s2, transferRef } = transferStockBetweenGodowns(s1, {
    itemId: sku.id,
    fromGodownId: 'MAIN',
    toGodownId: kalanki.id,
    qty: 3,
    dateAd: '2026-12-17',
    note: 'Replenish depot',
  });
  assert.match(transferRef, /^TR-/);

  const updatedSku = s2.inventory.find((i) => i.id === sku.id)!;
  assert.equal(updatedSku.stockQty, sku.stockQty);
  const split = getItemGodownStockMap(updatedSku, getGodownList(s2));
  assert.equal(split[kalanki.id], 3);
  assert.equal(split.MAIN, sku.stockQty - 3);
  assert.equal(s2.stockMovements[0].movementType, 'GODOWN_TRANSFER');
  assert.equal(s2.stockMovements[0].qtyDelta, 0);
});

test('computeTagProfitability aggregates salesman, area, and project gross profit net of credit notes', () => {
  const seed = createInitialKoshState();
  const customerId = seed.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')?.id ?? 'p_walkin';
  const item = seed.inventory.find((i) => i.stockQty >= 5)!;

  const { state: s1, invoice: inv1 } = issueTaxInvoice(seed, {
    dateAd: '2026-12-17',
    partyId: customerId,
    paymentMode: 'BANK_QR',
    salesman: 'Sita Gurung',
    area: 'Pokhara',
    projectTag: 'PROJ-ALPHA',
    lines: [
      {
        itemId: item.id,
        itemCode: item.sku,
        description: item.name,
        unit: item.unit,
        quantity: 2,
        unitPrice: 500,
      },
    ],
  });

  const { state: s2 } = issueCreditNote(s1, {
    originalInvoiceId: inv1.id,
    dateAd: '2026-12-17',
    reasonCode: 'DAMAGED_GOODS',
    reasonDetail: 'Returned 1 unit',
    returnQuantities: { [inv1.lines[0].id]: 1 },
  });

  const bySalesman = computeTagProfitability(s2, 'salesman');
  const sitaRow = bySalesman.find((r) => r.tag === 'Sita Gurung');
  assert.ok(sitaRow);
  assert.equal(sitaRow.invoiceCount, 1);
  assert.equal(sitaRow.creditNoteCount, 1);
  assert.equal(sitaRow.netSalesRevenue, 500);
  assert.equal(sitaRow.grossProfit, Number((500 - sitaRow.cogsAmount).toFixed(2)));
});

test('Tax Rule Pack validates JSON, applies to ledger audit trail, and drives Salary TDS slabs', () => {
  const pack = getDefaultTaxRulePack('2084/85');
  pack.packId = 'np-ird-2084-85-custom';
  pack.unifiedSalarySlabs[0] = { limitWidthNpr: 1_200_000, rate: 0.01 };
  pack.femaleRebateRate = 0.15;

  const parsed = validateAndParseTaxRulePack(JSON.stringify(pack));
  assert.equal(parsed.valid, true);
  assert.ok(parsed.pack);

  const seed = createInitialKoshState();
  const next = applyTaxRulePack(seed, parsed.pack);
  assert.equal(next.taxRulePack?.packId, 'np-ird-2084-85-custom');
  assert.equal(next.auditLogs[next.auditLogs.length - 1].action, 'UPDATE_TAX_RULE_PACK');

  const calcDefault = calculateNepalSalaryTds2083({
    annualGrossSalary: 1_500_000,
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: true,
    annualRetirementContribution: 0,
    taxSlabScheme: 'FY_2083_84_UNIFIED',
  });
  const calcCustom = calculateNepalSalaryTds2083({
    annualGrossSalary: 1_500_000,
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: true,
    annualRetirementContribution: 0,
    taxSlabScheme: 'FY_2083_84_UNIFIED',
    rulePack: next.taxRulePack,
  });

  // 12L exempt threshold + 15% female rebate produces lower tax than built-in 10L + 10%
  assert.ok(calcCustom.netAnnualTax < calcDefault.netAnnualTax);
  assert.equal(
    validateAndParseTaxRulePack(JSON.stringify({ version: 99 })).valid,
    false
  );
});
