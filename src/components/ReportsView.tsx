import React, { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Play, X, Eye, Trash2 } from 'lucide-react';
import {
  formatBsDisplay,
  formatNpr,
  getFiscalYearBsMonths,
} from '../core/bikramSambat';
import {
  buildAnnex13Summary,
  computeAccountLedger,
  computeBalanceSheet,
  computeFinancialSummary,
  computeMonthlyVatMaskebari,
  computeTrialBalance,
  roundPaisa,
} from '../core/doubleEntry';
import {
  calculateSchedule2Depreciation,
  SCHEDULE_2_POOL_RATES,
} from '../core/nepalTaxSuite';
import { PostManualJournalInput } from '../core/fiscalClosingEngine';
import { GuideTopicId } from '../core/navigation';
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

  // Monthly Maskebari filters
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
      setAssetError(err instanceof Error ? err.message : 'Unable to register fixed asset.');
    }
  };

  const handleTriggerDepreciation = () => {
    setDepError('');
    try {
      onRunDepreciation();
    } catch (err) {
      setDepError(err instanceof Error ? err.message : 'Unable to post Schedule 2 depreciation.');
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
      setDisposeError(err instanceof Error ? err.message : 'Unable to dispose asset.');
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
      setAccError(err instanceof Error ? err.message : 'Unable to create GL account.');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          {(
            [
              { id: 'trial', label: 'Trial Balance' },
              { id: 'pnl', label: 'Profit & Loss' },
              { id: 'balance', label: 'Balance Sheet' },
              { id: 'journal', label: 'Journal Book' },
              { id: 'maskebari', label: 'VAT Maskebari' },
              { id: 'annex13', label: 'Annex 13' },
              { id: 'assets', label: 'Fixed Assets (Sch. 2)' },
              { id: 'closing', label: 'Year-End Closing' },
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
              aria-label="Filter report by Fiscal Year"
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="ALL">All Cumulative</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy} (Pre-Close)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 w-fit"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download CSV
          </button>
        </div>
      </div>

      {tab === 'trial' && (
        <section
          id="gl-reports-card"
          className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'gl-reports-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Trial Balance (
                {fyFilter === 'ALL'
                  ? `Cumulative · Active FY ${state.company.fiscalYear}`
                  : `FY ${fyFilter} Operational`}
                )
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {state.journalEntries.length} posted vouchers · Status:{' '}
                <span
                  className={
                    tb.isBalanced
                      ? 'text-emerald-700 font-medium'
                      : 'text-red-700 font-medium'
                  }
                >
                  {tb.isBalanced ? 'Balanced (Dr = Cr)' : 'Imbalance Detected'}
                </span>{' '}
                · Click any account to inspect its running Khata ledger.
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
                Add GL Account
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Account Head</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4 text-right">Net Debit (NPR)</th>
                  <th className="py-2.5 px-4 text-right">Net Credit (NPR)</th>
                  <th className="py-2.5 px-4 text-right">Khata</th>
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
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row.accountName}</td>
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
                        Ledger
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900">
                  <td colSpan={3} className="py-3 px-4">Total</td>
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
              Income Statement (
              {fyFilter === 'ALL'
                ? 'Profit & Loss · Cumulative'
                : `Profit & Loss · FY ${fyFilter}`}
              )
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Accrual summary excluding recoverable VAT
            </p>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            <div className="py-3 flex justify-between">
              <span className="text-slate-700">Gross Sales & Other Income</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatNpr(summary.totalRevenue)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-700">Less: Sales Returns (Credit Notes)</span>
              <span className="font-mono tabular-nums text-red-700">
                -{formatNpr(summary.salesReturns)}
              </span>
            </div>
            <div className="py-3 flex justify-between font-semibold">
              <span className="text-slate-900">Net Operating Revenue</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatNpr(summary.netSales)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-700">
                Less: COGS, Payroll, Rent, Depreciation & Expenses
              </span>
              <span className="font-mono tabular-nums text-slate-900">
                -{formatNpr(summary.totalExpenses)}
              </span>
            </div>
            <div className="py-4 flex justify-between text-base font-bold border-t border-slate-300">
              <span className="text-slate-900">Net Operating Profit / (Loss)</span>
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
              Statement of Financial Position (Balance Sheet — FY {state.company.fiscalYear})
            </span>
            <span
              className={
                balanceSheet.isBalanced
                  ? 'text-emerald-700 font-semibold'
                  : 'text-red-700 font-semibold'
              }
            >
              {balanceSheet.isBalanced
                ? `Balanced: Assets (${formatNpr(balanceSheet.totalAssets)}) = Liabilities + Equity (${formatNpr(balanceSheet.totalLiabilitiesAndEquity)})`
                : 'Imbalance Detected'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                Assets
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
                <span>Total Assets</span>
                <span className="font-mono tabular-nums">
                  {formatNpr(balanceSheet.totalAssets)}
                </span>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                  Liabilities
                </h3>
                <div className="divide-y divide-slate-100 text-xs mt-1">
                  {balanceSheet.liabilities.length === 0 ? (
                    <p className="py-3 text-slate-400">No outstanding liabilities</p>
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
                  <span>Total Liabilities</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(balanceSheet.totalLiabilities)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                  Equity & Reserves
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
                  <span>Total Liabilities & Equity</span>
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
        <JournalBookSection state={state} onPostManualJournal={onPostManualJournal} />
      )}

      {tab === 'maskebari' && (
        <div
          id="vat-maskebari-card"
          className={`space-y-6 ${focusTarget === 'vat-maskebari-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          {/* Monthly BS Filter Bar */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Monthly BS VAT Maskebari Return (Due 25th of Following Month)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Filters Bikri Khata, Credit Notes, Kharid Khata, and Debit Notes by Nepali Bikram Sambat tax period.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Maskebari Fiscal Year"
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
                  aria-label="Maskebari BS Month"
                  value={maskebariMonth}
                  onChange={(e) => setMaskebariMonth(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-md"
                >
                  <option value="ALL">Full Fiscal Year (12 Months)</option>
                  {bsMonthOptions.map((m) => (
                    <option key={m.prefix} value={m.prefix}>
                      {m.label} ({m.prefix})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Net Taxable Sales ({maskebariReport.invoiceCount} bills)</p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(maskebariReport.netTaxableSales)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Net Output VAT (After {maskebariReport.creditNoteCount} CN)</p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(maskebariReport.netOutputVat)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Net Input VAT Credit ({maskebariReport.purchaseCount} bills)</p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(maskebariReport.netInputVat)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Period Net VAT Payable / (Credit)</p>
                <p className="mt-1 text-lg font-bold font-mono tabular-nums text-teal-800">
                  {formatNpr(maskebariReport.netVatPayable)}
                </p>
              </div>
            </div>
          </section>

          {/* Bikri Khata (Sales Register) */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Sales Register (Bikri Khata) — {maskebariFiltered.invoices.length} Invoices, {maskebariFiltered.creditNotes.length} CN
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">Date (BS)</th>
                    <th className="py-2.5 px-4">Bill No</th>
                    <th className="py-2.5 px-4">Buyer & PAN</th>
                    <th className="py-2.5 px-4 text-right">Taxable</th>
                    <th className="py-2.5 px-4 text-right">Exempt</th>
                    <th className="py-2.5 px-4 text-right">13% VAT</th>
                    <th className="py-2.5 px-4 text-right">Gross Total</th>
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
                        {cn.customerName} (Against {cn.originalBillNo})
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

          {/* Kharid Khata (Purchase Register) */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Purchase Register (Kharid Khata) — {maskebariFiltered.purchases.length} Bills, {maskebariFiltered.debitNotes.length} DN
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">Date (BS)</th>
                    <th className="py-2.5 px-4">Ref / Supplier Bill</th>
                    <th className="py-2.5 px-4">Supplier & PAN</th>
                    <th className="py-2.5 px-4 text-right">Taxable</th>
                    <th className="py-2.5 px-4 text-right">Non-VAT</th>
                    <th className="py-2.5 px-4 text-right">13% Input VAT</th>
                    <th className="py-2.5 px-4 text-right">Gross Total</th>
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
                        {dn.supplierName} (Against {dn.originalBillRefNo})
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
                Annex 13 — Counterparty Transaction Schedule
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Annual PAN-grouped totals net of Credit Notes & Debit Notes. Highlighted rows exceed the NPR 1,00,000 IRD disclosure threshold.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={annexThresholdOnly}
                onChange={(e) => setAnnexThresholdOnly(e.target.checked)}
              />
              Show Only ≥ NPR 1,00,000
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">PAN / VAT No</th>
                  <th className="py-2.5 px-4">Counterparty Name</th>
                  <th className="py-2.5 px-4">Nature</th>
                  <th className="py-2.5 px-4 text-right">Taxable Value</th>
                  <th className="py-2.5 px-4 text-right">Exempt</th>
                  <th className="py-2.5 px-4 text-right">VAT (13%)</th>
                  <th className="py-2.5 px-4 text-right">Net Total (NPR)</th>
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
                  Schedule 2 Fixed Assets & Tax Depreciation (Pools A–E)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  WDV Pool rates (5%/25%/20%/15%/SLM) · Shrawan–Poush 100%, Magh–Chaitra 2/3, Baisakh–Ashadh 1/3 · Pool &lt; NPR 2,000 full write-off.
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
                  Add Asset
                </button>
                <button
                  type="button"
                  onClick={handleTriggerDepreciation}
                  disabled={schedule2.totalDepreciation <= 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Post Depreciation ({formatNpr(schedule2.totalDepreciation)})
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
                    <th className="py-2.5 px-4">Code & Pool</th>
                    <th className="py-2.5 px-4">Asset Description</th>
                    <th className="py-2.5 px-4">Acquired (BS)</th>
                    <th className="py-2.5 px-4 text-right">Cost Basis</th>
                    <th className="py-2.5 px-4 text-right">Accum. Dep</th>
                    <th className="py-2.5 px-4 text-right">Opening WDV</th>
                    <th className="py-2.5 px-4 text-right">FY Dep ({state.company.fiscalYear})</th>
                    {onDisposeFixedAsset && <th className="py-2.5 px-4 text-right">Dispose</th>}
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
                        {Math.round(r.absorptionFactor * 100)}% abs.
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
                            Dispose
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
                  Disposed / Sold Fixed Assets Register
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4">Code</th>
                      <th className="py-2.5 px-4">Asset</th>
                      <th className="py-2.5 px-4">Disposed (BS)</th>
                      <th className="py-2.5 px-4 text-right">Original Cost</th>
                      <th className="py-2.5 px-4 text-right">Accum. Dep</th>
                      <th className="py-2.5 px-4 text-right">Disposal Proceeds</th>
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
          <YearEndClosingSection state={state} onCloseFiscalYear={onCloseFiscalYear} />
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
                  Account Ledger (Khata): {khataLedger.account?.code} · {khataLedger.account?.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {khataLedger.account?.nameNe} · Total Dr {formatNpr(khataLedger.totalDebit)} · Total Cr{' '}
                  {formatNpr(khataLedger.totalCredit)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKhataCode(null)}
                aria-label="Close account ledger dialog"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              {khataLedger.rows.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No posted journal lines for this GL account in the selected scope.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3">Date (BS)</th>
                      <th className="py-2 px-3">Voucher</th>
                      <th className="py-2 px-3">Narration</th>
                      <th className="py-2 px-3 text-right">Debit</th>
                      <th className="py-2 px-3 text-right">Credit</th>
                      <th className="py-2 px-3 text-right">Running Bal.</th>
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
                Create Custom GL Account
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAccount(false)}
                aria-label="Close add account dialog"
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
                    4-Digit GL Code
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
                    Account Class
                  </label>
                  <select
                    id="acc-type"
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as Account['type'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="EXPENSE">Expense (Dr)</option>
                    <option value="INCOME">Income (Cr)</option>
                    <option value="ASSET">Asset (Dr)</option>
                    <option value="LIABILITY">Liability (Cr)</option>
                    <option value="EQUITY">Equity (Cr)</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="acc-name" className="block font-medium text-slate-700 mb-1">
                  Account Name (English)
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
                  Nepali Label (Optional)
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
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Create Account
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
                Register Fixed Asset (Schedule 2)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                aria-label="Close fixed asset dialog"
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
                  Asset Name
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
                  Tax Depreciation Pool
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
                    Purchase Date (AD)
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
                    Cost Basis (NPR)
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
                    Useful Life (Years for SLM)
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
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Capitalize Asset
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
                Dispose Fixed Asset — {disposeTarget.assetCode}
              </h3>
              <button
                type="button"
                onClick={() => setDisposeTarget(null)}
                aria-label="Close disposal dialog"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
              <p className="font-semibold text-slate-900">{disposeTarget.name}</p>
              <p className="text-slate-600">
                Remaining Book WDV: <span className="font-mono font-semibold">{formatNpr(disposeWdv)}</span>
              </p>
              {disposeLastInPool && (
                <p className="text-amber-800">
                  Last active asset in Pool {disposeTarget.pool}: disposal triggers Schedule 2 Pool Dissolution terminal gain/allowance.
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
                    Sale Proceeds (NPR, 0 if Scrap)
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
                    Proceeds Received In
                  </label>
                  <select
                    id="disp-mode"
                    value={disposeMode}
                    onChange={(e) => setDisposeMode(e.target.value as 'CASH' | 'BANK_QR')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="BANK_QR">Bank Account (GL 1020)</option>
                    <option value="CASH">Cash in Hand (GL 1010)</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="disp-reason" className="block font-medium text-slate-700 mb-1">
                  Disposal Reason / Buyer Ref
                </label>
                <input
                  id="disp-reason"
                  type="text"
                  value={disposeReason}
                  onChange={(e) => setDisposeReason(e.target.value)}
                  placeholder="e.g. Sold old laptop to staff / scrapped"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDisposeTarget(null)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  Confirm Disposal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
