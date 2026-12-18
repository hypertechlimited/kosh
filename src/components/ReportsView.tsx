import React, { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Play, X, Eye, Trash2, Printer } from 'lucide-react';
import {
  formatBsDisplay,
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
  computeTrialBalance,
  roundPaisa,
} from '../core/doubleEntry';
import { PostManualJournalInput } from '../core/fiscalClosingEngine';
import { tx } from '../core/i18n';
import { GuideTopicId } from '../core/navigation';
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
import { JournalBookSection } from './JournalBookSection';
import { YearEndClosingSection } from './YearEndClosingSection';

interface ReportsViewProps {
  state: KoshLedgerState;
  language?: Language;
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
  | 'balance'
  | 'journal'
  | 'maskebari'
  | 'sales_vat_book'
  | 'purchase_vat_book'
  | 'annex13'
  | 'assets'
  | 'closing';

function mapReportsTab(req?: string): ReportsTab {
  if (req === 'ledger' || req === 'trial') return 'trial';
  if (
    req === 'pnl' ||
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

  // Monthly Maskebari & VAT Books filters
  const [maskebariFy, setMaskebariFy] = useState<string>(state.company.fiscalYear);
  const [maskebariMonth, setMaskebariMonth] = useState<string>('ALL');
  useEffect(() => {
    setMaskebariFy(state.company.fiscalYear);
    setMaskebariMonth('ALL');
  }, [state.company.fiscalYear]);

  // Annex 13 threshold filter
  const [annexThresholdOnly, setAnnexThresholdOnly] = useState(false);

  // Account Khata drilldown modal
  const [khataCode, setKhataCode] = useState<string | null>(null);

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
    try {
      onAddFixedAsset({
        name: assetName,
        pool: assetPool,
        acquiredDateAd: assetDateAd,
        costBasis: Number(assetCost) || 0,
        usefulLifeYears: assetPool === 'E' ? Number(assetLife) || 5 : undefined,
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
    try {
      onDisposeFixedAsset({
        assetId: disposeTarget.id,
        disposalProceeds: Number(disposeProceeds) || 0,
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
    let csv = '';
    if (tab === 'trial') {
      csv = 'Code,Account Name,Type,Debit (NPR),Credit (NPR)\n';
      tb.rows.forEach((r) => {
        csv += `${r.accountCode},"${r.accountName}",${r.accountType},${r.netDebit.toFixed(2)},${r.netCredit.toFixed(2)}\n`;
      });
    } else if (tab === 'balance') {
      csv = 'Section,Code,Account,Amount (NPR)\n';
      balanceSheet.assets.forEach((a) => {
        csv += `Asset,${a.code},"${a.name}",${a.amount.toFixed(2)}\n`;
      });
      balanceSheet.liabilities.forEach((l) => {
        csv += `Liability,${l.code},"${l.name}",${l.amount.toFixed(2)}\n`;
      });
      balanceSheet.equity.forEach((e) => {
        csv += `Equity,${e.code},"${e.name}",${e.amount.toFixed(2)}\n`;
      });
    } else if (tab === 'sales_vat_book') {
      csv = 'Date (BS),Date (AD),Doc Type,Bill / CN No,Customer Name,Customer PAN,Total Sales (NPR),Non-Taxable / Exempt,Taxable Sales,13% Output VAT,Original Bill Ref,Status\n';
      salesVatBook.rows.forEach((r) => {
        csv += `${r.dateBs},${r.dateAd},${r.documentType},${r.billNo},"${r.customerName}",${r.customerPan},${r.totalSales.toFixed(2)},${r.nonTaxableSales.toFixed(2)},${r.taxableSales.toFixed(2)},${r.vatAmount.toFixed(2)},${r.originalRef ?? ''},${r.status}\n`;
      });
      csv += `TOTAL,,,,,,"${salesVatBook.totals.totalSales.toFixed(2)}",${salesVatBook.totals.nonTaxableSales.toFixed(2)},${salesVatBook.totals.taxableSales.toFixed(2)},${salesVatBook.totals.vatAmount.toFixed(2)},,\n`;
    } else if (tab === 'purchase_vat_book') {
      csv = 'Date (BS),Date (AD),Doc Type,Internal Ref,Supplier Bill No,Supplier Name,Supplier PAN,Total Purchase (NPR),Non-VAT / Exempt,Taxable Purchase,13% Input VAT,Original Ref\n';
      purchaseVatBook.rows.forEach((r) => {
        csv += `${r.dateBs},${r.dateAd},${r.documentType},${r.internalRef},${r.supplierInvoiceNo},"${r.supplierName}",${r.supplierPan},${r.totalPurchase.toFixed(2)},${r.nonTaxablePurchase.toFixed(2)},${r.taxablePurchase.toFixed(2)},${r.vatAmount.toFixed(2)},${r.originalRef ?? ''}\n`;
      });
      csv += `TOTAL,,,,,,,"${purchaseVatBook.totals.totalPurchase.toFixed(2)}",${purchaseVatBook.totals.nonTaxablePurchase.toFixed(2)},${purchaseVatBook.totals.taxablePurchase.toFixed(2)},${purchaseVatBook.totals.vatAmount.toFixed(2)},\n`;
    } else if (tab === 'annex13') {
      csv = 'PAN/VAT,Party Name,Role,Taxable,Exempt,VAT 13%,Total,Exceeds 1L\n';
      annex13.forEach((r) => {
        csv += `${r.panVatNo},"${r.partyName}",${r.type},${r.taxableSalesOrPurchase.toFixed(2)},${r.exemptAmount.toFixed(2)},${r.vatAmount.toFixed(2)},${r.totalAmount.toFixed(2)},${r.totalAmount >= 100000 ? 'Yes' : 'No'}\n`;
      });
    } else if (tab === 'maskebari') {
      csv = 'Register,Bill No,Date BS,Party,PAN,Taxable,VAT 13%,Total\n';
      maskebariFiltered.invoices.forEach((i) => {
        csv += `Sales,${i.billNo},${i.dateBs},"${i.customerName}",${i.customerPan || 'N/A'},${i.taxableAmount.toFixed(2)},${i.vatAmount.toFixed(2)},${i.totalAmount.toFixed(2)}\n`;
      });
      maskebariFiltered.purchases.forEach((p) => {
        csv += `Purchase,${p.billRefNo},${p.dateBs},"${p.supplierName}",${p.supplierPan || 'N/A'},${p.baseAmount.toFixed(2)},${p.vatAmount.toFixed(2)},${p.grossAmount.toFixed(2)}\n`;
      });
    } else if (tab === 'assets') {
      csv = 'Code,Name,Pool,Rate %,Cost Basis,Accumulated Dep,Opening WDV,Projected Dep\n';
      schedule2.rows.forEach((r) => {
        csv += `${r.asset.assetCode},"${r.asset.name}",${r.asset.pool},${r.asset.ratePercent},${r.asset.costBasis.toFixed(2)},${r.asset.accumulatedDepreciation.toFixed(2)},${r.wdvOpening.toFixed(2)},${r.annualDepreciation.toFixed(2)}\n`;
      });
    } else if (tab === 'journal') {
      csv = 'Voucher No,Date BS,Fiscal Year,Source,Narration,Account Code,Debit,Credit\n';
      state.journalEntries.forEach((j) => {
        j.lines.forEach((l) => {
          csv += `${j.voucherNo},${j.dateBs},${j.fiscalYear},${j.sourceType},"${j.narration}",${l.accountCode},${l.debit.toFixed(2)},${l.credit.toFixed(2)}\n`;
        });
      });
    } else if (tab === 'closing') {
      csv = 'Closed FY,Next FY,Closing Date BS,Closing Voucher,Net Profit Transferred,Total Assets,Total Liabilities,Total Equity\n';
      (state.closedFiscalYears ?? []).forEach((c) => {
        csv += `${c.fiscalYear},${c.nextFiscalYear},${c.closedDateBs},${c.closingVoucherNo},${c.netProfitTransferred.toFixed(2)},${c.totalAssets.toFixed(2)},${c.totalLiabilities.toFixed(2)},${c.totalEquity.toFixed(2)}\n`;
      });
    } else {
      csv = `Metric,Amount (NPR)\nGross Sales,${summary.totalRevenue.toFixed(2)}\nSales Returns,${summary.salesReturns.toFixed(2)}\nNet Sales,${summary.netSales.toFixed(2)}\nTotal Expenses,${summary.totalExpenses.toFixed(2)}\nNet Profit,${summary.netProfit.toFixed(2)}\n`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-${tab}-${state.company.fiscalYear.replace('/', '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          {(
            [
              { id: 'trial', label: tx(language, 'Trial Balance', 'सन्तुलन परीक्षण') },
              { id: 'pnl', label: tx(language, 'Profit & Loss', 'नाफा-नोक्सान') },
              { id: 'balance', label: tx(language, 'Balance Sheet', 'वासलात') },
              { id: 'journal', label: tx(language, 'Journal Book', 'जर्नल किताब') },
              { id: 'sales_vat_book', label: tx(language, 'Sales VAT Book', 'बिक्री खाता') },
              { id: 'purchase_vat_book', label: tx(language, 'Purchase VAT Book', 'खरिद खाता') },
              { id: 'maskebari', label: tx(language, 'VAT Maskebari', 'भ्याट मास्केबारी') },
              { id: 'annex13', label: tx(language, 'Annex 13', 'अनुसूची १३') },
              { id: 'assets', label: tx(language, 'Fixed Assets (Sch. 2)', 'स्थिर सम्पत्ति') },
              { id: 'closing', label: tx(language, 'Year-End Closing', 'वर्ष बन्द') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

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

          {(tab === 'trial' || tab === 'pnl') && (
            <select
              aria-label={tx(language, 'Filter report by Fiscal Year', 'आर्थिक वर्ष छान्नुहोस्')}
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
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
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 w-fit"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Print Register', 'खाता प्रिन्ट')}
            </button>
          )}

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 w-fit"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Download CSV', 'CSV डाउनलोड')}
          </button>
        </div>
      </div>

      {/* Period Filter Bar for VAT Maskebari & IRD VAT Books */}
      {isVatPeriodTab && (
        <section className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
          <div className="text-xs">
            <span className="font-semibold text-slate-900">
              {tx(language, 'IRD Bikram Sambat Tax Period:', 'IRD बि.सं. कर अवधि:')}
            </span>{' '}
            <span className="text-slate-600">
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
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-md"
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
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-md"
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
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {tx(language, 'IRD Sales VAT Book (Bikri Khata — Annex 5)', 'आन्तरिक राजस्व बिक्री खाता (Bikri Khata — अनुसूची ५)')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {state.company.legalName} · PAN/VAT: <span className="font-mono">{state.company.panVatNo}</span> · FY {maskebariFy}
                {maskebariMonth !== 'ALL' ? ` · ${maskebariMonth}` : ''}
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700">
              {salesVatBook.totals.invoiceCount} {tx(language, 'Invoices', 'बीजक')} · {salesVatBook.totals.creditNoteCount} {tx(language, 'CN', 'क्रेडिट नोट')}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'Date (BS / AD)', 'मिति (बि.सं.)')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Bill / CN No', 'बीजक / CN नं.')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Buyer Name', 'खरिदकर्ताको नाम')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Buyer PAN', 'खरिदकर्ताको PAN')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Total Sales', 'जम्मा बिक्री')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Exempt Sales', 'कर नलाग्ने बिक्री')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Taxable Sales', 'करयोग्य बिक्री')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, '13% VAT', 'कर (१३% भ्याट)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesVatBook.rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      {tx(language, 'No sales invoices or credit notes in the selected BS period.', 'छानिएको अवधिमा कुनै बिक्री बीजक वा क्रेडिट नोट छैन।')}
                    </td>
                  </tr>
                ) : (
                  salesVatBook.rows.map((r) => (
                    <tr key={r.id} className={r.documentType === 'CREDIT_NOTE' ? 'bg-red-50/35 text-red-800' : ''}>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div>{formatBsDisplay(r.dateBs)}</div>
                        <div className="font-mono text-[10px] text-slate-400">{r.dateAd}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                        <div className="font-medium">{r.billNo}</div>
                        {r.originalRef && (
                          <div className="text-[10px]">{tx(language, 'Ref:', 'सन्दर्भ:')} {r.originalRef}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium">{r.customerName}</td>
                      <td className="py-2.5 px-4 font-mono">{r.customerPan}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.totalSales, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.nonTaxableSales, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.taxableSales, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">{formatNpr(r.vatAmount, false)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-900">
                  <td colSpan={4} className="py-3 px-4">
                    {tx(language, 'Net Sales VAT Book Totals (Invoices - Credit Notes)', 'खुद बिक्री खाता जम्मा (क्रेडिट नोट घटाएर)')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNpr(salesVatBook.totals.totalSales, false)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNpr(salesVatBook.totals.nonTaxableSales, false)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNpr(salesVatBook.totals.taxableSales, false)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-800">{formatNpr(salesVatBook.totals.vatAmount, false)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* Dedicated IRD Purchase VAT Book (खरिद खाता / Annex 6) */}
      {tab === 'purchase_vat_book' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {tx(language, 'IRD Purchase VAT Book (Kharid Khata — Annex 6)', 'आन्तरिक राजस्व खरिद खाता (Kharid Khata — अनुसूची ६)')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {state.company.legalName} · PAN/VAT: <span className="font-mono">{state.company.panVatNo}</span> · FY {maskebariFy}
                {maskebariMonth !== 'ALL' ? ` · ${maskebariMonth}` : ''}
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700">
              {purchaseVatBook.totals.purchaseCount} {tx(language, 'Bills', 'बिल')} · {purchaseVatBook.totals.debitNoteCount} {tx(language, 'DN', 'डेबिट नोट')}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'Date (BS / AD)', 'मिति (बि.सं.)')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Ref / Supplier Bill', 'बिल / सन्दर्भ नं.')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Supplier Name', 'आपूर्तिकर्ताको नाम')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Supplier PAN', 'आपूर्तिकर्ता PAN')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Total Purchase', 'जम्मा खरिद')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Non-VAT / Exempt', 'भ्याट नलाग्ने')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Taxable Purchase', 'करयोग्य खरिद')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, '13% Input VAT', 'खरिद कर (१३%)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseVatBook.rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      {tx(language, 'No purchase bills or debit notes in the selected BS period.', 'छानिएको अवधिमा कुनै खरिद बिल वा डेबिट नोट छैन।')}
                    </td>
                  </tr>
                ) : (
                  purchaseVatBook.rows.map((r) => (
                    <tr key={r.id} className={r.documentType === 'DEBIT_NOTE' ? 'bg-amber-50/35 text-amber-900' : ''}>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div>{formatBsDisplay(r.dateBs)}</div>
                        <div className="font-mono text-[10px] text-slate-400">{r.dateAd}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                        <div className="font-medium">{r.internalRef}</div>
                        <div className="text-[10px] text-slate-500">{r.supplierInvoiceNo}</div>
                      </td>
                      <td className="py-2.5 px-4 font-medium">{r.supplierName}</td>
                      <td className="py-2.5 px-4 font-mono">{r.supplierPan}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.totalPurchase, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.nonTaxablePurchase, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(r.taxablePurchase, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">{formatNpr(r.vatAmount, false)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-900">
                  <td colSpan={4} className="py-3 px-4">
                    {tx(language, 'Net Purchase VAT Book Totals (Bills - Debit Notes)', 'खुद खरिद खाता जम्मा (डेबिट नोट घटाएर)')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNpr(purchaseVatBook.totals.totalPurchase, false)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNpr(purchaseVatBook.totals.nonTaxablePurchase, false)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNpr(purchaseVatBook.totals.taxablePurchase, false)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-800">{formatNpr(purchaseVatBook.totals.vatAmount, false)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {tab === 'trial' && (
        <section
          id="gl-reports-card"
          className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'gl-reports-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {tx(language, 'Trial Balance', 'सन्तुलन परीक्षण (Trial Balance)')} (
                {fyFilter === 'ALL'
                  ? tx(language, `Cumulative · Active FY ${state.company.fiscalYear}`, `एकीकृत · सक्रिय आ.व. ${state.company.fiscalYear}`)
                  : tx(language, `FY ${fyFilter} Operational`, `आ.व. ${fyFilter} सञ्चालन`)}
                )
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {state.journalEntries.length} {tx(language, 'posted vouchers · Status:', 'भौचर प्रविष्ट · अवस्था:')}{' '}
                <span
                  className={
                    tb.isBalanced
                      ? 'text-emerald-700 font-medium'
                      : 'text-red-700 font-medium'
                  }
                >
                  {tb.isBalanced
                    ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                    : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
                </span>{' '}
                · {tx(language, 'Click any account to inspect its running Khata ledger.', 'खाता विवरण हेर्न कुनै पनि लेजरमा क्लिक गर्नुहोस्।')}
              </p>
            </div>
            {onCreateCustomAccount && (
              <button
                type="button"
                onClick={() => {
                  setAccError('');
                  setShowAddAccount(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Add GL Account', 'नयाँ GL खाता')}
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'Code', 'कोड')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Account Head', 'खाताको शीर्षक')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Class', 'वर्ग')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Net Debit (NPR)', 'खुद डेबिट (रू)')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Net Credit (NPR)', 'खुद क्रेडिट (रू)')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Khata', 'खाता')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {tb.rows.map((row) => (
                  <tr
                    key={row.accountCode}
                    className="hover:bg-slate-50 cursor-pointer"
                    onClick={() => setKhataCode(row.accountCode)}
                  >
                    <td className="py-2.5 px-4 font-mono text-slate-600">{row.accountCode}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {language === 'ne' ? row.accountNameNe : row.accountName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">{row.accountType}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.netDebit > 0 ? formatNpr(row.netDebit, false) : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.netCredit > 0 ? formatNpr(row.netCredit, false) : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setKhataCode(row.accountCode);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Ledger', 'खाता')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900">
                  <td colSpan={3} className="py-3 px-4">{tx(language, 'Total', 'जम्मा')}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatNpr(tb.totalDebit, false)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatNpr(tb.totalCredit, false)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {tab === 'pnl' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 max-w-2xl">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {tx(language, 'Income Statement', 'आय विवरण (नाफा-नोक्सान)')} (
              {fyFilter === 'ALL'
                ? tx(language, 'Profit & Loss · Cumulative', 'नाफा-नोक्सान · एकीकृत')
                : tx(language, `Profit & Loss · FY ${fyFilter}`, `नाफा-नोक्सान · आ.व. ${fyFilter}`)}
              )
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {tx(language, 'Accrual summary excluding recoverable VAT', 'फिर्ता हुने भ्याट बाहेकको एक्रूअल सारांश')}
            </p>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            <div className="py-3 flex justify-between">
              <span className="text-slate-700">{tx(language, 'Gross Sales & Other Income', 'कुल बिक्री र अन्य आम्दानी')}</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatNpr(summary.totalRevenue)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-700">{tx(language, 'Less: Sales Returns (Credit Notes)', 'घटाउ: बिक्री फिर्ता (क्रेडिट नोट)')}</span>
              <span className="font-mono tabular-nums text-red-700">
                -{formatNpr(summary.salesReturns)}
              </span>
            </div>
            <div className="py-3 flex justify-between font-semibold">
              <span className="text-slate-900">{tx(language, 'Net Operating Revenue', 'खुद सञ्चालन आम्दानी')}</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatNpr(summary.netSales)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-700">
                {tx(language, 'Less: COGS, Payroll, Rent, Depreciation & Expenses', 'घटाउ: लागत, तलब, भाडा, ह्रासकट्टी र खर्च')}
              </span>
              <span className="font-mono tabular-nums text-slate-900">
                -{formatNpr(summary.totalExpenses)}
              </span>
            </div>
            <div className="py-4 flex justify-between text-base font-bold border-t border-slate-300">
              <span className="text-slate-900">{tx(language, 'Net Operating Profit / (Loss)', 'खुद सञ्चालन नाफा / (नोक्सान)')}</span>
              <span
                className={`font-mono tabular-nums ${
                  summary.netProfit >= 0 ? 'text-teal-800' : 'text-red-700'
                }`}
              >
                {formatNpr(summary.netProfit)}
              </span>
            </div>
          </div>
        </section>
      )}

      {tab === 'balance' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">
              {tx(
                language,
                `Statement of Financial Position (Balance Sheet — FY ${state.company.fiscalYear})`,
                `वित्तीय अवस्थाको विवरण (वासलात — आ.व. ${state.company.fiscalYear})`
              )}
            </span>
            <span
              className={
                balanceSheet.isBalanced
                  ? 'text-emerald-700 font-semibold'
                  : 'text-red-700 font-semibold'
              }
            >
              {balanceSheet.isBalanced
                ? tx(
                    language,
                    `Balanced: Assets (${formatNpr(balanceSheet.totalAssets)}) = Liabilities + Equity (${formatNpr(balanceSheet.totalLiabilitiesAndEquity)})`,
                    `सन्तुलित: सम्पत्ति (${formatNpr(balanceSheet.totalAssets)}) = दायित्व + पूँजी (${formatNpr(balanceSheet.totalLiabilitiesAndEquity)})`
                  )
                : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                {tx(language, 'Assets', 'सम्पत्तिहरू (Assets)')}
              </h3>
              <div className="divide-y divide-slate-100 text-xs">
                {balanceSheet.assets.map((line) => (
                  <button
                    key={line.code}
                    type="button"
                    onClick={() => setKhataCode(line.code)}
                    className="w-full py-2.5 flex justify-between gap-3 text-left hover:bg-slate-50 px-1 rounded"
                  >
                    <span className="text-slate-700">
                      <span className="font-mono text-slate-400 mr-2">{line.code}</span>
                      {line.name}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        line.amount < 0 ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {formatNpr(line.amount)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="pt-3 border-t-2 border-slate-300 flex justify-between text-sm font-bold text-slate-900">
                <span>{tx(language, 'Total Assets', 'जम्मा सम्पत्ति')}</span>
                <span className="font-mono tabular-nums">
                  {formatNpr(balanceSheet.totalAssets)}
                </span>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                  {tx(language, 'Liabilities', 'दायित्वहरू (Liabilities)')}
                </h3>
                <div className="divide-y divide-slate-100 text-xs mt-1">
                  {balanceSheet.liabilities.length === 0 ? (
                    <p className="py-3 text-slate-400">{tx(language, 'No outstanding liabilities', 'बाँकी दायित्व छैन')}</p>
                  ) : (
                    balanceSheet.liabilities.map((line) => (
                      <button
                        key={line.code}
                        type="button"
                        onClick={() => setKhataCode(line.code)}
                        className="w-full py-2.5 flex justify-between gap-3 text-left hover:bg-slate-50 px-1 rounded"
                      >
                        <span className="text-slate-700">
                          <span className="font-mono text-slate-400 mr-2">{line.code}</span>
                          {line.name}
                        </span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {formatNpr(line.amount)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between text-xs font-semibold text-slate-800">
                  <span>{tx(language, 'Total Liabilities', 'जम्मा दायित्व')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(balanceSheet.totalLiabilities)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                  {tx(language, 'Equity & Reserves', 'पूँजी र जगेडा')}
                </h3>
                <div className="divide-y divide-slate-100 text-xs mt-1">
                  {balanceSheet.equity.map((line) => (
                    <div key={line.code} className="py-2.5 flex justify-between gap-3 px-1">
                      <span className="text-slate-700">
                        <span className="font-mono text-slate-400 mr-2">{line.code}</span>
                        {line.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatNpr(line.amount)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t-2 border-slate-300 flex justify-between text-sm font-bold text-slate-900">
                  <span>{tx(language, 'Total Liabilities & Equity', 'जम्मा दायित्व र पूँजी')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(balanceSheet.totalLiabilitiesAndEquity)}
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {tab === 'journal' && (
        <JournalBookSection state={state} language={language} onPostManualJournal={onPostManualJournal} />
      )}

      {tab === 'maskebari' && (
        <div
          id="vat-maskebari-card"
          className={`space-y-6 ${focusTarget === 'vat-maskebari-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                {tx(
                  language,
                  'Monthly BS VAT Maskebari Return (Due 25th of Following Month)',
                  'मासिक बि.सं. भ्याट मास्केबारी विवरण (अर्को महिनाको २५ गते भित्र दाखिला)'
                )}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tx(
                  language,
                  'Filters Bikri Khata, Credit Notes, Kharid Khata, and Debit Notes by Nepali Bikram Sambat tax period.',
                  'नेपाली विक्रम सम्वत् कर अवधि अनुसार बिक्री खाता, क्रेडिट नोट, खरिद खाता र डेबिट नोट देखाउँछ।'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-slate-500">
                  {tx(language, `Net Taxable Sales (${maskebariReport.invoiceCount} bills)`, `खुद करयोग्य बिक्री (${maskebariReport.invoiceCount} बिल)`)}
                </p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(maskebariReport.netTaxableSales)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">
                  {tx(language, `Net Output VAT (After ${maskebariReport.creditNoteCount} CN)`, `खुद बिक्री भ्याट (${maskebariReport.creditNoteCount} CN पछि)`)}
                </p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(maskebariReport.netOutputVat)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">
                  {tx(language, `Net Input VAT Credit (${maskebariReport.purchaseCount} bills)`, `खुद खरिद भ्याट क्रेडिट (${maskebariReport.purchaseCount} बिल)`)}
                </p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(maskebariReport.netInputVat)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{tx(language, 'Period Net VAT Payable / (Credit)', 'अवधिमा तिर्नुपर्ने खुद भ्याट / (क्रेडिट)')}</p>
                <p className="mt-1 text-lg font-bold font-mono tabular-nums text-teal-800">
                  {formatNpr(maskebariReport.netVatPayable)}
                </p>
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {tx(
                  language,
                  `Sales Register (Bikri Khata) — ${maskebariFiltered.invoices.length} Invoices, ${maskebariFiltered.creditNotes.length} CN`,
                  `बिक्री खाता — ${maskebariFiltered.invoices.length} बीजक, ${maskebariFiltered.creditNotes.length} क्रेडिट नोट`
                )}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">{tx(language, 'Date (BS)', 'मिति (बि.सं.)')}</th>
                    <th className="py-2.5 px-4">{tx(language, 'Bill No', 'बिल नं.')}</th>
                    <th className="py-2.5 px-4">{tx(language, 'Buyer & PAN', 'ग्राहक र PAN')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Taxable', 'करयोग्य')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Exempt', 'करछुट')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, '13% VAT', '१३% भ्याट')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Gross Total', 'कुल जम्मा')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {maskebariFiltered.invoices.map((inv) => (
                    <tr key={inv.id} className={inv.status === 'REVERSED' ? 'text-slate-400' : ''}>
                      <td className="py-2.5 px-4">{formatBsDisplay(inv.dateBs)}</td>
                      <td className="py-2.5 px-4 font-mono">{inv.billNo}</td>
                      <td className="py-2.5 px-4">
                        {inv.customerName} ({inv.customerPan || 'N/A'})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(inv.taxableAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(inv.nonTaxableAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(inv.vatAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                        {formatNpr(inv.totalAmount, false)}
                      </td>
                    </tr>
                  ))}
                  {maskebariFiltered.creditNotes.map((cn) => (
                    <tr key={cn.id} className="text-red-700 bg-red-50/30">
                      <td className="py-2.5 px-4">{formatBsDisplay(cn.dateBs)}</td>
                      <td className="py-2.5 px-4 font-mono">{cn.creditNoteNo}</td>
                      <td className="py-2.5 px-4">
                        {cn.customerName} ({tx(language, 'Against', 'सन्दर्भ')} {cn.originalBillNo})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        -{formatNpr(cn.taxableAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        -{formatNpr(cn.nonTaxableAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        -{formatNpr(cn.vatAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                        -{formatNpr(cn.totalAmount, false)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {tx(
                  language,
                  `Purchase Register (Kharid Khata) — ${maskebariFiltered.purchases.length} Bills, ${maskebariFiltered.debitNotes.length} DN`,
                  `खरिद खाता — ${maskebariFiltered.purchases.length} बिल, ${maskebariFiltered.debitNotes.length} डेबिट नोट`
                )}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">{tx(language, 'Date (BS)', 'मिति (बि.सं.)')}</th>
                    <th className="py-2.5 px-4">{tx(language, 'Ref / Supplier Bill', 'सन्दर्भ / आपूर्तिकर्ता बिल')}</th>
                    <th className="py-2.5 px-4">{tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र PAN')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Taxable', 'करयोग्य')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Non-VAT', 'गैर-भ्याट')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, '13% Input VAT', 'खरिद भ्याट (१३%)')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Gross Total', 'कुल जम्मा')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {maskebariFiltered.purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4">{formatBsDisplay(p.dateBs)}</td>
                      <td className="py-2.5 px-4 font-mono">
                        {p.billRefNo} ({p.supplierInvoiceNo})
                      </td>
                      <td className="py-2.5 px-4">
                        {p.supplierName} ({p.supplierPan || 'N/A'})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {p.vatAmount > 0 ? formatNpr(p.baseAmount, false) : '0.00'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {p.vatAmount === 0 ? formatNpr(p.baseAmount, false) : '0.00'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(p.vatAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                        {formatNpr(p.grossAmount, false)}
                      </td>
                    </tr>
                  ))}
                  {maskebariFiltered.debitNotes.map((dn) => (
                    <tr key={dn.id} className="text-amber-800 bg-amber-50/30">
                      <td className="py-2.5 px-4">{formatBsDisplay(dn.dateBs)}</td>
                      <td className="py-2.5 px-4 font-mono">{dn.debitNoteNo}</td>
                      <td className="py-2.5 px-4">
                        {dn.supplierName} ({tx(language, 'Against', 'सन्दर्भ')} {dn.originalBillRefNo})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        -{dn.vatAmount > 0 ? formatNpr(dn.baseAmount, false) : '0.00'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        -{dn.vatAmount === 0 ? formatNpr(dn.baseAmount, false) : '0.00'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        -{formatNpr(dn.vatAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                        -{formatNpr(dn.totalAmount, false)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'annex13' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {tx(language, 'Annex 13 — Counterparty Transaction Schedule', 'अनुसूची १३ — असामी कारोबार विवरण')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tx(
                  language,
                  'Annual PAN-grouped totals net of Credit Notes & Debit Notes. Highlighted rows exceed the NPR 1,00,000 IRD disclosure threshold.',
                  'क्रेडिट र डेबिट नोट घटाएर वार्षिक PAN अनुसारको कुल कारोबार। रू १,००,००० भन्दा माथिका पङ्क्ति हाइलाइट गरिएको छ।'
                )}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={annexThresholdOnly}
                onChange={(e) => setAnnexThresholdOnly(e.target.checked)}
              />
              {tx(language, 'Show Only ≥ NPR 1,00,000', '≥ रू १,००,००० मात्र देखाउनुहोस्')}
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'PAN / VAT No', 'PAN / VAT नं.')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Counterparty Name', 'असामीको नाम')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Nature', 'प्रकार')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Taxable Value', 'करयोग्य रकम')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Exempt', 'करछुट')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'VAT (13%)', 'भ्याट (१३%)')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Net Total (NPR)', 'खुद जम्मा (रू)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {annex13.map((row, idx) => {
                  const meetsThreshold = row.totalAmount >= 100000;
                  return (
                    <tr
                      key={`${row.panVatNo}-${row.type}-${idx}`}
                      className={meetsThreshold ? 'bg-teal-50/35' : ''}
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-700">
                        {row.panVatNo}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {row.partyName}
                        {meetsThreshold && (
                          <span className="ml-2 text-[11px] font-mono text-teal-800">
                            · ≥1L Annex 13
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {row.type} ({row.txCount})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(row.taxableSalesOrPurchase, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(row.exemptAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(row.vatAmount, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatNpr(row.totalAmount, false)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'assets' && (
        <div
          id="fixed-assets-card"
          className={`space-y-6 ${focusTarget === 'fixed-assets-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {tx(language, 'Schedule 2 Fixed Assets & Tax Depreciation (Pools A–E)', 'अनुसूची २ स्थिर सम्पत्ति र कर ह्रासकट्टी (समूह A–E)')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tx(
                    language,
                    'WDV Pool rates (5%/25%/20%/15%/SLM) · Shrawan–Poush 100%, Magh–Chaitra 2/3, Baisakh–Ashadh 1/3 · Pool < NPR 2,000 full write-off.',
                    'ह्रास दर (५%/२५%/२०%/१५%/SLM) · साउन–पुस १००%, माघ–चैत २/३, वैशाख–असार १/३ · रू २,००० भन्दा कम पूरा कट्टा।'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAssetError('');
                    setShowAddAsset(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Add Asset', 'सम्पत्ति थप्नुहोस्')}
                </button>
                <button
                  type="button"
                  onClick={handleTriggerDepreciation}
                  disabled={schedule2.totalDepreciation <= 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Post Depreciation', 'ह्रासकट्टी प्रविष्ट')} ({formatNpr(schedule2.totalDepreciation)})
                </button>
              </div>
            </div>

            {depError && (
              <div className="mx-5 mt-4 p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {depError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">{tx(language, 'Code & Pool', 'कोड र समूह')}</th>
                    <th className="py-2.5 px-4">{tx(language, 'Asset Description', 'सम्पत्ति विवरण')}</th>
                    <th className="py-2.5 px-4">{tx(language, 'Acquired (BS)', 'खरिद मिति')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Cost Basis', 'मूल लागत')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Accum. Dep', 'संचित ह्रास')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'Opening WDV', 'प्रारम्भिक WDV')}</th>
                    <th className="py-2.5 px-4 text-right">{tx(language, 'FY Dep', 'वार्षिक ह्रास')} ({state.company.fiscalYear})</th>
                    {onDisposeFixedAsset && <th className="py-2.5 px-4 text-right">{tx(language, 'Dispose', 'निस्कासन')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedule2.rows.map((r) => (
                    <tr key={r.asset.id}>
                      <td className="py-2.5 px-4 font-mono">
                        <span className="font-medium text-slate-900">{r.asset.assetCode}</span>
                        <span className="ml-1.5 text-slate-500">
                          Pool {r.asset.pool} ({r.asset.ratePercent}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {r.asset.name}
                        {r.lowPoolWriteOffApplied && (
                          <span className="ml-2 text-[11px] font-normal text-amber-800">
                            · &lt;2,000 Write-off
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {formatBsDisplay(r.asset.acquiredDateBs)} ·{' '}
                        {Math.round(r.absorptionFactor * 100)}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(r.asset.costBasis, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatNpr(r.asset.accumulatedDepreciation, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatNpr(r.wdvOpening, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-800">
                        {formatNpr(r.annualDepreciation, false)}
                      </td>
                      {onDisposeFixedAsset && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setDisposeError('');
                              setDisposeProceeds(String(r.wdvOpening));
                              setDisposeTarget(r.asset);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Dispose', 'हटाउनुहोस्')}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {disposedAssets.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  {tx(language, 'Disposed / Sold Fixed Assets Register', 'बिक्री / निस्कासन भएका स्थिर सम्पत्तिहरू')}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4">{tx(language, 'Code', 'कोड')}</th>
                      <th className="py-2.5 px-4">{tx(language, 'Asset', 'सम्पत्ति')}</th>
                      <th className="py-2.5 px-4">{tx(language, 'Disposed (BS)', 'निस्कासन मिति')}</th>
                      <th className="py-2.5 px-4 text-right">{tx(language, 'Original Cost', 'मूल लागत')}</th>
                      <th className="py-2.5 px-4 text-right">{tx(language, 'Accum. Dep', 'संचित ह्रास')}</th>
                      <th className="py-2.5 px-4 text-right">{tx(language, 'Disposal Proceeds', 'बिक्री प्राप्ति')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {disposedAssets.map((a) => (
                      <tr key={a.id} className="text-slate-600">
                        <td className="py-2.5 px-4 font-mono">{a.assetCode}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{a.name}</td>
                        <td className="py-2.5 px-4">
                          {a.disposedDateBs ? formatBsDisplay(a.disposedDateBs) : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {formatNpr(a.costBasis, false)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {formatNpr(a.accumulatedDepreciation, false)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatNpr(a.disposalProceeds ?? 0, false)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {tab === 'closing' && (
        <div
          id="year-end-closing-card"
          className={focusTarget === 'year-end-closing-card' ? 'kosh-focus-highlight rounded-lg' : ''}
        >
          <YearEndClosingSection state={state} language={language} onCloseFiscalYear={onCloseFiscalYear} />
        </div>
      )}

      {/* Account Ledger (Khata) Drilldown Modal */}
      {khataLedger && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="khata-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 id="khata-modal-title" className="text-base font-semibold text-slate-900">
                  {tx(language, 'Account Ledger (Khata):', 'लेजर खाता विवरण:')} {khataLedger.account?.code} · {language === 'ne' ? khataLedger.account?.nameNe : khataLedger.account?.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {khataLedger.account?.nameNe} · Total Dr {formatNpr(khataLedger.totalDebit)} · Total Cr{' '}
                  {formatNpr(khataLedger.totalCredit)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKhataCode(null)}
                aria-label={tx(language, 'Close account ledger dialog', 'बन्द गर्नुहोस्')}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              {khataLedger.rows.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  {tx(language, 'No posted journal lines for this GL account in the selected scope.', 'यस खातामा कुनै भौचर प्रविष्टि भेटिएन।')}
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3">{tx(language, 'Date (BS)', 'मिति (बि.सं.)')}</th>
                      <th className="py-2 px-3">{tx(language, 'Voucher', 'भौचर')}</th>
                      <th className="py-2 px-3">{tx(language, 'Narration', 'विवरण')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'Debit', 'डेबिट')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'Credit', 'क्रेडिट')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'Running Bal.', 'बाँकी')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {khataLedger.rows.map((r, idx) => (
                      <tr key={`${r.entryId}-${idx}`}>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                          {formatBsDisplay(r.dateBs)}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-900">{r.voucherNo}</td>
                        <td className="py-2 px-3 text-slate-700">{r.narration}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {r.debit > 0 ? formatNpr(r.debit, false) : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {r.credit > 0 ? formatNpr(r.credit, false) : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatNpr(Math.abs(r.runningBalance), false)}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            {r.runningBalance >= 0 ? 'Dr' : 'Cr'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Custom GL Account Modal */}
      {showAddAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-acc-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="add-acc-title" className="text-base font-semibold text-slate-900">
                {tx(language, 'Create Custom GL Account', 'नयाँ GL खाता थप्नुहोस्')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAccount(false)}
                aria-label={tx(language, 'Close add account dialog', 'बन्द गर्नुहोस्')}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {accError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {accError}
              </div>
            )}
            <form onSubmit={handleSaveCustomAccount} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="acc-code" className="block font-medium text-slate-700 mb-1">
                    {tx(language, '4-Digit GL Code', '४-अङ्के GL कोड')}
                  </label>
                  <input
                    id="acc-code"
                    type="text"
                    maxLength={4}
                    value={accCode}
                    onChange={(e) => setAccCode(e.target.value)}
                    placeholder="5120"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="acc-type" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Account Class', 'खाताको वर्ग')}
                  </label>
                  <select
                    id="acc-type"
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as Account['type'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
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
                <label htmlFor="acc-name" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Account Name (English)', 'खाताको नाम (अंग्रेजी)')}
                </label>
                <input
                  id="acc-name"
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Electricity & Water Expense"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="acc-name-ne" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Nepali Label (Optional)', 'नेपाली नाम (ऐच्छिक)')}
                </label>
                <input
                  id="acc-name-ne"
                  type="text"
                  value={accNameNe}
                  onChange={(e) => setAccNameNe(e.target.value)}
                  placeholder="बिजुली र पानी खर्च"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddAccount(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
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
          </div>
        </div>
      )}

      {/* Add Fixed Asset Modal */}
      {showAddAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-asset-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="add-asset-title" className="text-base font-semibold text-slate-900">
                {tx(language, 'Register Fixed Asset (Schedule 2)', 'स्थिर सम्पत्ति दर्ता (अनुसूची २)')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                aria-label={tx(language, 'Close fixed asset dialog', 'बन्द गर्नुहोस्')}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {assetError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {assetError}
              </div>
            )}
            <form onSubmit={handleSaveAsset} className="space-y-3 text-xs">
              <div>
                <label htmlFor="fa-name" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Asset Name', 'सम्पत्तिको नाम')}
                </label>
                <input
                  id="fa-name"
                  type="text"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="Laptop Dell Latitude"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="fa-pool" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Tax Depreciation Pool', 'कर ह्रासकट्टी समूह')}
                </label>
                <select
                  id="fa-pool"
                  value={assetPool}
                  onChange={(e) => setAssetPool(e.target.value as TaxAssetPool)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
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
                  <label htmlFor="fa-date" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Purchase Date (AD)', 'खरिद मिति (AD)')}
                  </label>
                  <input
                    id="fa-date"
                    type="date"
                    value={assetDateAd}
                    onChange={(e) => setAssetDateAd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="fa-cost" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Cost Basis (NPR)', 'लागत मूल्य (रू)')}
                  </label>
                  <input
                    id="fa-cost"
                    type="number"
                    step="0.01"
                    value={assetCost}
                    onChange={(e) => setAssetCost(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              {assetPool === 'E' && (
                <div>
                  <label htmlFor="fa-life" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Useful Life (Years for SLM)', 'उपयोगी आयु (वर्ष)')}
                  </label>
                  <input
                    id="fa-life"
                    type="number"
                    min="1"
                    value={assetLife}
                    onChange={(e) => setAssetLife(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddAsset(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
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
          </div>
        </div>
      )}

      {/* Dispose Fixed Asset Modal */}
      {disposeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispose-asset-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="dispose-asset-title" className="text-base font-semibold text-slate-900">
                {tx(language, 'Dispose Fixed Asset', 'स्थिर सम्पत्ति निस्कासन')} — {disposeTarget.assetCode}
              </h3>
              <button
                type="button"
                onClick={() => setDisposeTarget(null)}
                aria-label={tx(language, 'Close disposal dialog', 'बन्द गर्नुहोस्')}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
              <p className="font-semibold text-slate-900">{disposeTarget.name}</p>
              <p className="text-slate-600">
                {tx(language, 'Remaining Book WDV:', 'बाँकी किताब मूल्य (WDV):')}{' '}
                <span className="font-mono font-semibold">{formatNpr(disposeWdv)}</span>
              </p>
              {disposeLastInPool && (
                <p className="text-amber-800">
                  {tx(
                    language,
                    `Last active asset in Pool ${disposeTarget.pool}: disposal triggers Schedule 2 Pool Dissolution terminal gain/allowance.`,
                    `समूह ${disposeTarget.pool} को अन्तिम सम्पत्ति: बिक्री गर्दा समूह समाप्तिको नाफा/ह्रास समायोजन हुन्छ।`
                  )}
                </p>
              )}
            </div>
            {disposeError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {disposeError}
              </div>
            )}
            <form onSubmit={handleConfirmDispose} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="disp-proceeds" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Sale Proceeds (NPR, 0 if Scrap)', 'बिक्री रकम (कबाडी भए ०)')}
                  </label>
                  <input
                    id="disp-proceeds"
                    type="number"
                    min="0"
                    step="0.01"
                    value={disposeProceeds}
                    onChange={(e) => setDisposeProceeds(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="disp-mode" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Proceeds Received In', 'रकम प्राप्त माध्यम')}
                  </label>
                  <select
                    id="disp-mode"
                    value={disposeMode}
                    onChange={(e) => setDisposeMode(e.target.value as 'CASH' | 'BANK_QR')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="BANK_QR">{tx(language, 'Bank Account (GL 1020)', 'बैंक खाता (GL १०२०)')}</option>
                    <option value="CASH">{tx(language, 'Cash in Hand (GL 1010)', 'नगद खाता (GL १०१०)')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="disp-reason" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Disposal Reason / Buyer Ref', 'निस्कासन कारण / खरिदकर्ता')}
                </label>
                <input
                  id="disp-reason"
                  type="text"
                  value={disposeReason}
                  onChange={(e) => setDisposeReason(e.target.value)}
                  placeholder={tx(language, 'e.g. Sold old laptop to staff / scrapped', 'उदा. पुरानो ल्यापटप बिक्री')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDisposeTarget(null)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  {tx(language, 'Confirm Disposal', 'निस्कासन निश्चित गर्नुहोस्')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
