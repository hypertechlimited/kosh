import {
  computeTagProfitability,
  type Annex13Row,
  type BalanceSheetReport,
  type FinancialSummary,
  type ProfitabilityTagDimension,
  type TrialBalanceRow,
} from '../../core/doubleEntry';
import {
  downloadTextFile,
  escapeCsvCell,
  withUtf8Bom,
} from '../../core/excelExport';
import {
  buildFullGeneralLedgerBinaryPdf,
  buildTrialBalanceBinaryPdf,
  downloadPdfFile,
  type PdfFormatOptions,
} from '../../core/pdfWriter';
import type { calculateSchedule2Depreciation } from '../../core/nepalTaxSuite';
import type {
  CreditNote,
  KoshLedgerState,
  Language,
  PurchaseBill,
  TaxInvoice,
} from '../../core/types';
import type {
  buildIrdPurchaseVatBook,
  buildIrdSalesVatBook,
} from '../../core/doubleEntry';

type Schedule2Result = ReturnType<typeof calculateSchedule2Depreciation>;
type SalesVatBookResult = ReturnType<typeof buildIrdSalesVatBook>;
type PurchaseVatBookResult = ReturnType<typeof buildIrdPurchaseVatBook>;

export function exportReportTabCsv(params: {
  tab: string;
  state: KoshLedgerState;
  tbRows: TrialBalanceRow[];
  balanceSheet: BalanceSheetReport;
  salesVatBook: SalesVatBookResult;
  purchaseVatBook: PurchaseVatBookResult;
  annex13: Annex13Row[];
  maskebariFiltered: {
    invoices: TaxInvoice[];
    creditNotes: CreditNote[];
    purchases: PurchaseBill[];
  };
  schedule2: Schedule2Result;
  profitabilityDim: ProfitabilityTagDimension;
  fyFilter: string;
  summary: FinancialSummary;
}) {
  const {
    tab,
    state,
    tbRows,
    balanceSheet,
    salesVatBook,
    purchaseVatBook,
    annex13,
    maskebariFiltered,
    schedule2,
    profitabilityDim,
    fyFilter,
    summary,
  } = params;

  const row = (cells: Array<string | number | boolean | null | undefined>) =>
    `${cells.map(escapeCsvCell).join(',')}\n`;
  let csv = '';

  if (tab === 'trial') {
    csv = row(['Code', 'Account Name', 'Type', 'Debit (NPR)', 'Credit (NPR)']);
    tbRows.forEach((r) => {
      csv += row([r.accountCode, r.accountName, r.accountType, r.netDebit.toFixed(2), r.netCredit.toFixed(2)]);
    });
  } else if (tab === 'balance') {
    csv = row(['Section', 'Code', 'Account', 'Amount (NPR)']);
    balanceSheet.assets.forEach((a) => {
      csv += row(['Asset', a.code, a.name, a.amount.toFixed(2)]);
    });
    balanceSheet.liabilities.forEach((l) => {
      csv += row(['Liability', l.code, l.name, l.amount.toFixed(2)]);
    });
    balanceSheet.equity.forEach((e) => {
      csv += row(['Equity', e.code, e.name, e.amount.toFixed(2)]);
    });
  } else if (tab === 'sales_vat_book') {
    csv = row(['Date (BS)', 'Date (AD)', 'Doc Type', 'Bill / CN No', 'Customer Name', 'Customer PAN', 'Total Sales (NPR)', 'Non-Taxable / Exempt', 'Taxable Sales', '13% Output VAT', 'Original Bill Ref', 'Status']);
    salesVatBook.rows.forEach((r) => {
      csv += row([r.dateBs, r.dateAd, r.documentType, r.billNo, r.customerName, r.customerPan, r.totalSales.toFixed(2), r.nonTaxableSales.toFixed(2), r.taxableSales.toFixed(2), r.vatAmount.toFixed(2), r.originalRef ?? '', r.status]);
    });
    csv += row(['TOTAL', '', '', '', '', '', salesVatBook.totals.totalSales.toFixed(2), salesVatBook.totals.nonTaxableSales.toFixed(2), salesVatBook.totals.taxableSales.toFixed(2), salesVatBook.totals.vatAmount.toFixed(2), '', '']);
  } else if (tab === 'purchase_vat_book') {
    csv = row(['Date (BS)', 'Date (AD)', 'Doc Type', 'Internal Ref', 'Supplier Bill No', 'Supplier Name', 'Supplier PAN', 'Total Purchase (NPR)', 'Non-VAT / Exempt', 'Taxable Purchase', '13% Input VAT', 'Original Ref']);
    purchaseVatBook.rows.forEach((r) => {
      csv += row([r.dateBs, r.dateAd, r.documentType, r.internalRef, r.supplierInvoiceNo, r.supplierName, r.supplierPan, r.totalPurchase.toFixed(2), r.nonTaxablePurchase.toFixed(2), r.taxablePurchase.toFixed(2), r.vatAmount.toFixed(2), r.originalRef ?? '']);
    });
    csv += row(['TOTAL', '', '', '', '', '', '', purchaseVatBook.totals.totalPurchase.toFixed(2), purchaseVatBook.totals.nonTaxablePurchase.toFixed(2), purchaseVatBook.totals.taxablePurchase.toFixed(2), purchaseVatBook.totals.vatAmount.toFixed(2), '']);
  } else if (tab === 'annex13') {
    csv = row(['PAN/VAT', 'Party Name', 'Role', 'Taxable', 'Exempt', 'VAT 13%', 'Total', 'Exceeds 1L']);
    annex13.forEach((r) => {
      csv += row([r.panVatNo, r.partyName, r.type, r.taxableSalesOrPurchase.toFixed(2), r.exemptAmount.toFixed(2), r.vatAmount.toFixed(2), r.totalAmount.toFixed(2), r.totalAmount >= 100000 ? 'Yes' : 'No']);
    });
  } else if (tab === 'maskebari') {
    csv = row(['Register', 'Bill No', 'Date BS', 'Party', 'PAN', 'Taxable', 'VAT 13%', 'Total']);
    maskebariFiltered.invoices.forEach((i) => {
      csv += row(['Sales', i.billNo, i.dateBs, i.customerName, i.customerPan || 'N/A', i.taxableAmount.toFixed(2), i.vatAmount.toFixed(2), i.totalAmount.toFixed(2)]);
    });
    maskebariFiltered.purchases.forEach((p) => {
      csv += row(['Purchase', p.billRefNo, p.dateBs, p.supplierName, p.supplierPan || 'N/A', p.baseAmount.toFixed(2), p.vatAmount.toFixed(2), p.grossAmount.toFixed(2)]);
    });
  } else if (tab === 'assets') {
    csv = row(['Code', 'Name', 'Pool', 'Rate %', 'Cost Basis', 'Accumulated Dep', 'Opening WDV', 'Projected Dep']);
    schedule2.rows.forEach((r) => {
      csv += row([r.asset.assetCode, r.asset.name, r.asset.pool, r.asset.ratePercent, r.asset.costBasis.toFixed(2), r.asset.accumulatedDepreciation.toFixed(2), r.wdvOpening.toFixed(2), r.annualDepreciation.toFixed(2)]);
    });
  } else if (tab === 'journal') {
    csv = row(['Voucher No', 'Date BS', 'Fiscal Year', 'Source', 'Narration', 'Account Code', 'Debit', 'Credit']);
    state.journalEntries.forEach((j) => {
      j.lines.forEach((l) => {
        csv += row([j.voucherNo, j.dateBs, j.fiscalYear, j.sourceType, j.narration, l.accountCode, l.debit.toFixed(2), l.credit.toFixed(2)]);
      });
    });
  } else if (tab === 'closing') {
    csv = row(['Closed FY', 'Next FY', 'Closing Date BS', 'Closing Voucher', 'Net Profit Transferred', 'Total Assets', 'Total Liabilities', 'Total Equity']);
    (state.closedFiscalYears ?? []).forEach((c) => {
      csv += row([c.fiscalYear, c.nextFiscalYear, c.closedDateBs, c.closingVoucherNo, c.netProfitTransferred.toFixed(2), c.totalAssets.toFixed(2), c.totalLiabilities.toFixed(2), c.totalEquity.toFixed(2)]);
    });
  } else if (tab === 'profitability') {
    const profRows = computeTagProfitability(
      state,
      profitabilityDim,
      fyFilter === 'ALL' ? undefined : fyFilter
    );
    csv = row(['Dimension', 'Tag', 'Invoices', 'Credit Notes', 'Net Revenue (Excl Tax)', 'COGS', 'Gross Profit', 'Margin %', 'Gross Billed']);
    profRows.forEach((r) => {
      csv += row([profitabilityDim, r.tag, r.invoiceCount, r.creditNoteCount, r.netSalesRevenue.toFixed(2), r.cogsAmount.toFixed(2), r.grossProfit.toFixed(2), r.marginPercent.toFixed(1), r.grossBilledInclTax.toFixed(2)]);
    });
  } else {
    csv = row(['Metric', 'Amount (NPR)']) +
      row(['Gross Sales', summary.totalRevenue.toFixed(2)]) +
      row(['Sales Returns', summary.salesReturns.toFixed(2)]) +
      row(['Net Sales', summary.netSales.toFixed(2)]) +
      row(['Total Expenses', summary.totalExpenses.toFixed(2)]) +
      row(['Net Profit', summary.netProfit.toFixed(2)]);
  }

  downloadTextFile(
    `kosh-${tab}-${state.company.fiscalYear.replace('/', '-')}.csv`,
    withUtf8Bom(csv),
    'text/csv;charset=utf-8;'
  );
}

