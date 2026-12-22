import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Eye, Printer } from 'lucide-react';
import {
  formatBsDisplay,
  formatFiscalYear,
  formatNpr,
  getFiscalYearBsMonths,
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
  buildIrdFilingPackWorkbook,
  downloadTextFile,
  escapeCsvCell,
  withUtf8Bom,
} from '../core/excelExport';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import { AccountDrillDownDrawer } from './reports/AccountDrillDownDrawer';
import { Annex13Section } from './reports/Annex13Section';
import { FilingExportsBar } from './reports/FilingExportsBar';
import {
  calculateSchedule2Depreciation,
  SCHEDULE_2_POOL_RATES,
} from '../core/nepalTaxSuite';
import {
  Account,
  FixedAsset,
  KoshLedgerState,
  Language,
  TaxAssetPool,
} from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { Button, DataTable, Modal, SegmentedTabs, Skeleton, StatusLabel } from './ui';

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
  | 'audit'
  | 'closing';

function mapReportsTab(req?: string): ReportsTab {
  if (req === 'ledger' || req === 'trial') return 'trial';
  if (req === 'ca-audit' || req === 'audit') return 'audit';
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
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const [tab, setTab] = useState<ReportsTab>(mapReportsTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setTab(mapReportsTab(requestedSubTab));
    }
  }, [requestedSubTab]);

  const [fyFilter, setFyFilter] = useState<string>('ALL');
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

  const tbOptions = useMemo(
    () =>
      fyFilter === 'ALL'
        ? undefined
        : { fiscalYear: fyFilter, excludeClosingEntries: true },
    [fyFilter]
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
    return computeAccountLedger(
      khataCode,
      state.accounts,
      state.journalEntries,
      fyFilter === 'ALL' ? undefined : fyFilter
    );
  }, [khataCode, state.accounts, state.journalEntries, fyFilter]);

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
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          ariaLabel={tx(language, 'Financial reports', 'वित्तीय प्रतिवेदनहरू')}
          items={[
            { id: 'trial', label: tx(language, 'Trial Balance', 'सन्तुलन परीक्षण') },
            { id: 'pnl', label: tx(language, 'Profit & Loss', 'नाफा-नोक्सान') },
            { id: 'profitability', label: tx(language, 'Profitability by Tag', 'ट्याग अनुसार नाफा') },
            { id: 'balance', label: tx(language, 'Balance Sheet', 'वासलात') },
            { id: 'journal', label: tx(language, 'Journal Book', 'जर्नल किताब') },
            { id: 'sales_vat_book', label: tx(language, 'Sales VAT Book', 'बिक्री खाता') },
            { id: 'purchase_vat_book', label: tx(language, 'Purchase VAT Book', 'खरिद खाता') },
            { id: 'maskebari', label: tx(language, 'VAT Maskebari', 'भ्याट मास्केबारी') },
            { id: 'annex13', label: tx(language, 'Annex 13', 'अनुसूची १३') },
            { id: 'assets', label: tx(language, 'Fixed Assets (Sch. 2)', 'स्थिर सम्पत्ति') },
            { id: 'audit', label: tx(language, 'CA Audit Report', 'CA अडिट रिपोर्ट') },
            { id: 'closing', label: tx(language, 'Year-End Closing', 'वर्ष बन्द') },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2 w-fit shrink-0">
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

          {(tab === 'trial' || tab === 'pnl' || tab === 'profitability') && (
            <select
              aria-label={tx(language, 'Filter report by Fiscal Year', 'आर्थिक वर्ष छान्नुहोस्')}
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            >
              <option value="ALL">{tx(language, 'All Cumulative', 'सबै एकीकृत')}</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {tx(language, `FY ${fy} (Pre-Close)`, `आ.व. ${fy}`)}
                </option>
              ))}
            </select>
          )}

          {(tab === 'sales_vat_book' || tab === 'purchase_vat_book') && (
            <Button size="sm" variant="primary" onClick={() => window.print()} className="w-fit whitespace-nowrap">
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Print Register', 'खाता प्रिन्ट')}
            </Button>
          )}

          <Button
            size="sm"
            variant="subtle"
            onClick={() => setShowFySummaryPrint(true)}
            className="w-fit whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'FY BS Summary', 'आ.व. सारांश प्रिन्ट')}
          </Button>

          <Button
            size="sm"
            variant="primary"
            onClick={exportExcelPack}
            className="w-fit whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Excel Filing Pack (.xls)', 'एक्सेल फाइलिङ प्याक (.xls)')}
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={exportCsv}
            className="w-fit whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Download CSV', 'CSV डाउनलोड')}
          </Button>
        </div>
      </div>

      <FilingExportsBar state={state} language={language} fiscalYear={fyFilter} />

      {/* Period Filter Bar for VAT Maskebari & IRD VAT Books */}
      {isVatPeriodTab && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
          <div className="text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'IRD Bikram Sambat Tax Period:', 'IRD बि.सं. कर अवधि:')}
            </span>{' '}
            <span className="text-slate-600 dark:text-slate-400">
              {tx(
                language,
                'Filter Sales VAT Book, Purchase VAT Book, and Maskebari.',
                'बिक्री खाता, खरिद खाता र मास्केबारी फिल्टर गर्नुहोस्।'
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label={tx(language, 'VAT Period Fiscal Year', 'आर्थिक वर्ष')}
              value={maskebariFy}
              onChange={(e) => {
                setMaskebariFy(e.target.value);
                setMaskebariMonth('ALL');
              }}
              className="px-3 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            >
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>
            <select
              aria-label={tx(language, 'VAT Period BS Month', 'बि.सं. महिना')}
              value={maskebariMonth}
              onChange={(e) => setMaskebariMonth(e.target.value)}
              className="px-3 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            >
              <option value="ALL">{tx(language, 'Full Fiscal Year (12 Months)', 'पूरा आर्थिक वर्ष (१२ महिना)')}</option>
              {bsMonthOptions.map((m) => (
                <option key={m.prefix} value={m.prefix}>
                  {m.label} ({m.prefix})
                </option>
              ))}
            </select>
          </div>
        </section>
      )}

      {/* Dedicated IRD Sales VAT Book (बिक्री खाता / Annex 5) */}
      {tab === 'sales_vat_book' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'IRD Sales VAT Book (Bikri Khata — Annex 5)', 'आन्तरिक राजस्व बिक्री खाता (Bikri Khata — अनुसूची ५)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {state.company.legalName} · PAN/VAT: <span className="font-mono">{state.company.panVatNo}</span> · FY {maskebariFy}
                {maskebariMonth !== 'ALL' ? ` · ${maskebariMonth}` : ''}
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {salesVatBook.totals.invoiceCount} {tx(language, 'Invoices', 'बीजक')} · {salesVatBook.totals.creditNoteCount} {tx(language, 'CN', 'क्रेडिट नोट')}
            </div>
          </div>

          <div className="p-3 md:p-0">
            <DataTable
              size="xs"
              showFooter
              caption={tx(language, 'IRD Sales VAT Book', 'आन्तरिक राजस्व बिक्री खाता')}
              rows={salesVatBook.rows}
              rowKey={(r) => r.id}
              emptyTitle={tx(language, 'No sales invoices or credit notes in the selected BS period.', 'छानिएको अवधिमा कुनै बिक्री बीजक वा क्रेडिट नोट छैन।')}
              columns={[
                {
                  key: 'date',
                  header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं.)'),
                  muted: true,
                  footer: tx(language, 'Net Sales Totals', 'खुद बिक्री जम्मा'),
                  footerColSpan: 4,
                  cell: (r) => (
                    <div className="whitespace-nowrap">
                      <div>{formatBsDisplay(r.dateBs, language)}</div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">{r.dateAd}</div>
                    </div>
                  ),
                },
                {
                  key: 'bill',
                  header: tx(language, 'Bill / CN No', 'बीजक / CN नं.'),
                  primary: true,
                  cell: (r) => (
                    <div className={`font-mono whitespace-nowrap ${r.documentType === 'CREDIT_NOTE' ? 'text-rose-700 dark:text-rose-400' : ''}`}>
                      <div className="font-medium">{r.billNo}</div>
                      {r.originalRef ? <div className="text-xs">{tx(language, 'Ref:', 'सन्दर्भ:')} {r.originalRef}</div> : null}
                    </div>
                  ),
                },
                {
                  key: 'buyer',
                  header: tx(language, 'Buyer Name', 'खरिदकर्ताको नाम'),
                  cell: (r) => <span className={`font-medium ${r.documentType === 'CREDIT_NOTE' ? 'text-rose-700 dark:text-rose-400' : ''}`}>{r.customerName}</span>,
                },
                {
                  key: 'pan',
                  header: tx(language, 'Buyer PAN', 'खरिदकर्ताको PAN'),
                  hideOnMobile: true,
                  cell: (r) => <span className="font-mono">{r.customerPan}</span>,
                },
                {
                  key: 'total',
                  header: tx(language, 'Total Sales', 'जम्मा बिक्री'),
                  align: 'right',
                  numeric: true,
                  footer: formatNpr(salesVatBook.totals.totalSales, language === 'ne', language),
                  cell: (r) => formatNpr(r.totalSales, false, language),
                },
                {
                  key: 'exempt',
                  header: tx(language, 'Exempt Sales', 'कर नलाग्ने बिक्री'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  footer: formatNpr(salesVatBook.totals.nonTaxableSales, language === 'ne', language),
                  cell: (r) => formatNpr(r.nonTaxableSales, false, language),
                },
                {
                  key: 'taxable',
                  header: tx(language, 'Taxable Sales', 'करयोग्य बिक्री'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  footer: formatNpr(salesVatBook.totals.taxableSales, language === 'ne', language),
                  cell: (r) => formatNpr(r.taxableSales, false, language),
                },
                {
                  key: 'vat',
                  header: tx(language, '13% VAT', 'कर (१३% भ्याट)'),
                  align: 'right',
                  numeric: true,
                  footer: <span className="text-teal-800 dark:text-teal-300">{formatNpr(salesVatBook.totals.vatAmount, language === 'ne', language)}</span>,
                  cell: (r) => <span className="font-medium">{formatNpr(r.vatAmount, false, language)}</span>,
                },
              ]}
            />
          </div>
        </section>
      )}

      {/* Dedicated IRD Purchase VAT Book (खरिद खाता / Annex 6) */}
      {tab === 'purchase_vat_book' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'IRD Purchase VAT Book (Kharid Khata — Annex 6)', 'आन्तरिक राजस्व खरिद खाता (Kharid Khata — अनुसूची ६)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {state.company.legalName} · PAN/VAT: <span className="font-mono">{state.company.panVatNo}</span> · FY {maskebariFy}
                {maskebariMonth !== 'ALL' ? ` · ${maskebariMonth}` : ''}
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {purchaseVatBook.totals.purchaseCount} {tx(language, 'Bills', 'बिल')} · {purchaseVatBook.totals.debitNoteCount} {tx(language, 'DN', 'डेबिट नोट')}
            </div>
          </div>

          <div className="p-3 md:p-0">
            <DataTable
              size="xs"
              showFooter
              caption={tx(language, 'IRD Purchase VAT Book', 'आन्तरिक राजस्व खरिद खाता')}
              rows={purchaseVatBook.rows}
              rowKey={(r) => r.id}
              emptyTitle={tx(language, 'No purchase bills or debit notes in the selected BS period.', 'छानिएको अवधिमा कुनै खरिद बिल वा डेबिट नोट छैन।')}
              columns={[
                {
                  key: 'date',
                  header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं.)'),
                  muted: true,
                  footer: tx(language, 'Net Purchase Totals', 'खुद खरिद जम्मा'),
                  footerColSpan: 4,
                  cell: (r) => (
                    <div className="whitespace-nowrap">
                      <div>{formatBsDisplay(r.dateBs, language)}</div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">{r.dateAd}</div>
                    </div>
                  ),
                },
                {
                  key: 'ref',
                  header: tx(language, 'Ref / Supplier Bill', 'बिल / सन्दर्भ नं.'),
                  primary: true,
                  cell: (r) => (
                    <div className={`font-mono whitespace-nowrap ${r.documentType === 'DEBIT_NOTE' ? 'text-amber-800 dark:text-amber-300' : ''}`}>
                      <div className="font-medium">{r.internalRef}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{r.supplierInvoiceNo}</div>
                    </div>
                  ),
                },
                {
                  key: 'supplier',
                  header: tx(language, 'Supplier Name', 'आपूर्तिकर्ताको नाम'),
                  cell: (r) => <span className={`font-medium ${r.documentType === 'DEBIT_NOTE' ? 'text-amber-800 dark:text-amber-300' : ''}`}>{r.supplierName}</span>,
                },
                {
                  key: 'pan',
                  header: tx(language, 'Supplier PAN', 'आपूर्तिकर्ता PAN'),
                  hideOnMobile: true,
                  cell: (r) => <span className="font-mono">{r.supplierPan}</span>,
                },
                {
                  key: 'total',
                  header: tx(language, 'Total Purchase', 'जम्मा खरिद'),
                  align: 'right',
                  numeric: true,
                  footer: formatNpr(purchaseVatBook.totals.totalPurchase, language === 'ne', language),
                  cell: (r) => formatNpr(r.totalPurchase, false, language),
                },
                {
                  key: 'exempt',
                  header: tx(language, 'Non-VAT / Exempt', 'भ्याट नलाग्ने'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  footer: formatNpr(purchaseVatBook.totals.nonTaxablePurchase, language === 'ne', language),
                  cell: (r) => formatNpr(r.nonTaxablePurchase, false, language),
                },
                {
                  key: 'taxable',
                  header: tx(language, 'Taxable Purchase', 'करयोग्य खरिद'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  footer: formatNpr(purchaseVatBook.totals.taxablePurchase, language === 'ne', language),
                  cell: (r) => formatNpr(r.taxablePurchase, false, language),
                },
                {
                  key: 'vat',
                  header: tx(language, '13% Input VAT', 'खरिद कर (१३%)'),
                  align: 'right',
                  numeric: true,
                  footer: <span className="text-teal-800 dark:text-teal-300">{formatNpr(purchaseVatBook.totals.vatAmount, language === 'ne', language)}</span>,
                  cell: (r) => <span className="font-medium">{formatNpr(r.vatAmount, false, language)}</span>,
                },
              ]}
            />
          </div>
        </section>
      )}

      {tab === 'trial' && (
        <section
          id="gl-reports-card"
          className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden ${focusTarget === 'gl-reports-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Trial Balance', 'सन्तुलन परीक्षण (Trial Balance)')} (
                {fyFilter === 'ALL'
                  ? tx(language, `Cumulative · Active FY ${state.company.fiscalYear}`, `एकीकृत · सक्रिय आ.व. ${state.company.fiscalYear}`)
                  : tx(language, `FY ${fyFilter} Operational`, `आ.व. ${fyFilter} सञ्चालन`)}
                )
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {state.journalEntries.length} {tx(language, 'posted vouchers · Status:', 'भौचर प्रविष्ट · अवस्था:')}{' '}
                <StatusLabel tone={tb.isBalanced ? 'positive' : 'critical'} className="align-middle">
                  {tb.isBalanced
                    ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                    : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
                </StatusLabel>{' '}
                · {tx(language, 'Click any account to inspect its running Khata ledger.', 'खाता विवरण हेर्न कुनै पनि लेजरमा क्लिक गर्नुहोस्।')}
              </p>
            </div>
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
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    <Eye className="w-3 h-3" aria-hidden="true" />
                    {tx(language, 'Ledger', 'खाता')}
                  </button>
                ),
              },
            ]}
          />
        </section>
      )}

      {tab === 'pnl' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5 max-w-2xl">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Income Statement', 'आय विवरण (नाफा-नोक्सान)')} (
              {fyFilter === 'ALL'
                ? tx(language, 'Profit & Loss · Cumulative', 'नाफा-नोक्सान · एकीकृत')
                : tx(language, `Profit & Loss · FY ${formatFiscalYear(fyFilter, language)}`, `नाफा-नोक्सान · आ.व. ${formatFiscalYear(fyFilter, language)}`)}
              )
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(language, 'Accrual summary excluding recoverable VAT', 'फिर्ता हुने भ्याट बाहेकको एक्रूअल सारांश')}
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-3 flex justify-between">
              <span className="text-slate-700 dark:text-slate-300">{tx(language, 'Gross Sales & Other Income', 'कुल बिक्री र अन्य आम्दानी')}</span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatNpr(summary.totalRevenue, true, language)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-700 dark:text-slate-300">{tx(language, 'Less: Sales Returns (Credit Notes)', 'घटाउ: बिक्री फिर्ता (क्रेडिट नोट)')}</span>
              <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                -{formatNpr(summary.salesReturns, true, language)}
              </span>
            </div>
            <div className="py-3 flex justify-between font-semibold">
              <span className="text-slate-900 dark:text-slate-100">{tx(language, 'Net Operating Revenue', 'खुद सञ्चालन आम्दानी')}</span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatNpr(summary.netSales, true, language)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-700 dark:text-slate-300">
                {tx(language, 'Less: COGS, Payroll, Rent, Depreciation & Expenses', 'घटाउ: लागत, तलब, भाडा, ह्रासकट्टी र खर्च')}
              </span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                -{formatNpr(summary.totalExpenses, true, language)}
              </span>
            </div>
            <div className="py-4 flex justify-between text-base font-bold border-t border-slate-300 dark:border-slate-700">
              <span className="text-slate-900 dark:text-slate-100">{tx(language, 'Net Operating Profit / (Loss)', 'खुद सञ्चालन नाफा / (नोक्सान)')}</span>
              <span
                className={`font-mono tabular-nums ${
                  summary.netProfit >= 0 ? 'text-teal-800 dark:text-teal-300' : 'text-rose-700 dark:text-rose-400'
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
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                `Statement of Financial Position (Balance Sheet — FY ${formatFiscalYear(state.company.fiscalYear, language)})`,
                `वित्तीय अवस्थाको विवरण (वासलात — आ.व. ${formatFiscalYear(state.company.fiscalYear, language)})`
              )}
            </span>
            <StatusLabel tone={balanceSheet.isBalanced ? 'positive' : 'critical'}>
              {balanceSheet.isBalanced
                ? tx(
                    language,
                    `Balanced: Assets (${formatNpr(balanceSheet.totalAssets, true, language)}) = Liabilities + Equity (${formatNpr(balanceSheet.totalLiabilitiesAndEquity, true, language)})`,
                    `सन्तुलित: सम्पत्ति (${formatNpr(balanceSheet.totalAssets, true, language)}) = दायित्व + पूँजी (${formatNpr(balanceSheet.totalLiabilitiesAndEquity, true, language)})`
                  )
                : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
            </StatusLabel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-2">
                {tx(language, 'Assets', 'सम्पत्तिहरू (Assets)')}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {balanceSheet.assets.map((line) => (
                  <button
                    key={line.code}
                    type="button"
                    onClick={() => setKhataCode(line.code)}
                    className="w-full py-2.5 flex justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 px-1 rounded"
                  >
                    <span className="text-slate-700 dark:text-slate-300">
                      <span className="font-mono text-slate-400 dark:text-slate-500 mr-2">{line.code}</span>
                      {line.name}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        line.amount < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatNpr(line.amount, true, language)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="pt-3 border-t-2 border-slate-300 dark:border-slate-700 flex justify-between text-sm font-bold text-slate-900 dark:text-slate-100">
                <span>{tx(language, 'Total Assets', 'जम्मा सम्पत्ति')}</span>
                <span className="font-mono tabular-nums">
                  {formatNpr(balanceSheet.totalAssets, true, language)}
                </span>
              </div>
            </section>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-2">
                  {tx(language, 'Liabilities', 'दायित्वहरू (Liabilities)')}
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs mt-1">
                  {balanceSheet.liabilities.length === 0 ? (
                    <p className="py-3 text-slate-400 dark:text-slate-500">{tx(language, 'No outstanding liabilities', 'बाँकी दायित्व छैन')}</p>
                  ) : (
                    balanceSheet.liabilities.map((line) => (
                      <button
                        key={line.code}
                        type="button"
                        onClick={() => setKhataCode(line.code)}
                        className="w-full py-2.5 flex justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 px-1 rounded"
                      >
                        <span className="text-slate-700 dark:text-slate-300">
                          <span className="font-mono text-slate-400 dark:text-slate-500 mr-2">{line.code}</span>
                          {line.name}
                        </span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatNpr(line.amount, true, language)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span>{tx(language, 'Total Liabilities', 'जम्मा दायित्व')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(balanceSheet.totalLiabilities, true, language)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-2">
                  {tx(language, 'Equity & Reserves', 'पूँजी र जगेडा')}
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs mt-1">
                  {balanceSheet.equity.map((line) => (
                    <div key={line.code} className="py-2.5 flex justify-between gap-3 px-1">
                      <span className="text-slate-700 dark:text-slate-300">
                        <span className="font-mono text-slate-400 dark:text-slate-500 mr-2">{line.code}</span>
                        {line.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatNpr(line.amount, true, language)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t-2 border-slate-300 dark:border-slate-700 flex justify-between text-sm font-bold text-slate-900 dark:text-slate-100">
                  <span>{tx(language, 'Total Liabilities & Equity', 'जम्मा दायित्व र पूँजी')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(balanceSheet.totalLiabilitiesAndEquity, true, language)}
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {tab === 'journal' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <JournalBookSection state={state} language={language} onPostManualJournal={onPostManualJournal} />
        </Suspense>
      )}

      {tab === 'maskebari' && (
        <div
          id="vat-maskebari-card"
          className={`space-y-6 ${focusTarget === 'vat-maskebari-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  'Monthly BS VAT Maskebari Return (Due 25th of Following Month)',
                  'मासिक बि.सं. भ्याट मास्केबारी विवरण (अर्को महिनाको २५ गते भित्र दाखिला)'
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tx(
                  language,
                  'Filters Bikri Khata, Credit Notes, Kharid Khata, and Debit Notes by Nepali Bikram Sambat tax period.',
                  'नेपाली विक्रम सम्वत् कर अवधि अनुसार बिक्री खाता, क्रेडिट नोट, खरिद खाता र डेबिट नोट देखाउँछ।'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {tx(language, `Net Taxable Sales (${maskebariReport.invoiceCount} bills)`, `खुद करयोग्य बिक्री (${maskebariReport.invoiceCount} बिल)`)}
                </p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNpr(maskebariReport.netTaxableSales, true, language)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {tx(language, `Net Output VAT (After ${maskebariReport.creditNoteCount} CN)`, `खुद बिक्री भ्याट (${maskebariReport.creditNoteCount} CN पछि)`)}
                </p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNpr(maskebariReport.netOutputVat, true, language)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {tx(language, `Net Input VAT Credit (${maskebariReport.purchaseCount} bills)`, `खुद खरिद भ्याट क्रेडिट (${maskebariReport.purchaseCount} बिल)`)}
                </p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNpr(maskebariReport.netInputVat, true, language)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Period Net VAT Payable / (Credit)', 'अवधिमा तिर्नुपर्ने खुद भ्याट / (क्रेडिट)')}</p>
                <p className="mt-1 text-lg font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                  {formatNpr(maskebariReport.netVatPayable, true, language)}
                </p>
              </div>
            </div>

            {(maskebariReport.salesExport !== 0 ||
              maskebariReport.exciseDutyNet !== 0 ||
              maskebariReport.hstEsfNet !== 0) && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tx(language, '0% Export Sales:', '०% निर्यात बिक्री:')}</span>{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatNpr(maskebariReport.salesExport, true, language)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tx(language, 'Net Excise Duty (GL 2110):', 'खुद अन्तःशुल्क (GL 2110):')}</span>{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatNpr(maskebariReport.exciseDutyNet, true, language)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tx(language, 'Net 5% HST / ESF (GL 2120):', 'खुद HST / ESF (GL 2120):')}</span>{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatNpr(maskebariReport.hstEsfNet, true, language)}
                  </span>
                </div>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  `Sales Register (Bikri Khata) — ${maskebariFiltered.invoices.length} Invoices, ${maskebariFiltered.creditNotes.length} CN`,
                  `बिक्री खाता — ${maskebariFiltered.invoices.length} बीजक, ${maskebariFiltered.creditNotes.length} क्रेडिट नोट`
                )}
              </h3>
            </div>
            <div className="p-3 md:p-0">
              <DataTable
                size="xs"
                caption={tx(language, 'Maskebari sales register', 'मास्केबारी बिक्री खाता')}
                rows={[
                  ...maskebariFiltered.invoices.map((inv) => ({
                    id: inv.id,
                    dateBs: inv.dateBs,
                    docNo: inv.billNo,
                    party: `${inv.customerName} (${inv.customerPan || 'N/A'})`,
                    taxable: inv.taxableAmount,
                    exempt: inv.nonTaxableAmount,
                    vat: inv.vatAmount,
                    total: inv.totalAmount,
                    negative: false,
                    muted: inv.status === 'REVERSED',
                  })),
                  ...maskebariFiltered.creditNotes.map((cn) => ({
                    id: cn.id,
                    dateBs: cn.dateBs,
                    docNo: cn.creditNoteNo,
                    party: `${cn.customerName} (${tx(language, 'Against', 'सन्दर्भ')} ${cn.originalBillNo})`,
                    taxable: cn.taxableAmount,
                    exempt: cn.nonTaxableAmount,
                    vat: cn.vatAmount,
                    total: cn.totalAmount,
                    negative: true,
                    muted: false,
                  })),
                ]}
                rowKey={(r) => r.id}
                emptyTitle={tx(language, 'No sales documents in this period.', 'यो अवधिमा कुनै बिक्री विवरण छैन।')}
                columns={[
                  { key: 'date', header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'), muted: true, cell: (r) => formatBsDisplay(r.dateBs, language) },
                  {
                    key: 'docNo',
                    header: tx(language, 'Bill No', 'बिल नं.'),
                    primary: true,
                    cell: (r) => <span className={`font-mono ${r.negative ? 'text-rose-700 dark:text-rose-400 font-medium' : r.muted ? 'text-slate-400 dark:text-slate-500' : ''}`}>{r.docNo}</span>,
                  },
                  { key: 'party', header: tx(language, 'Buyer & PAN', 'ग्राहक र PAN'), cell: (r) => <span className={r.negative ? 'text-rose-700 dark:text-rose-400' : r.muted ? 'text-slate-400 dark:text-slate-500' : ''}>{r.party}</span> },
                  { key: 'taxable', header: tx(language, 'Taxable', 'करयोग्य'), align: 'right', numeric: true, hideOnMobile: true, cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.taxable, false, language)}` },
                  { key: 'exempt', header: tx(language, 'Exempt', 'करछुट'), align: 'right', numeric: true, hideOnMobile: true, cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.exempt, false, language)}` },
                  { key: 'vat', header: tx(language, '13% VAT', '१३% भ्याट'), align: 'right', numeric: true, cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.vat, false, language)}` },
                  { key: 'total', header: tx(language, 'Gross Total', 'कुल जम्मा'), align: 'right', numeric: true, cell: (r) => <span className={`font-medium ${r.negative ? 'text-rose-700 dark:text-rose-400' : ''}`}>{r.negative ? '-' : ''}{formatNpr(r.total, false, language)}</span> },
                ]}
              />
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  `Purchase Register (Kharid Khata) — ${maskebariFiltered.purchases.length} Bills, ${maskebariFiltered.debitNotes.length} DN`,
                  `खरिद खाता — ${maskebariFiltered.purchases.length} बिल, ${maskebariFiltered.debitNotes.length} डेबिट नोट`
                )}
              </h3>
            </div>
            <div className="p-3 md:p-0">
              <DataTable
                size="xs"
                caption={tx(language, 'Maskebari purchase register', 'मास्केबारी खरिद खाता')}
                rows={[
                  ...maskebariFiltered.purchases.map((p) => ({
                    id: p.id,
                    dateBs: p.dateBs,
                    docNo: `${p.billRefNo} (${p.supplierInvoiceNo})`,
                    party: `${p.supplierName} (${p.supplierPan || 'N/A'})`,
                    taxable: p.vatAmount > 0 ? p.baseAmount : 0,
                    nonVat: p.vatAmount === 0 ? p.baseAmount : 0,
                    vat: p.vatAmount,
                    total: p.grossAmount,
                    negative: false,
                  })),
                  ...maskebariFiltered.debitNotes.map((dn) => ({
                    id: dn.id,
                    dateBs: dn.dateBs,
                    docNo: dn.debitNoteNo,
                    party: `${dn.supplierName} (${tx(language, 'Against', 'सन्दर्भ')} ${dn.originalBillRefNo})`,
                    taxable: dn.vatAmount > 0 ? dn.baseAmount : 0,
                    nonVat: dn.vatAmount === 0 ? dn.baseAmount : 0,
                    vat: dn.vatAmount,
                    total: dn.totalAmount,
                    negative: true,
                  })),
                ]}
                rowKey={(r) => r.id}
                emptyTitle={tx(language, 'No purchase documents in this period.', 'यो अवधिमा कुनै खरिद विवरण छैन।')}
                columns={[
                  { key: 'date', header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'), muted: true, cell: (r) => formatBsDisplay(r.dateBs, language) },
                  { key: 'docNo', header: tx(language, 'Ref / Supplier Bill', 'सन्दर्भ / आपूर्तिकर्ता बिल'), primary: true, cell: (r) => <span className={`font-mono ${r.negative ? 'text-amber-800 dark:text-amber-300 font-medium' : ''}`}>{r.docNo}</span> },
                  { key: 'party', header: tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र PAN'), cell: (r) => <span className={r.negative ? 'text-amber-800 dark:text-amber-300' : ''}>{r.party}</span> },
                  { key: 'taxable', header: tx(language, 'Taxable', 'करयोग्य'), align: 'right', numeric: true, hideOnMobile: true, cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.taxable, false, language)}` },
                  { key: 'nonVat', header: tx(language, 'Non-VAT', 'गैर-भ्याट'), align: 'right', numeric: true, hideOnMobile: true, cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.nonVat, false, language)}` },
                  { key: 'vat', header: tx(language, '13% Input VAT', 'खरिद भ्याट (१३%)'), align: 'right', numeric: true, cell: (r) => `${r.negative ? '-' : ''}${formatNpr(r.vat, false, language)}` },
                  { key: 'total', header: tx(language, 'Gross Total', 'कुल जम्मा'), align: 'right', numeric: true, cell: (r) => <span className={`font-medium ${r.negative ? 'text-amber-800 dark:text-amber-300' : ''}`}>{r.negative ? '-' : ''}{formatNpr(r.total, false, language)}</span> },
                ]}
              />
            </div>
          </section>
        </div>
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
        fiscalYearLabel={fyFilter === 'ALL' ? tx(language, 'All Fiscal Years', 'सबै आ.व.') : `FY ${fyFilter}`}
        language={language}
      />

      {/* Add Custom GL Account Modal */}
      <Modal
        open={showAddAccount}
        onClose={() => setShowAddAccount(false)}
        labelledBy="add-acc-title"
        title={tx(language, 'Create Custom GL Account', 'नयाँ GL खाता थप्नुहोस्')}
      >
        {accError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
            {accError}
          </div>
        )}
        <form onSubmit={handleSaveCustomAccount} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="acc-code" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, '4-Digit GL Code', '४-अङ्के GL कोड')}
                  </label>
                  <input
                    id="acc-code"
                    type="text"
                    maxLength={4}
                    value={accCode}
                    onChange={(e) => setAccCode(e.target.value)}
                    placeholder="5120"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="acc-type" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Account Class', 'खाताको वर्ग')}
                  </label>
                  <select
                    id="acc-type"
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as Account['type'])}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="EXPENSE">{tx(language, 'Expense (Dr)', 'खर्च (Dr)')}</option>
                    <option value="INCOME">{tx(language, 'Income (Cr)', 'आम्दानी (Cr)')}</option>
                    <option value="ASSET">{tx(language, 'Asset (Dr)', 'सम्पत्ति (Dr)')}</option>
                    <option value="LIABILITY">{tx(language, 'Liability (Cr)', 'दायित्व (Cr)')}</option>
                    <option value="EQUITY">{tx(language, 'Equity (Cr)', 'पूँजी (Cr)')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="acc-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Account Name (English)', 'खाताको नाम (अंग्रेजी)')}
                </label>
                <input
                  id="acc-name"
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Electricity & Water Expense"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="acc-name-ne" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Nepali Label (Optional)', 'नेपाली नाम (ऐच्छिक)')}
                </label>
                <input
                  id="acc-name-ne"
                  type="text"
                  value={accNameNe}
                  onChange={(e) => setAccNameNe(e.target.value)}
                  placeholder="बिजुली र पानी खर्च"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddAccount(false)}
                  className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Create Account', 'खाता बनाउनुहोस्')}
                </button>
              </div>
            </form>
      </Modal>

      {/* Add Fixed Asset Modal */}
      <Modal
        open={showAddAsset}
        onClose={() => setShowAddAsset(false)}
        labelledBy="add-asset-title"
        title={tx(language, 'Register Fixed Asset (Schedule 2)', 'स्थिर सम्पत्ति दर्ता (अनुसूची २)')}
      >
        {assetError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
            {assetError}
          </div>
        )}
        <form onSubmit={handleSaveAsset} className="space-y-3 text-xs">
              <div>
                <label htmlFor="fa-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Asset Name', 'सम्पत्तिको नाम')}
                </label>
                <input
                  id="fa-name"
                  type="text"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="Laptop Dell Latitude"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="fa-pool" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Tax Depreciation Pool', 'कर ह्रासकट्टी समूह')}
                </label>
                <select
                  id="fa-pool"
                  value={assetPool}
                  onChange={(e) => setAssetPool(e.target.value as TaxAssetPool)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  {(Object.keys(SCHEDULE_2_POOL_RATES) as TaxAssetPool[]).map((p) => (
                    <option key={p} value={p}>
                      {SCHEDULE_2_POOL_RATES[p].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fa-date" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Purchase Date (AD)', 'खरिद मिति (AD)')}
                  </label>
                  <input
                    id="fa-date"
                    type="date"
                    value={assetDateAd}
                    onChange={(e) => setAssetDateAd(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="fa-cost" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Cost Basis (NPR)', 'लागत मूल्य (रू)')}
                  </label>
                  <input
                    id="fa-cost"
                    type="number"
                    step="0.01"
                    value={assetCost}
                    onChange={(e) => setAssetCost(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
              </div>
              {assetPool === 'E' && (
                <div>
                  <label htmlFor="fa-life" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Useful Life (Years for SLM)', 'उपयोगी आयु (वर्ष)')}
                  </label>
                  <input
                    id="fa-life"
                    type="number"
                    min="1"
                    value={assetLife}
                    onChange={(e) => setAssetLife(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddAsset(false)}
                  className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Capitalize Asset', 'सम्पत्ति दर्ता गर्नुहोस्')}
                </button>
              </div>
            </form>
      </Modal>

      {/* Dispose Fixed Asset Modal */}
      <Modal
        open={!!disposeTarget}
        onClose={() => setDisposeTarget(null)}
        labelledBy="dispose-asset-title"
        title={
          <>
            {tx(language, 'Dispose Fixed Asset', 'स्थिर सम्पत्ति निस्कासन')} — {disposeTarget?.assetCode}
          </>
        }
      >
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded text-xs space-y-1">
          <p className="font-semibold text-slate-900 dark:text-slate-100">{disposeTarget?.name}</p>
          <p className="text-slate-600 dark:text-slate-400">
            {tx(language, 'Remaining Book WDV:', 'बाँकी किताब मूल्य (WDV):')}{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatNpr(disposeWdv, true, language)}</span>
          </p>
          {disposeLastInPool && (
            <p className="text-amber-800 dark:text-amber-300">
              {tx(
                language,
                `Last active asset in Pool ${disposeTarget?.pool}: disposal triggers Schedule 2 Pool Dissolution terminal gain/allowance.`,
                `समूह ${disposeTarget?.pool} को अन्तिम सम्पत्ति: बिक्री गर्दा समूह समाप्तिको नाफा/ह्रास समायोजन हुन्छ।`
              )}
            </p>
          )}
        </div>
        {disposeError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
            {disposeError}
          </div>
        )}
        <form onSubmit={handleConfirmDispose} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="disp-proceeds" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Sale Proceeds (NPR, 0 if Scrap)', 'बिक्री रकम (कबाडी भए ०)')}
                  </label>
                  <input
                    id="disp-proceeds"
                    type="number"
                    min="0"
                    step="0.01"
                    value={disposeProceeds}
                    onChange={(e) => setDisposeProceeds(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="disp-mode" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Proceeds Received In', 'रकम प्राप्त माध्यम')}
                  </label>
                  <select
                    id="disp-mode"
                    value={disposeMode}
                    onChange={(e) => setDisposeMode(e.target.value as 'CASH' | 'BANK_QR')}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="BANK_QR">{tx(language, 'Bank Account (GL 1020)', 'बैंक खाता (GL १०२०)')}</option>
                    <option value="CASH">{tx(language, 'Cash in Hand (GL 1010)', 'नगद खाता (GL १०१०)')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="disp-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Disposal Reason / Buyer Ref', 'निस्कासन कारण / खरिदकर्ता')}
                </label>
                <input
                  id="disp-reason"
                  type="text"
                  value={disposeReason}
                  onChange={(e) => setDisposeReason(e.target.value)}
                  placeholder={tx(language, 'e.g. Sold old laptop to staff / scrapped', 'उदा. पुरानो ल्यापटप बिक्री')}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDisposeTarget(null)}
                  className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-rose-700 rounded-md hover:bg-rose-800"
                >
                  {tx(language, 'Confirm Disposal', 'निस्कासन निश्चित गर्नुहोस्')}
                </button>
              </div>
            </form>
      </Modal>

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
    </div>
  );
};
