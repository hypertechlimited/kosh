import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Download, Eye, FileDown, FileSpreadsheet, Plus, Printer, SlidersHorizontal } from 'lucide-react';
import {
  adToBs,
  formatBsDisplay,
  formatFiscalYear,
  formatNpr,
  getFiscalYearBsMonths,
  resolveActiveDateAd,
} from '../core/bikramSambat';
import {
  buildAnnex13Summary,
  buildIrdPurchaseVatBook,
  buildIrdSalesVatBook,
  computeAccountLedger,
  computeBalanceSheet,
  computeFinancialSummary,
  computeMonthlyVatMaskebari,
  computeTagProfitability,
  computeTrialBalance,
  roundPaisa,
  type ProfitabilityTagDimension,
} from '../core/doubleEntry';
import { PostManualJournalInput } from '../core/fiscalClosingEngine';
import {
  buildGeneralLedgerCsv,
  buildGeneralLedgerXlsx,
  buildIrdFilingPackWorkbook,
  buildTrialBalanceCsv,
  buildTrialBalanceXlsx,
  downloadTextFile,
  escapeCsvCell,
  withUtf8Bom,
  type ReportExportPeriod,
} from '../core/excelExport';
import { downloadBinaryFile } from '../core/xlsxWriter';
import {
  buildFullGeneralLedgerBinaryPdf,
  buildTrialBalanceBinaryPdf,
  downloadPdfFile,
  type PdfFormatOptions,
} from '../core/pdfWriter';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import { AccountDrillDownDrawer } from './reports/AccountDrillDownDrawer';
import { AddGlAccountModal } from './reports/AddGlAccountModal';
import { Annex13Section } from './reports/Annex13Section';
import { BalanceSheetSection } from './reports/BalanceSheetSection';
import { FilingExportsBar } from './reports/FilingExportsBar';
import { FixedAssetModals } from './reports/FixedAssetModals';
import { MaskebariSection } from './reports/MaskebariSection';
import { ReportPdfExportModal } from './reports/ReportPdfExportModal';
import { PurchaseVatBookSection, SalesVatBookSection } from './reports/VatBooksSection';
import { calculateSchedule2Depreciation } from '../core/nepalTaxSuite';
import {
  Account,
  FixedAsset,
  KoshLedgerState,
  Language,
  TaxAssetPool,
} from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { Button, DataTable, SegmentedTabs, SelectField, Skeleton, StatusLabel, TextField } from './ui';

const FiscalYearSummaryPrintModal = lazy(() =>
  import('./reports/FiscalYearSummaryPrintModal').then((m) => ({
    default: m.FiscalYearSummaryPrintModal,
  }))
);
const Schedule2AssetsSection = lazy(() =>
  import('./reports/Schedule2AssetsSection').then((m) => ({
    default: m.Schedule2AssetsSection,
  }))
);
const TagProfitabilitySection = lazy(() =>
  import('./reports/TagProfitabilitySection').then((m) => ({
    default: m.TagProfitabilitySection,
  }))
);
const JournalBookSection = lazy(() =>
  import('./JournalBookSection').then((m) => ({
    default: m.JournalBookSection,
  }))
);
const AuditReportPanel = lazy(() =>
  import('./reports/AuditReportPanel').then((m) => ({
    default: m.AuditReportPanel,
  }))
);
const YearEndClosingSection = lazy(() =>
  import('./YearEndClosingSection').then((m) => ({
    default: m.YearEndClosingSection,
  }))
);
const InventoryValuationSection = lazy(() =>
  import('./reports/InventoryValuationSection').then((m) => ({
    default: m.InventoryValuationSection,
  }))
);

interface ReportsViewProps {
  state: KoshLedgerState;
  language?: Language;
  activeOperatorName?: string;
  activeStaffRoleLabel?: string;
  requestedSubTab?: string;
  focusTarget?: string;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onAddFixedAsset: (input: {
    name: string;
    pool: TaxAssetPool;
    acquiredDateAd: string;
    costBasis: number;
    usefulLifeYears?: number;
  }) => void;
  onRunDepreciation: () => void;
  onDisposeFixedAsset?: (input: {
    assetId: string;
    disposalProceeds: number;
    paymentMethod: 'CASH' | 'BANK_QR';
    reasonDetail: string;
  }) => void;
  onCreateCustomAccount?: (input: {
    code: string;
    name: string;
    nameNe?: string;
    type: Account['type'];
  }) => void;
  onPostManualJournal: (input: PostManualJournalInput) => void;
  onCloseFiscalYear: (allowPendingCbms: boolean) => void;
}

type ReportsTab =
  | 'trial'
  | 'pnl'
  | 'profitability'
  | 'balance'
  | 'journal'
  | 'maskebari'
  | 'sales_vat_book'
  | 'purchase_vat_book'
  | 'annex13'
  | 'assets'
  | 'valuation'
  | 'audit'
  | 'closing';