export function downloadTrialPdfReport(params: {
  state: KoshLedgerState;
  language: Language;
  scopeLabel: string;
  rangeFileSuffix: string;
  tb: { rows: TrialBalanceRow[]; totalDebit: number; totalCredit: number; isBalanced: boolean };
  options?: PdfFormatOptions;
}) {
  const { state, language, scopeLabel, rangeFileSuffix, tb, options } = params;
  const bytes = buildTrialBalanceBinaryPdf({
    company: state.company,
    language,
    scopeLabel,
    voucherCount: state.journalEntries.length,
    rows: tb.rows,
    totalDebit: tb.totalDebit,
    totalCredit: tb.totalCredit,
    isBalanced: tb.isBalanced,
    dateAd: state.company.activeDateAd,
    options,
  });
  downloadPdfFile(`kosh-trial-balance-${rangeFileSuffix}.pdf`, bytes);
}

export function downloadGlPdfReport(params: {
  state: KoshLedgerState;
  language: Language;
  scopeLabel: string;
  rangeFileSuffix: string;
  fyFilter: string;
  dateFromAd: string;
  dateToAd: string;
  options?: PdfFormatOptions;
}) {
  const { state, language, scopeLabel, rangeFileSuffix, fyFilter, dateFromAd, dateToAd, options } = params;
  const bytes = buildFullGeneralLedgerBinaryPdf({
    company: state.company,
    language,
    scopeLabel,
    accounts: state.accounts,
    journalEntries: state.journalEntries,
    fiscalYear: fyFilter === 'ALL' ? undefined : fyFilter,
    fromDateAd: dateFromAd || undefined,
    toDateAd: dateToAd || undefined,
    dateAd: state.company.activeDateAd,
    options,
  });
  downloadPdfFile(`kosh-general-ledger-${rangeFileSuffix}.pdf`, bytes);
}

