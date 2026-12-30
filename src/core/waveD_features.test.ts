import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeBarcodeScanline, encodeEan13ForTest } from './barcodeDecoder';
import { computeTrialBalance } from './doubleEntry';
import { createFreshBusinessLedger } from './irdEngine';
import {
  buildAccountLedgerPdfHtml,
  buildFullGeneralLedgerPdfHtml,
  buildTaxSlabReferencePdfHtml,
  buildTrialBalancePdfHtml,
} from './ledgerPdfExport';
import {
  calculateNepalSalaryTds2083,
  getDefaultTaxRulePack,
  validateAndParseTaxRulePack,
} from './nepalTaxSuite';
import { sanitizePrintHtmlFragment } from './printEngine';

test('Wave D: GL, Trial Balance, and Tax Slab PDF builders escape XSS and output balanced bilingual statements', () => {
  const state = createFreshBusinessLedger({
    legalName: 'Everest <script>alert(1)</script> Traders',
    panVatNo: '601234567',
    operatorName: 'Sita Sharma',
    phone: '9841000000',
    address: 'Kathmandu',
    activeDateAd: '2026-07-20',
  });

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const tbHtml = buildTrialBalancePdfHtml({
    company: state.company,
    language: 'en',
    scopeLabel: `FY ${state.company.fiscalYear}`,
    voucherCount: state.journalEntries.length,
    rows: tb.rows,
    totalDebit: tb.totalDebit,
    totalCredit: tb.totalCredit,
    isBalanced: tb.isBalanced,
    dateAd: '2026-07-20',
  });

  assert.ok(tbHtml.includes('Trial Balance Statement'));
  assert.ok(tbHtml.includes('सन्तुलन परीक्षण विवरण'));
  assert.ok(!tbHtml.includes('<script>'));
  assert.ok(sanitizePrintHtmlFragment(tbHtml) === tbHtml);

  const cashAcc = state.accounts.find((a) => a.code === '1010');
  assert.ok(cashAcc);
  const ledgerHtml = buildAccountLedgerPdfHtml({
    company: state.company,
    language: 'ne',
    account: cashAcc,
    scopeLabel: `FY ${state.company.fiscalYear}`,
    openingBalance: 1000,
    rows: [
      {
        dateBs: '2083-04-05',
        voucherNo: 'JV-2083/84-0001',
        narration: 'Cash sale <img src=x onerror=alert(2)>',
        debit: 500,
        credit: 0,
        runningBalance: 1500,
      },
    ],
    totalDebit: 500,
    totalCredit: 0,
    dateAd: '2026-07-20',
  });
  assert.ok(ledgerHtml.includes('JV-2083/84-0001'));
  assert.ok(!ledgerHtml.includes('onerror='));

  const fullGlHtml = buildFullGeneralLedgerPdfHtml({
    company: state.company,
    language: 'en',
    scopeLabel: `FY ${state.company.fiscalYear}`,
    accounts: state.accounts,
    journalEntries: state.journalEntries,
    dateAd: '2026-07-20',
  });
  assert.ok(fullGlHtml.includes('Complete General Ledger Book'));
  assert.ok(fullGlHtml.includes('GRAND TOTAL'));

  const pack = getDefaultTaxRulePack('2083/84');
  const slabHtml = buildTaxSlabReferencePdfHtml({
    company: state.company,
    language: 'en',
    pack,
    dateAd: '2026-07-20',
  });
  assert.ok(slabHtml.includes('IRD Nepal Tax Slab Schedule'));
  assert.ok(slabHtml.includes('Withholding TDS Rates'));
});

test('Wave D: Custom IRD Nepal tax slab configuration validates and drives salary TDS calculation', () => {
  const base = getDefaultTaxRulePack('2084/85');
  const custom = {
    ...base,
    packId: 'np-ird-custom-2084-85',
    title: 'Custom Test Slabs 2084/85',
    effectiveFy: '2084/85',
    femaleRebateRate: 0.15,
    unifiedSalarySlabs: [
      { limitWidthNpr: 1_200_000, rate: 0.01 },
      { limitWidthNpr: 600_000, rate: 0.1 },
      { limitWidthNpr: null, rate: 0.25 },
    ],
    tdsRates: { ...base.tdsRates, RENT_10: 12 },
  };
  const parsed = validateAndParseTaxRulePack(JSON.stringify(custom));
  assert.equal(parsed.valid, true);
  assert.ok(parsed.pack);
  assert.equal(parsed.pack.trustLevel, 'CUSTOM_UNVERIFIED');
  assert.equal(parsed.pack.tdsRates?.RENT_10, 12);

  // Gross 1,500,000, SSF enrolled (waives 1% on first 1,200,000), remaining 300,000 @ 10% = 30,000
  const male = calculateNepalSalaryTds2083({
    annualGrossSalary: 1_500_000,
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: false,
    annualRetirementContribution: 0,
    taxSlabScheme: 'FY_2083_84_UNIFIED',
    rulePack: parsed.pack,
  });
  assert.equal(male.netAnnualTax, 30_000);
  assert.equal(male.monthlySalaryTds, 2_500);

  // Female rebate 15% => 30,000 * 0.85 = 25,500
  const female = calculateNepalSalaryTds2083({
    annualGrossSalary: 1_500_000,
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: true,
    annualRetirementContribution: 0,
    taxSlabScheme: 'FY_2083_84_UNIFIED',
    rulePack: parsed.pack,
  });
  assert.equal(female.netAnnualTax, 25_500);
  assert.equal(female.femaleRebate, 4_500);
});

test('Wave D: Offline EAN-13 barcode scanline round-trip works for POS lookup & stock-in verification', () => {
  const ean = '8901030865275';
  const bits = encodeEan13ForTest(ean);
  const decoded = decodeBarcodeScanline(bits);
  assert.ok(decoded);
  assert.equal(decoded.value, ean);
  assert.equal(decoded.format, 'EAN_13');
});
