import { assertFiniteNumber, fromPaisa, mulRatePaisa, roundNpr, toPaisa } from '../money';
import type { Account, JournalLine, TdsCategoryCode, TdsRule } from '../types';

export const DEFAULT_NEPAL_ACCOUNTS: Account[] = [
  { code: '1010', name: 'Cash in Hand', nameNe: 'नगद मौज्दात', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1020', name: 'Bank & QR Settlement', nameNe: 'बैंक तथा क्यूआर', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1025', name: 'Digital Wallet / QR Clearing', nameNe: 'डिजिटल वालेट / क्यूआर क्लियरिङ', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1100', name: 'Accounts Receivable (Udharo)', nameNe: 'असामी उधारो लिनुपर्ने', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1200', name: 'Input VAT Receivable', nameNe: 'खरिद भ्याट समायोजन', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1300', name: 'Merchandise Inventory', nameNe: 'मौज्दात सामान', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1400', name: 'Fixed Assets (Schedule 2)', nameNe: 'स्थिर सम्पत्ति', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1410', name: 'Accumulated Depreciation', nameNe: 'संचित ह्रासकट्टी', type: 'ASSET', normalBalance: 'CREDIT', isSystem: true },

  { code: '2010', name: 'Accounts Payable (Suppliers)', nameNe: 'साहु तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2100', name: 'Output VAT Payable (13%)', nameNe: 'बिक्री भ्याट तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2110', name: 'Excise Duty Payable', nameNe: 'अन्तःशुल्क तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2120', name: 'HST / ESF Levy Payable', nameNe: 'स्वास्थ्य / शिक्षा सेवा कर तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2200', name: 'TDS Payable to IRD', nameNe: 'टीडीएस दाखिला गर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2300', name: 'SSF / PF Payable', nameNe: 'सामाजिक सुरक्षा कोष तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },

  { code: '3010', name: 'Owner Capital', nameNe: 'लगानी पूँजी', type: 'EQUITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '3020', name: 'Retained Earnings', nameNe: 'संचित नाफा', type: 'EQUITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '3030', name: 'Owner Drawings / Dividend', nameNe: 'लगानीकर्ता फिर्ता / लाभांश', type: 'EQUITY', normalBalance: 'DEBIT' },

  { code: '4010', name: 'Sales Revenue', nameNe: 'बिक्री आम्दानी', type: 'INCOME', normalBalance: 'CREDIT', isSystem: true },
  { code: '4020', name: 'Sales Returns (Credit Notes)', nameNe: 'बिक्री फिर्ता', type: 'INCOME', normalBalance: 'DEBIT', isSystem: true },
  { code: '4030', name: 'Asset Disposal Gain (Balancing Charge)', nameNe: 'सम्पत्ति बिक्री नाफा', type: 'INCOME', normalBalance: 'CREDIT', isSystem: true },

  { code: '5010', name: 'Cost of Goods Sold (COGS)', nameNe: 'बिक्री लागत', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5020', name: 'Commercial Rent', nameNe: 'भाडा खर्च', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5030', name: 'Consultancy & Professional Fees', nameNe: 'परामर्श तथा सेवा शुल्क', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5040', name: 'Freight & Logistics', nameNe: 'ढुवानी खर्च', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5050', name: 'Staff Salaries & Utilities', nameNe: 'तलब तथा प्रशासनिक खर्च', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5060', name: 'Inventory Shrinkage & Wastage', nameNe: 'मौज्दात नोक्सानी तथा समायोजन', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5070', name: 'Depreciation Expense (Sch. 2)', nameNe: 'ह्रासकट्टी खर्च', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5080', name: 'Bank & QR Settlement Charges', nameNe: 'बैंक तथा क्यूआर सेवा शुल्क', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5090', name: 'Asset Disposal Loss / Terminal Write-off', nameNe: 'सम्पत्ति बिक्री नोक्सानी', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
];

export const NEPAL_TDS_RULES: Record<TdsCategoryCode, TdsRule> = {
  RENT_10: {
    code: 'RENT_10',
    label: 'Office / Shop Rent (10%)',
    ratePercent: 10,
    headingCode: '11131',
    description: 'House/commercial premises rent paid to resident lessor',
  },
  SERVICE_VAT_1_5: {
    code: 'SERVICE_VAT_1_5',
    label: 'Service Fee - VAT Registered (1.5%)',
    ratePercent: 1.5,
    headingCode: '11122',
    description: 'Consultancy or service fee paid to VAT-registered entity',
  },
  SERVICE_NON_VAT_15: {
    code: 'SERVICE_NON_VAT_15',
    label: 'Service Fee - Non-VAT / PAN Only (15%)',
    ratePercent: 15,
    headingCode: '11122',
    description: 'General service, commission, or consultancy without VAT invoice',
  },
  CONTRACT_1_5: {
    code: 'CONTRACT_1_5',
    label: 'Contract Payment > NPR 50,000 (1.5%)',
    ratePercent: 1.5,
    headingCode: '11123',
    description: 'Supply or works contract exceeding Rs. 50,000 in 10 days',
  },
  TRANSPORT_VAT_1_5: {
    code: 'TRANSPORT_VAT_1_5',
    label: 'Freight / Transport - VAT Registered (1.5%)',
    ratePercent: 1.5,
    headingCode: '11124',
    description: 'Goods transport or vehicle hire from VAT-registered carrier',
  },
  TRANSPORT_NON_VAT_2_5: {
    code: 'TRANSPORT_NON_VAT_2_5',
    label: 'Freight / Transport - Non-VAT (2.5%)',
    ratePercent: 2.5,
    headingCode: '11124',
    description: 'Transport service from non-VAT carrier',
  },
  DIVIDEND_5: {
    code: 'DIVIDEND_5',
    label: 'Dividend Distribution (5%)',
    ratePercent: 5,
    headingCode: '11132',
    description: 'Final withholding tax on resident company dividend',
  },
  WINDFALL_25: {
    code: 'WINDFALL_25',
    label: 'Windfall / Promotional Prize (25%)',
    ratePercent: 25,
    headingCode: '11134',
    description: 'Final withholding on prizes, lotteries, or promotional gifts',
  },
};

export function roundPaisa(val: number): number {
  return roundNpr(val);
}

export function assertFiniteAmount(value: number, label: string): number {
  return assertFiniteNumber(value, label);
}

export function assertBalancedJournal(lines: JournalLine[]): { totalDebit: number; totalCredit: number } {
  if (!lines.length) {
    throw new Error('Journal entry must contain at least two lines.');
  }
  let debitCents = 0;
  let creditCents = 0;
  for (const line of lines) {
    if (line.debit < 0 || line.credit < 0) {
      throw new Error('Journal line debit and credit must be non-negative.');
    }
    if (line.debit > 0 && line.credit > 0) {
      throw new Error(`Account ${line.accountCode} cannot have both debit and credit on the same line.`);
    }
    debitCents += toPaisa(line.debit, `Debit on ${line.accountCode}`);
    creditCents += toPaisa(line.credit, `Credit on ${line.accountCode}`);
  }
  if (debitCents <= 0 || debitCents !== creditCents) {
    throw new Error(
      `Unbalanced double-entry journal: Debit ${fromPaisa(debitCents).toFixed(2)} != Credit ${fromPaisa(creditCents).toFixed(2)}`
    );
  }
  return {
    totalDebit: fromPaisa(debitCents),
    totalCredit: fromPaisa(creditCents),
  };
}

export function assertFiscalYearOpen(
  closedFiscalYears: { fiscalYear: string }[] | undefined,
  fiscalYear: string
): void {
  if (closedFiscalYears?.some((c) => c.fiscalYear === fiscalYear)) {
    throw new Error(
      `Fiscal Year ${fiscalYear} is closed and locked. Post transactions in the active fiscal year.`
    );
  }
}

export function calculateTdsBreakdown(params: {
  baseAmount: number;
  hasVatInvoice: boolean;
  tdsCategory: TdsCategoryCode | 'NONE';
}): {
  baseAmount: number;
  vatAmount: number;
  grossAmount: number;
  tdsRatePercent: number;
  tdsAmount: number;
  netPayable: number;
} {
  const basePaisa = toPaisa(params.baseAmount, 'Base purchase/expense amount');
  if (basePaisa <= 0) {
    throw new Error('Base purchase/expense amount must be greater than 0.');
  }
  const vatPaisa = params.hasVatInvoice ? mulRatePaisa(basePaisa, 13) : 0;
  const grossPaisa = basePaisa + vatPaisa;
  const rule = params.tdsCategory === 'NONE' ? null : NEPAL_TDS_RULES[params.tdsCategory];
  const tdsRatePercent = rule ? rule.ratePercent : 0;
  // In Nepal, TDS is always calculated on the base (excluding 13% VAT)
  const tdsPaisa = tdsRatePercent > 0 ? mulRatePaisa(basePaisa, tdsRatePercent) : 0;
  const netPayablePaisa = grossPaisa - tdsPaisa;

  return {
    baseAmount: fromPaisa(basePaisa),
    vatAmount: fromPaisa(vatPaisa),
    grossAmount: fromPaisa(grossPaisa),
    tdsRatePercent,
    tdsAmount: fromPaisa(tdsPaisa),
    netPayable: fromPaisa(netPayablePaisa),
  };
}