export async function printTrialPdfReport(params: {
  state: KoshLedgerState;
  language: Language;
  scopeLabel: string;
  rangeFileSuffix: string;
  tb: { rows: TrialBalanceRow[]; totalDebit: number; totalCredit: number; isBalanced: boolean };
  options?: PdfFormatOptions;
}) {
  const { state, language, scopeLabel, rangeFileSuffix, tb, options } = params;
  const { buildTrialBalancePdfHtml, printSanitizedHtmlReport } = await import('../../core/ledgerPdfExport');
  const html = buildTrialBalancePdfHtml({
    company: state.company,
    language,
    scopeLabel,
    voucherCount: state.journalEntries.length,
    rows: tb.rows,
    totalDebit: tb.totalDebit,
    totalCredit: tb.totalCredit,
    isBalanced: tb.isBalanced,
    dateAd: state.company.activeDateAd,
    options,
  });
  printSanitizedHtmlReport({
    rawHtml: html,
    title: `kosh-trial-balance-${rangeFileSuffix}`,
    format: 'a4',
  });
}

export async function printGlPdfReport(params: {
  state: KoshLedgerState;
  language: Language;
  scopeLabel: string;
  rangeFileSuffix: string;
  fyFilter: string;
  dateFromAd: string;
  dateToAd: string;
  options?: PdfFormatOptions;
}) {
  const { state, language, scopeLabel, rangeFileSuffix, fyFilter, dateFromAd, dateToAd, options } = params;
  const { buildFullGeneralLedgerPdfHtml, printSanitizedHtmlReport } = await import('../../core/ledgerPdfExport');
  const html = buildFullGeneralLedgerPdfHtml({
    company: state.company,
    language,
    scopeLabel,
    accounts: state.accounts,
    journalEntries: state.journalEntries,
    fiscalYear: fyFilter === 'ALL' ? undefined : fyFilter,
    fromDateAd: dateFromAd || undefined,
    toDateAd: dateToAd || undefined,
    dateAd: state.company.activeDateAd,
    options,
  });
  printSanitizedHtmlReport({
    rawHtml: html,
    title: `kosh-general-ledger-${rangeFileSuffix}`,
    format: 'a4',
  });
}