function mapReportsTab(req?: string): ReportsTab {
  if (req === 'ledger' || req === 'trial') return 'trial';
  if (req === 'ca-audit' || req === 'audit') return 'audit';
  if (req === 'stock-valuation' || req === 'inventory-valuation' || req === 'valuation') return 'valuation';
  if (
    req === 'pnl' ||
    req === 'profitability' ||
    req === 'balance' ||
    req === 'journal' ||
    req === 'maskebari' ||
    req === 'sales_vat_book' ||
    req === 'purchase_vat_book' ||
    req === 'annex13' ||
    req === 'assets' ||
    req === 'closing'
  ) {
    return req;
  }
  return 'trial';
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  state,
  language = 'en',
  activeOperatorName,
  activeStaffRoleLabel,
  requestedSubTab,
  focusTarget,
  onOpenGuide,
  onAddFixedAsset,
  onRunDepreciation,
  onDisposeFixedAsset,
  onCreateCustomAccount,
  onPostManualJournal,
  onCloseFiscalYear,
}) => {
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const [tab, setTab] = useState<ReportsTab>(mapReportsTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setTab(mapReportsTab(requestedSubTab));
    }
  }, [requestedSubTab]);

  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [dateFromAd, setDateFromAd] = useState<string>('');
  const [dateToAd, setDateToAd] = useState<string>('');
  const [profitabilityDim, setProfitabilityDim] = useState<ProfitabilityTagDimension>('salesman');

  // Monthly Maskebari & VAT Books filters
  const [maskebariFy, setMaskebariFy] = useState<string>(state.company.fiscalYear);
  const [maskebariMonth, setMaskebariMonth] = useState<string>('ALL');
  useEffect(() => {
    setMaskebariFy(state.company.fiscalYear);
    setMaskebariMonth('ALL');
  }, [state.company.fiscalYear]);

  // Annex 13 threshold filter
  const [annexThresholdOnly, setAnnexThresholdOnly] = useState(false);

  // Account Khata drilldown drawer
  const [khataCode, setKhataCode] = useState<string | null>(null);
  useEffect(() => {
    if (focusTarget && focusTarget.startsWith('gl-')) {
      const code = focusTarget.slice(3);
      if (state.accounts.some((a) => a.code === code)) {
        setKhataCode(code);
      }
    }
  }, [focusTarget, state.accounts]);
  const [showFySummaryPrint, setShowFySummaryPrint] = useState(false);
  const [pdfModalTarget, setPdfModalTarget] = useState<'TB' | 'GL' | null>(null);

  // Add Custom GL Account modal
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accNameNe, setAccNameNe] = useState('');
  const [accType, setAccType] = useState<Account['type']>('EXPENSE');
  const [accError, setAccError] = useState('');

  // Fixed asset modal state
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [assetName, setAssetName] = useState('');
  const [assetPool, setAssetPool] = useState<TaxAssetPool>('B');
  const [assetDateAd, setAssetDateAd] = useState(activeDateAd);
  useEffect(() => {
    setAssetDateAd(activeDateAd);
  }, [activeDateAd]);
  const [assetCost, setAssetCost] = useState('85000');
  const [assetLife, setAssetLife] = useState('5');
  const [assetError, setAssetError] = useState('');
  const [depError, setDepError] = useState('');

  // Asset disposal modal state
  const [disposeTarget, setDisposeTarget] = useState<FixedAsset | null>(null);
  const [disposeProceeds, setDisposeProceeds] = useState('0');
  const [disposeMode, setDisposeMode] = useState<'BANK_QR' | 'CASH'>('BANK_QR');
  const [disposeReason, setDisposeReason] = useState('');
  const [disposeError, setDisposeError] = useState('');

  const availableFys = useMemo(() => {
    const set = new Set<string>([state.company.fiscalYear]);
    state.journalEntries.forEach((j) => set.add(j.fiscalYear));
    return Array.from(set).sort().reverse();
  }, [state.company.fiscalYear, state.journalEntries]);

  const bsMonthOptions = useMemo(
    () => getFiscalYearBsMonths(maskebariFy),
    [maskebariFy]
  );

  const exportPeriod: ReportExportPeriod = useMemo(
    () => ({
      fiscalYear: fyFilter,
      fromDateAd: dateFromAd || undefined,
      toDateAd: dateToAd || undefined,
      excludeClosingEntries: fyFilter !== 'ALL',
    }),
    [fyFilter, dateFromAd, dateToAd]
  );

  const tbOptions = useMemo(
    () => ({
      fiscalYear: fyFilter === 'ALL' ? undefined : fyFilter,
      excludeClosingEntries: fyFilter !== 'ALL',
      fromDateAd: dateFromAd || undefined,
      toDateAd: dateToAd || undefined,
    }),
    [fyFilter, dateFromAd, dateToAd]
  );

  const tb = useMemo(
    () => computeTrialBalance(state.accounts, state.journalEntries, tbOptions),
    [state.accounts, state.journalEntries, tbOptions]
  );
  const summary = useMemo(
    () =>
      computeFinancialSummary(
        state.accounts,
        state.journalEntries,
        state.purchases,
        tbOptions
      ),
    [state.accounts, state.journalEntries, state.purchases, tbOptions]
  );
  const maskebariReport = useMemo(
    () => computeMonthlyVatMaskebari(state, maskebariFy, maskebariMonth),
    [state, maskebariFy, maskebariMonth]
  );
  const salesVatBook = useMemo(
    () => buildIrdSalesVatBook(state.invoices, state.creditNotes, maskebariFy, maskebariMonth),
    [state.invoices, state.creditNotes, maskebariFy, maskebariMonth]
  );
  const purchaseVatBook = useMemo(
    () => buildIrdPurchaseVatBook(state.purchases, state.debitNotes ?? [], maskebariFy, maskebariMonth),
    [state.purchases, state.debitNotes, maskebariFy, maskebariMonth]
  );
  const balanceSheet = useMemo(
    () => computeBalanceSheet(state.accounts, state.journalEntries, state.purchases),
    [state.accounts, state.journalEntries, state.purchases]
  );
  const annex13 = useMemo(() => {
    const all = buildAnnex13Summary(
      state.invoices,
      state.creditNotes,
      state.purchases,
      state.debitNotes ?? []
    );
    return annexThresholdOnly
      ? all.filter((r) => r.totalAmount >= 100000)
      : all;
  }, [state.invoices, state.creditNotes, state.purchases, state.debitNotes, annexThresholdOnly]);

  const schedule2 = useMemo(
    () => calculateSchedule2Depreciation(state.fixedAssets ?? [], state.company.fiscalYear),
    [state.fixedAssets, state.company.fiscalYear]
  );

  const disposedAssets = useMemo(
    () => (state.fixedAssets ?? []).filter((a) => a.isDisposed),
    [state.fixedAssets]
  );

  const khataLedger = useMemo(() => {
    if (!khataCode) return null;
    return computeAccountLedger(khataCode, state.accounts, state.journalEntries, {
      fiscalYear: fyFilter === 'ALL' ? undefined : fyFilter,
      fromDateAd: dateFromAd || undefined,
      toDateAd: dateToAd || undefined,
    });
  }, [khataCode, state.accounts, state.journalEntries, fyFilter, dateFromAd, dateToAd]);

  const maskebariFiltered = useMemo(() => {
    const match = (fy: string, dateBs: string) =>
      fy === maskebariFy &&
      (maskebariMonth === 'ALL' || dateBs.startsWith(maskebariMonth));
    return {
      invoices: state.invoices.filter((i) => match(i.fiscalYear, i.dateBs)),
      creditNotes: state.creditNotes.filter((c) => match(c.fiscalYear, c.dateBs)),
      purchases: state.purchases.filter((p) => match(p.fiscalYear, p.dateBs)),
      debitNotes: (state.debitNotes ?? []).filter((d) => match(d.fiscalYear, d.dateBs)),
    };
  }, [state, maskebariFy, maskebariMonth]);

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    setAssetError('');
    const parsedCost = parseStrictAmount(assetCost, { allowZero: false });
    if (!parsedCost.ok) {
      setAssetError(tx(language, `Cost basis: ${parsedCost.error}`, `लागत मूल्य: ${parsedCost.error}`));
      return;
    }
    const parsedLife = assetPool === 'E'
      ? parseStrictAmount(assetLife, { allowZero: false, maxDecimals: 0 })
      : null;
    if (parsedLife && !parsedLife.ok) {
      setAssetError(tx(language, `Useful life (years): ${parsedLife.error}`, `उपयोगी आयु (वर्ष): ${parsedLife.error}`));
      return;
    }
    try {
      onAddFixedAsset({
        name: assetName,
        pool: assetPool,
        acquiredDateAd: assetDateAd,
        costBasis: parsedCost.value,
        usefulLifeYears: parsedLife ? parsedLife.value : undefined,
      });
      setAssetName('');
      setShowAddAsset(false);
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : tx(language, 'Unable to register fixed asset.', 'स्थिर सम्पत्ति दर्ता गर्न सकिएन।'));
    }
  };

  const handleTriggerDepreciation = () => {
    setDepError('');
    try {
      onRunDepreciation();
    } catch (err) {
      setDepError(err instanceof Error ? err.message : tx(language, 'Unable to post Schedule 2 depreciation.', 'अनुसूची २ ह्रासकट्टी प्रविष्ट गर्न सकिएन।'));
    }
  };

  const handleConfirmDispose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disposeTarget || !onDisposeFixedAsset) return;
    setDisposeError('');
    const parsedProceeds = parseStrictAmount(disposeProceeds, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedProceeds.ok) {
      setDisposeError(tx(language, `Disposal proceeds: ${parsedProceeds.error}`, `बिक्री रकम: ${parsedProceeds.error}`));
      return;
    }
    try {
      onDisposeFixedAsset({
        assetId: disposeTarget.id,
        disposalProceeds: parsedProceeds.value,
        paymentMethod: disposeMode,
        reasonDetail: disposeReason,
      });
      setDisposeTarget(null);
      setDisposeReason('');
    } catch (err) {
      setDisposeError(err instanceof Error ? err.message : tx(language, 'Unable to dispose asset.', 'सम्पत्ति बिक्री/निस्क्रिय गर्न सकिएन।'));
    }
  };

  const handleSaveCustomAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateCustomAccount) return;
    setAccError('');
    try {
      onCreateCustomAccount({
        code: accCode,
        name: accName,
        nameNe: accNameNe,
        type: accType,
      });
      setAccCode('');
      setAccName('');
      setAccNameNe('');
      setShowAddAccount(false);
    } catch (err) {
      setAccError(err instanceof Error ? err.message : tx(language, 'Unable to create GL account.', 'GL खाता बनाउन सकिएन।'));
    }
  };

  const exportCsv = () => {
    const row = (cells: Array<string | number | boolean | null | undefined>) =>
      `${cells.map(escapeCsvCell).join(',')}\n`;
    let csv = '';
    if (tab === 'trial') {
      csv = row(['Code', 'Account Name', 'Type', 'Debit (NPR)', 'Credit (NPR)']);
      tb.rows.forEach((r) => {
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
  };

  const exportExcelPack = () => {
    const workbookXml = buildIrdFilingPackWorkbook(state, maskebariMonth);
    const suffix = maskebariMonth && maskebariMonth !== 'ALL' ? `-${maskebariMonth}` : '';
    downloadTextFile(
      `kosh-ird-filing-pack-${state.company.fiscalYear.replace('/', '-')}${suffix}.xls`,
      workbookXml,
      'application/vnd.ms-excel;charset=utf-8;'
    );
  };

  const rangeFileSuffix = (() => {
    const fyPart = (fyFilter !== 'ALL' ? fyFilter : state.company.fiscalYear).replace('/', '-');
    if (dateFromAd || dateToAd) {
      return `${fyPart}-${dateFromAd || 'start'}-to-${dateToAd || 'latest'}`;
    }
    return fyPart;
  })();

  const handleExportTrialCsv = () => {
    downloadTextFile(
      `kosh-trial-balance-${rangeFileSuffix}.csv`,
      buildTrialBalanceCsv(state, exportPeriod),
      'text/csv;charset=utf-8;'
    );
  };

  const handleExportTrialXlsx = () => {
    downloadBinaryFile(
      `kosh-trial-balance-${rangeFileSuffix}.xlsx`,
      buildTrialBalanceXlsx(state, exportPeriod),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  const handleExportGlCsv = () => {
    downloadTextFile(
      `kosh-general-ledger-${rangeFileSuffix}.csv`,
      buildGeneralLedgerCsv(state, exportPeriod),
      'text/csv;charset=utf-8;'
    );
  };

  const handleExportGlXlsx = () => {
    downloadBinaryFile(
      `kosh-general-ledger-${rangeFileSuffix}.xlsx`,
      buildGeneralLedgerXlsx(state, exportPeriod),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  const reportScopeLabel =
    fyFilter === 'ALL'
      ? `Cumulative · FY ${state.company.fiscalYear}`
      : `FY ${fyFilter}${dateFromAd || dateToAd ? ` (${dateFromAd || 'start'} to ${dateToAd || 'latest'})` : ''}`;

  const handleDownloadTrialPdf = (options?: PdfFormatOptions) => {
    const bytes = buildTrialBalanceBinaryPdf({
      company: state.company,
      language,
      scopeLabel: reportScopeLabel,
      voucherCount: state.journalEntries.length,
      rows: tb.rows,
      totalDebit: tb.totalDebit,
      totalCredit: tb.totalCredit,
      isBalanced: tb.isBalanced,
      dateAd: state.company.activeDateAd,
      options,
    });
    downloadPdfFile(`kosh-trial-balance-${rangeFileSuffix}.pdf`, bytes);
  };

  const handleDownloadGlPdf = (options?: PdfFormatOptions) => {
    const bytes = buildFullGeneralLedgerBinaryPdf({
      company: state.company,
      language,
      scopeLabel: reportScopeLabel,
      accounts: state.accounts,
      journalEntries: state.journalEntries,
      fiscalYear: fyFilter === 'ALL' ? undefined : fyFilter,
      fromDateAd: dateFromAd || undefined,
      toDateAd: dateToAd || undefined,
      dateAd: state.company.activeDateAd,
      options,
    });
    downloadPdfFile(`kosh-general-ledger-${rangeFileSuffix}.pdf`, bytes);
  };

  const handleExportTrialPdf = async (options?: PdfFormatOptions) => {
    const { buildTrialBalancePdfHtml, printSanitizedHtmlReport } = await import('../core/ledgerPdfExport');
    const html = buildTrialBalancePdfHtml({
      company: state.company,
      language,
      scopeLabel: reportScopeLabel,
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
  };

  const handleExportGlPdf = async (options?: PdfFormatOptions) => {
    const { buildFullGeneralLedgerPdfHtml, printSanitizedHtmlReport } = await import('../core/ledgerPdfExport');
    const html = buildFullGeneralLedgerPdfHtml({
      company: state.company,
      language,
      scopeLabel: reportScopeLabel,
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
  };

  const applyLast30DaysPreset = () => {
    const end = new Date(`${activeDateAd}T12:00:00Z`);
    const start = new Date(end.getTime() - 29 * 86400000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const startIso = `${start.getUTCFullYear()}-${pad(start.getUTCMonth() + 1)}-${pad(start.getUTCDate())}`;
    setDateFromAd(startIso);
    setDateToAd(activeDateAd);
  };

  const disposeWdv = disposeTarget
    ? roundPaisa(Math.max(0, disposeTarget.costBasis - disposeTarget.accumulatedDepreciation))
    : 0;
  const disposeLastInPool = disposeTarget
    ? (state.fixedAssets ?? []).filter(
        (a) => !a.isDisposed && a.id !== disposeTarget.id && a.pool === disposeTarget.pool
      ).length === 0
    : false;

  const isVatPeriodTab =
    tab === 'maskebari' || tab === 'sales_vat_book' || tab === 'purchase_vat_book';

  return (
    <div className="space-y-4">
      <div className="space-y-3 no-print">
        <SegmentedTabs
          size="xs"
          value={tab}
          onChange={setTab}
          ariaLabel={tx(language, 'Financial reports', 'वित्तीय प्रतिवेदनहरू')}
          items={[
            { id: 'trial', label: tx(language, 'Trial Balance', 'सन्तुलन परीक्षण') },
            { id: 'pnl', label: tx(language, 'P&L', 'नाफा-नोक्सान') },
            { id: 'profitability', label: tx(language, 'By Tag', 'ट्याग नाफा') },
            { id: 'balance', label: tx(language, 'Balance Sheet', 'वासलात') },
            { id: 'journal', label: tx(language, 'Journal', 'जर्नल') },
            { id: 'sales_vat_book', label: tx(language, 'Sales VAT', 'बिक्री खाता') },
            { id: 'purchase_vat_book', label: tx(language, 'Purchase VAT', 'खरिद खाता') },
            { id: 'maskebari', label: tx(language, 'Maskebari', 'मास्केबारी') },
            { id: 'annex13', label: tx(language, 'Annex 13', 'अनुसूची १३') },
            { id: 'assets', label: tx(language, 'Fixed Assets', 'स्थिर सम्पत्ति') },
            { id: 'valuation', label: tx(language, 'Stock Valuation', 'स्टक मूल्यांकन') },
            { id: 'audit', label: tx(language, 'CA Audit', 'CA अडिट') },
            { id: 'closing', label: tx(language, 'Year-End Close', 'वर्ष बन्द') },
          ]}
        />

        <div className="flex flex-wrap items-end justify-between gap-2.5">
          <div className="flex flex-wrap items-end gap-2.5">
            {(tab === 'trial' || tab === 'pnl' || tab === 'profitability' || tab === 'journal') && (
              <>
                <div className="min-w-44">
                  <SelectField
                    id="rep-fy-filter"
                    label={tx(language, 'Fiscal Year', 'आर्थिक वर्ष')}
                    value={fyFilter}
                    onChange={(e) => setFyFilter(e.target.value)}
                  >
                    <option value="ALL">{tx(language, 'All Cumulative', 'सबै एकीकृत')}</option>
                    {availableFys.map((fy) => (
                      <option key={fy} value={fy}>
                        {tx(language, `FY ${fy} (Pre-Close)`, `आ.व. ${fy}`)}
                      </option>
                    ))}
                  </SelectField>
                </div>
                {(tab === 'trial' || tab === 'pnl') && (
                  <>
                    <div className="w-36">
                      <TextField
                        id="rep-from-date"
                        type="date"
                        label={tx(language, 'From (AD)', 'देखि (ई.सं.)')}
                        value={dateFromAd}
                        onChange={(e) => setDateFromAd(e.target.value)}
                        hint={dateFromAd ? formatBsDisplay(adToBs(dateFromAd).formatted, language) : undefined}
                      />
                    </div>
                    <div className="w-36">
                      <TextField
                        id="rep-to-date"
                        type="date"
                        label={tx(language, 'To (AD)', 'सम्म (ई.सं.)')}
                        value={dateToAd}
                        onChange={(e) => setDateToAd(e.target.value)}
                        hint={dateToAd ? formatBsDisplay(adToBs(dateToAd).formatted, language) : undefined}
                      />
                    </div>
                    <div className="flex items-center gap-1 pb-0.5">
                      <Button size="xs" variant="secondary" onClick={applyLast30DaysPreset}>
                        {tx(language, '30d', '३० दिन')}
                      </Button>
                      {(dateFromAd || dateToAd) && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            setDateFromAd('');
                            setDateToAd('');
                          }}
                        >
                          {tx(language, 'Clear', 'हटाउनुहोस्')}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
            {onOpenGuide && (
              <HowItWorksLink
                topic={
                  tab === 'assets'
                    ? 'payroll_assets'
                    : tab === 'closing'
                      ? 'safety'
                      : 'reports'
                }
                language={language}
                onOpenGuide={onOpenGuide}
              />
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(tab === 'sales_vat_book' || tab === 'purchase_vat_book') && (
              <Button size="sm" variant="primary" onClick={() => window.print()} className="whitespace-nowrap">
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Print Register', 'खाता प्रिन्ट')}
              </Button>
            )}
            <FilingExportsBar
              state={state}
              language={language}
              fiscalYear={fyFilter}
              exportPeriod={exportPeriod}
              onExportExcel={exportExcelPack}
              onExportCsv={exportCsv}
              onOpenFySummaryPrint={() => setShowFySummaryPrint(true)}
              onPrintRegister={
                tab === 'sales_vat_book' || tab === 'purchase_vat_book'
                  ? undefined
                  : () => window.print()
              }
            />
          </div>
        </div>
      </div>

      {/* Period Filter Bar for VAT Maskebari & IRD VAT Books */}
      {isVatPeriodTab && (
        <section className="bg-surface-panel border border-border-hairline rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
          <div className="text-xs">
            <span className="font-semibold text-ink-primary">
              {tx(language, 'IRD Bikram Sambat Tax Period:', 'IRD बि.सं. कर अवधि:')}
            </span>{' '}
            <span className="text-ink-secondary">
              {tx(
                language,
                'Filter Sales VAT Book, Purchase VAT Book, and Maskebari.',
                'बिक्री खाता, खरिद खाता र मास्केबारी फिल्टर गर्नुहोस्।'
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <div className="min-w-32">
              <SelectField
                id="rep-vat-fy"
                label={tx(language, 'Fiscal Year', 'आर्थिक वर्ष')}
                value={maskebariFy}
                onChange={(e) => {
                  setMaskebariFy(e.target.value);
                  setMaskebariMonth('ALL');
                }}
              >
                {availableFys.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="min-w-52">
              <SelectField
                id="rep-vat-month"
                label={tx(language, 'BS Tax Month', 'बि.सं. महिना')}
                value={maskebariMonth}
                onChange={(e) => setMaskebariMonth(e.target.value)}
              >
                <option value="ALL">{tx(language, 'Full Fiscal Year (12 Months)', 'पूरा आर्थिक वर्ष (१२ महिना)')}</option>
                {bsMonthOptions.map((m) => (
                  <option key={m.prefix} value={m.prefix}>
                    {m.label} ({m.prefix})
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
        </section>
      )}

      {tab === 'sales_vat_book' && (
        <SalesVatBookSection
          legalName={state.company.legalName}
          panVatNo={state.company.panVatNo}
          maskebariFy={maskebariFy}
          maskebariMonth={maskebariMonth}
          language={language}
          salesVatBook={salesVatBook}
        />
      )}

      {tab === 'purchase_vat_book' && (
        <PurchaseVatBookSection
          legalName={state.company.legalName}
          panVatNo={state.company.panVatNo}
          maskebariFy={maskebariFy}
          maskebariMonth={maskebariMonth}
          language={language}
          purchaseVatBook={purchaseVatBook}
        />
      )}

      {tab === 'trial' && (
        <section
          id="gl-reports-card"
          className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'gl-reports-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                {tx(language, 'Trial Balance', 'सन्तुलन परीक्षण (Trial Balance)')} (
                {fyFilter === 'ALL'
                  ? tx(language, `Cumulative · Active FY ${state.company.fiscalYear}`, `एकीकृत · सक्रिय आ.व. ${state.company.fiscalYear}`)
                  : tx(language, `FY ${fyFilter} Operational`, `आ.व. ${fyFilter} सञ्चालन`)}
                )
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {state.journalEntries.length} {tx(language, 'posted vouchers · Status:', 'भौचर प्रविष्ट · अवस्था:')}{' '}
                <StatusLabel tone={tb.isBalanced ? 'positive' : 'critical'} className="align-middle">
                  {tb.isBalanced
                    ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                    : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
                </StatusLabel>{' '}
                · {tx(language, 'Click any account to inspect its running Khata ledger.', 'खाता विवरण हेर्न कुनै पनि लेजरमा क्लिक गर्नुहोस्।')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              <Button size="xs" variant="secondary" onClick={handleExportTrialCsv}>
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'TB CSV', 'TB CSV')}
              </Button>
              <Button size="xs" variant="secondary" onClick={handleExportTrialXlsx}>
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'TB XLSX', 'TB XLSX')}
              </Button>
              <Button size="xs" variant="secondary" onClick={handleExportGlCsv}>
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'GL CSV', 'GL CSV')}
              </Button>
              <Button size="xs" variant="secondary" onClick={handleExportGlXlsx}>
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'GL XLSX', 'GL XLSX')}
              </Button>
              <Button size="xs" variant="primary" onClick={() => handleDownloadTrialPdf()}>
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'TB PDF', 'TB PDF')}
              </Button>
              <Button size="xs" variant="secondary" onClick={() => handleDownloadGlPdf()}>
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'GL PDF', 'GL PDF')}
              </Button>
              <Button size="xs" variant="subtle" onClick={() => setPdfModalTarget('TB')}>
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'PDF Options', 'PDF विकल्प')}
              </Button>
              {onCreateCustomAccount && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setAccError('');
                    setShowAddAccount(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Add GL Account', 'नयाँ GL खाता')}
                </Button>
              )}
            </div>
          </div>

          <DataTable
            caption={tx(language, 'Trial Balance', 'सन्तुलन परीक्षण')}
            rows={tb.rows}
            rowKey={(row) => row.accountCode}
            onRowClick={(row) => setKhataCode(row.accountCode)}
            showFooter
            emptyTitle={tx(language, 'No posted vouchers in the selected scope.', 'छानिएको दायरामा कुनै भौचर छैन।')}
            columns={[
              {
                key: 'code',
                header: tx(language, 'Code', 'कोड'),
                muted: true,
                cell: (row) => <span className="font-mono">{row.accountCode}</span>,
              },
              {
                key: 'name',
                header: tx(language, 'Account Head', 'खाताको शीर्षक'),
                primary: true,
                cell: (row) => (language === 'ne' ? row.accountNameNe : row.accountName),
              },
              {
                key: 'class',
                header: tx(language, 'Class', 'वर्ग'),
                muted: true,
                cell: (row) => row.accountType,
              },
              {
                key: 'debit',
                header: tx(language, 'Net Debit (NPR)', 'खुद डेबिट (रु)'),
                align: 'right',
                numeric: true,
                hideOnMobile: true,
                cell: (row) => (row.netDebit > 0 ? formatNpr(row.netDebit, false, language) : '-'),
                footer: formatNpr(tb.totalDebit, language === 'ne', language),
              },
              {
                key: 'credit',
                header: tx(language, 'Net Credit (NPR)', 'खुद क्रेडिट (रु)'),
                align: 'right',
                numeric: true,
                cell: (row) => (row.netCredit > 0 ? formatNpr(row.netCredit, false, language) : '-'),
                footer: formatNpr(tb.totalCredit, language === 'ne', language),
              },
              {
                key: 'ledger',
                header: tx(language, 'Khata', 'खाता'),
                align: 'right',
                hideOnMobile: true,
                cell: (row) => (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setKhataCode(row.accountCode);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
                  >
                    <Eye className="w-3 h-3 text-ink-muted" aria-hidden="true" />
                    {tx(language, 'Ledger', 'खाता')}
                  </button>
                ),
              },
            ]}
          />
        </section>
      )}

      {tab === 'pnl' && (
        <section className="bg-surface-panel border border-border-hairline rounded-lg p-6 space-y-5 max-w-2xl">
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              {tx(language, 'Income Statement', 'आय विवरण (नाफा-नोक्सान)')} (
              {fyFilter === 'ALL'
                ? tx(language, 'Profit & Loss · Cumulative', 'नाफा-नोक्सान · एकीकृत')
                : tx(language, `Profit & Loss · FY ${formatFiscalYear(fyFilter, language)}`, `नाफा-नोक्सान · आ.व. ${formatFiscalYear(fyFilter, language)}`)}
              )
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {tx(language, 'Accrual summary excluding recoverable VAT', 'फिर्ता हुने भ्याट बाहेकको एक्रूअल सारांश')}
            </p>
          </div>

          <div className="divide-y divide-border-hairline text-sm">
            <div className="py-3 flex justify-between">
              <span className="text-ink-secondary">{tx(language, 'Gross Sales & Other Income', 'कुल बिक्री र अन्य आम्दानी')}</span>
              <span className="font-mono tabular-nums text-ink-primary">
                {formatNpr(summary.totalRevenue, true, language)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-ink-secondary">{tx(language, 'Less: Sales Returns (Credit Notes)', 'घटाउ: बिक्री फिर्ता (क्रेडिट नोट)')}</span>
              <span className="font-mono tabular-nums text-status-critical">
                -{formatNpr(summary.salesReturns, true, language)}
              </span>
            </div>
            <div className="py-3 flex justify-between font-semibold">
              <span className="text-ink-primary">{tx(language, 'Net Operating Revenue', 'खुद सञ्चालन आम्दानी')}</span>
              <span className="font-mono tabular-nums text-ink-primary">
                {formatNpr(summary.netSales, true, language)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-ink-secondary">
                {tx(language, 'Less: COGS, Payroll, Rent, Depreciation & Expenses', 'घटाउ: लागत, तलब, भाडा, ह्रासकट्टी र खर्च')}
              </span>
              <span className="font-mono tabular-nums text-ink-primary">
                -{formatNpr(summary.totalExpenses, true, language)}
              </span>
            </div>
            <div className="py-4 flex justify-between text-base font-bold border-t border-border-strong">
              <span className="text-ink-primary">{tx(language, 'Net Operating Profit / (Loss)', 'खुद सञ्चालन नाफा / (नोक्सान)')}</span>
              <span
                className={`font-mono tabular-nums ${
                  summary.netProfit >= 0 ? 'text-status-positive' : 'text-status-critical'
                }`}
              >
                {formatNpr(summary.netProfit, true, language)}
              </span>
            </div>
          </div>
        </section>
      )}

      {tab === 'profitability' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <TagProfitabilitySection
            state={state}
            language={language}
            dimension={profitabilityDim}
            onChangeDimension={setProfitabilityDim}
            fiscalYear={fyFilter}
          />
        </Suspense>
      )}

      {tab === 'balance' && (
        <BalanceSheetSection
          fiscalYear={state.company.fiscalYear}
          language={language}
          balanceSheet={balanceSheet}
          onSelectAccount={setKhataCode}
        />
      )}

      {tab === 'journal' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <JournalBookSection state={state} language={language} onPostManualJournal={onPostManualJournal} />
        </Suspense>
      )}

      {tab === 'maskebari' && (
        <MaskebariSection
          language={language}
          focusTarget={focusTarget}
          maskebariReport={maskebariReport}
          maskebariFiltered={maskebariFiltered}
        />
      )}

      {tab === 'annex13' && (
        <Annex13Section
          rows={annex13}
          language={language}
          annexThresholdOnly={annexThresholdOnly}
          onToggleThreshold={setAnnexThresholdOnly}
        />
      )}

      {tab === 'assets' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <Schedule2AssetsSection
            state={state}
            language={language}
            focusTarget={focusTarget}
            schedule2={schedule2}
            disposedAssets={disposedAssets}
            depError={depError}
            onOpenAddAsset={() => {
              setAssetError('');
              setShowAddAsset(true);
            }}
            onRunDepreciation={handleTriggerDepreciation}
            onOpenDispose={
              onDisposeFixedAsset
                ? (asset, wdvOpening) => {
                    setDisposeError('');
                    setDisposeProceeds(String(wdvOpening));
                    setDisposeTarget(asset);
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      {tab === 'valuation' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <InventoryValuationSection state={state} language={language} />
        </Suspense>
      )}

      {tab === 'audit' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <AuditReportPanel
            state={state}
            language={language}
            activeOperatorName={activeOperatorName}
            activeStaffRoleLabel={activeStaffRoleLabel}
          />
        </Suspense>
      )}

      {tab === 'closing' && (
        <div
          id="year-end-closing-card"
          className={focusTarget === 'year-end-closing-card' ? 'kosh-focus-highlight rounded-lg' : ''}
        >
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <YearEndClosingSection state={state} language={language} onCloseFiscalYear={onCloseFiscalYear} />
          </Suspense>
        </div>
      )}

      {/* Account Ledger (Khata) Slide-Over Drilldown Drawer */}
      <AccountDrillDownDrawer
        open={!!khataLedger}
        onClose={() => setKhataCode(null)}
        account={khataLedger?.account}
        rows={khataLedger?.rows ?? []}
        totalDebit={khataLedger?.totalDebit ?? 0}
        totalCredit={khataLedger?.totalCredit ?? 0}
        openingBalance={khataLedger?.openingBalance}
        company={state.company}
        dateAd={state.company.activeDateAd}
        fiscalYearLabel={fyFilter === 'ALL' ? tx(language, 'All Fiscal Years', 'सबै आ.व.') : `FY ${fyFilter}`}
        language={language}
      />

      <AddGlAccountModal
        open={showAddAccount}
        language={language}
        accCode={accCode}
        onChangeAccCode={setAccCode}
        accType={accType}
        onChangeAccType={setAccType}
        accName={accName}
        onChangeAccName={setAccName}
        accNameNe={accNameNe}
        onChangeAccNameNe={setAccNameNe}
        accError={accError}
        onClose={() => setShowAddAccount(false)}
        onSubmit={handleSaveCustomAccount}
      />

      <FixedAssetModals
        language={language}
        showAddAsset={showAddAsset}
        onCloseAddAsset={() => setShowAddAsset(false)}
        assetName={assetName}
        onChangeAssetName={setAssetName}
        assetPool={assetPool}
        onChangeAssetPool={setAssetPool}
        assetDateAd={assetDateAd}
        onChangeAssetDateAd={setAssetDateAd}
        assetCost={assetCost}
        onChangeAssetCost={setAssetCost}
        assetLife={assetLife}
        onChangeAssetLife={setAssetLife}
        assetError={assetError}
        onSubmitAddAsset={handleSaveAsset}
        disposeTarget={disposeTarget}
        onCloseDispose={() => setDisposeTarget(null)}
        disposeWdv={disposeWdv}
        disposeLastInPool={disposeLastInPool}
        disposeProceeds={disposeProceeds}
        onChangeDisposeProceeds={setDisposeProceeds}
        disposeMode={disposeMode}
        onChangeDisposeMode={setDisposeMode}
        disposeReason={disposeReason}
        onChangeDisposeReason={setDisposeReason}
        disposeError={disposeError}
        onSubmitDispose={handleConfirmDispose}
      />

      {showFySummaryPrint && (
        <Suspense fallback={null}>
          <FiscalYearSummaryPrintModal
            open={showFySummaryPrint}
            onClose={() => setShowFySummaryPrint(false)}
            state={state}
            language={language}
          />
        </Suspense>
      )}
      <ReportPdfExportModal
        open={Boolean(pdfModalTarget)}
        onClose={() => setPdfModalTarget(null)}
        target={pdfModalTarget ?? 'TB'}
        language={language}
        onDownloadPdf={(opts) =>
          pdfModalTarget === 'GL' ? handleDownloadGlPdf(opts) : handleDownloadTrialPdf(opts)
        }
        onPrintHtmlPdf={(opts) =>
          void (pdfModalTarget === 'GL' ? handleExportGlPdf(opts) : handleExportTrialPdf(opts))
        }
      />
    </div>
  );
};
