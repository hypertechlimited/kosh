import React, { useMemo } from 'react';
import { ArrowUpRight, RefreshCw, ShieldCheck, FileText, Users, ShoppingBag, BookOpen, Download } from 'lucide-react';
import { adToBs, formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { buildMonthEndCloseChecklist } from '../core/closeChecklist';
import { computeTrialBalance, computeUdharoAging, FinancialSummary, PartyUdharoBalance } from '../core/doubleEntry';
import { KoshStrings, tx } from '../core/i18n';
import { GuideTopicId, NavSection, ShortLinkSlug } from '../core/navigation';
import { KoshLedgerState, Language } from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { FilingDeadlinesPanel } from './overview/FilingDeadlinesPanel';
import { QuickActions, type QuickAction } from './QuickActions';
import { Button, DataTable, StatusLabel } from './ui';

export type { NavSection };

interface OverviewViewProps {
  state: KoshLedgerState;
  strings: KoshStrings;
  summary: FinancialSummary;
  partyBalances: PartyUdharoBalance[];
  trialBalanceBalanced: boolean;
  auditValid: boolean;
  pendingCbmsCount: number;
  dueRecurringCount?: number;
  onPostAllDueRecurring?: () => void;
  language?: Language;
  onNavigate: (section: NavSection) => void;
  onOpenNewInvoice: () => void;
  onSyncCbms: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onFollowShortLink?: (slug: ShortLinkSlug) => void;
  createActions?: QuickAction[];
  onQuickAction?: (slug: ShortLinkSlug) => void;
  backupStatus?: {
    isOverdue: boolean;
    neverExported: boolean;
    daysSinceBackup: number;
  };
  onExportBackup?: () => void;
  onVerifyHealth?: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  state,
  strings,
  summary,
  partyBalances,
  trialBalanceBalanced,
  auditValid,
  pendingCbmsCount,
  language = 'en',
  onNavigate,
  onOpenNewInvoice,
  onSyncCbms,
  onOpenGuide,
  onFollowShortLink,
  createActions,
  onQuickAction,
  backupStatus,
  onExportBackup,
  onVerifyHealth,
}) => {
  const recentInvoices = state.invoices.slice(0, 6);
  const topUdharo = partyBalances
    .filter((b) => b.receivableBalance > 0)
    .sort((a, b) => b.receivableBalance - a.receivableBalance)
    .slice(0, 4);

  const pendingVendorTdsItems = state.purchases.filter(
    (p) => !p.tdsDeposited && p.tdsAmount - (p.tdsReversedAmount ?? 0) > 0.005
  );
  const pendingPayrollTdsItems = (state.payrollRecords ?? []).filter(
    (p) => !p.tdsDeposited && p.monthlySalaryTds > 0.005
  );
  const pendingPayrollSsfItems = (state.payrollRecords ?? []).filter(
    (p) => !p.ssfDeposited && p.monthlyRetirementEmployee + p.monthlyRetirementEmployer > 0.005
  );
  const pendingDepositCount =
    pendingVendorTdsItems.length + pendingPayrollTdsItems.length + pendingPayrollSsfItems.length;

  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const activeBsIso = useMemo(() => {
    try {
      return adToBs(activeDateAd).formatted;
    } catch {
      return '2083-09-02';
    }
  }, [activeDateAd]);

  const cashBankSplit = useMemo(() => {
    const tb = computeTrialBalance(state.accounts, state.journalEntries);
    const cashRow = tb.rows.find((r) => r.accountCode === '1010');
    const bankRow = tb.rows.find((r) => r.accountCode === '1020');
    return {
      cash: cashRow ? cashRow.netDebit - cashRow.netCredit : 0,
      bank: bankRow ? bankRow.netDebit - bankRow.netCredit : 0,
    };
  }, [state.accounts, state.journalEntries]);

  const closeSummary = useMemo(
    () => buildMonthEndCloseChecklist(state, activeDateAd),
    [state, activeDateAd]
  );

  const agingTotals = useMemo(() => {
    const rows = computeUdharoAging(state, activeBsIso);
    return rows.reduce(
      (acc, r) => ({
        d0to30: acc.d0to30 + r.rec0to30,
        d31to60: acc.d31to60 + r.rec31to60,
        d61to90: acc.d61to90 + r.rec61to90,
        d90Plus: acc.d90Plus + r.rec90Plus,
      }),
      { d0to30: 0, d31to60: 0, d61to90: 0, d90Plus: 0 }
    );
  }, [state, activeBsIso]);

  return (
    <div className="space-y-8">
      {/* Quick Create Shortcuts */}
      {createActions && onQuickAction && (
        <section aria-label="Quick create shortcuts">
          <QuickActions actions={createActions} language={language} onSelect={onQuickAction} />
        </section>
      )}

      {/* Primary KPI Strip */}
      <section aria-label="Key financial figures" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">
            {strings.kpi.netSales} ({state.company.fiscalYear})
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.netSales)}
          </p>
          <p className="mt-2 text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
            <span className="whitespace-nowrap">{strings.kpi.gross} {formatNpr(summary.totalRevenue)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{strings.kpi.returns} {formatNpr(summary.salesReturns)}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">{strings.kpi.netVat}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.netVatPayable)}
          </p>
          <p className="mt-2 text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
            <span className="whitespace-nowrap">{strings.kpi.output} {formatNpr(summary.outputVat)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{strings.kpi.input} {formatNpr(summary.inputVat)}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">{strings.kpi.udharoReceivable}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.receivablesUdharo)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {strings.kpi.cashBank} {formatNpr(summary.cashAndBank)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">{strings.kpi.pendingTds}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.tdsPayable + summary.ssfPayable)}
          </p>
          <p className="mt-2 text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
            <span>{pendingDepositCount} {strings.kpi.pendingDeposits}</span>
            {summary.ssfPayable > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{strings.kpi.ssfDue} {formatNpr(summary.ssfPayable)}</span>
              </>
            )}
          </p>
        </div>
      </section>

      {/* Morning Snapshot: Cash vs Bank vs VAT + Close Status + Udharo Aging */}
      <section
        aria-label={tx(language, 'Liquidity, close readiness, and Udharo aging', 'नगद, बैंक, भ्याट, बन्द स्थिति र उधारो अवधि')}
        className="grid grid-cols-1 lg:grid-cols-3 gap-4"
      >
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900">
              {tx(language, 'Cash, Bank & Net VAT', 'नगद, बैंक र खुद भ्याट')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Reports', 'रिपोर्ट')}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div>
              <p className="text-slate-500">{tx(language, 'Cash 1010', 'नगद १०१०')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 truncate">
                {formatNpr(cashBankSplit.cash, false)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">{tx(language, 'Bank 1020', 'बैंक १०२०')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 truncate">
                {formatNpr(cashBankSplit.bank, false)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">{tx(language, 'Net VAT', 'खुद भ्याट')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 truncate">
                {formatNpr(summary.netVatPayable, false)}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900">
              {tx(language, 'Month-End Close Status', 'महिना-अन्त्य बन्द स्थिति')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('advisor')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Open Checklist', 'सूची खोल्नुहोस्')}
            </button>
          </div>
          <p className="text-xs font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-1">
            <span className="text-emerald-700 font-semibold">
              {closeSummary.readyCount} {tx(language, 'ready', 'तयार')}
            </span>
            <span className="text-amber-700 font-semibold">
              {closeSummary.attentionCount} {tx(language, 'review', 'समीक्षा')}
            </span>
            <span className="text-rose-700 font-semibold">
              {closeSummary.blockerCount} {tx(language, 'blockers', 'रोक')}
            </span>
          </p>
          <p className="text-xs text-slate-500 truncate">
            {closeSummary.blockerCount > 0
              ? tx(language, 'Resolve blockers before closing period.', 'अवधि बन्द गर्नुअघि रोक मिलाउनुहोस्।')
              : closeSummary.attentionCount > 0
                ? tx(language, 'Items waiting review in Automation Hub.', 'स्वचालन केन्द्रमा समीक्षा बाँकी छ।')
                : tx(language, 'All close checks are clear.', 'सबै बन्द जाँच स्पष्ट छन्।')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900">
              {tx(language, 'Udharo Receivable Aging', 'उधारो असुली अवधि')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Khata', 'खाता')}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs">
            <div>
              <p className="text-slate-500">0–30d</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 truncate">
                {formatNpr(agingTotals.d0to30, false)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">31–60d</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5 truncate">
                {formatNpr(agingTotals.d31to60, false)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">61–90d</p>
              <p className="font-mono tabular-nums font-semibold text-amber-700 mt-0.5 truncate">
                {formatNpr(agingTotals.d61to90, false)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">90+d</p>
              <p className="font-mono tabular-nums font-semibold text-rose-700 mt-0.5 truncate">
                {formatNpr(agingTotals.d90Plus, false)}
              </p>
            </div>
          </div>
        </div>
      </section>

      <FilingDeadlinesPanel state={state} language={language} onNavigate={onNavigate} />

      {/* CBMS & Integrity Action Row */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>{strings.status.integrityTitle}</span>
            </div>
            {onOpenGuide && (
              <HowItWorksLink topic="start" language={language} onOpenGuide={onOpenGuide} />
            )}
          </div>
          <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span>
              {strings.status.trialBalance}:{' '}
              <span className="font-medium text-slate-900">
                {trialBalanceBalanced ? strings.status.balanced : strings.status.unbalanced}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {strings.status.auditChain}:{' '}
              <span className="font-medium text-slate-900">
                {auditValid ? `${strings.status.verified} (${state.auditLogs.length})` : tx(language, 'Mismatch', 'त्रुटि')}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {strings.status.cbmsQueue}:{' '}
              <span className="font-medium text-slate-900">{pendingCbmsCount}</span>
            </span>
            {backupStatus && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span>{tx(language, 'Offline backup', 'अफलाइन ब्याकअप')}:</span>
                  {backupStatus.neverExported ? (
                    <StatusLabel tone={backupStatus.isOverdue ? 'caution' : 'neutral'}>
                      {tx(language, 'Never', 'छैन')}
                    </StatusLabel>
                  ) : backupStatus.isOverdue ? (
                    <StatusLabel tone="caution">
                      {tx(language, `${backupStatus.daysSinceBackup}d ago`, `${backupStatus.daysSinceBackup} दिनअघि`)}
                    </StatusLabel>
                  ) : (
                    <StatusLabel tone="positive">
                      {backupStatus.daysSinceBackup === 0
                        ? tx(language, 'Today', 'आज')
                        : tx(language, `${backupStatus.daysSinceBackup}d ago`, `${backupStatus.daysSinceBackup} दिनअघि`)}
                    </StatusLabel>
                  )}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          {pendingCbmsCount > 0 && (
            <Button
              size="sm"
              variant="primary"
              onClick={onSyncCbms}
              className="whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {strings.actions.syncCbms} ({pendingCbmsCount})
            </Button>
          )}
          {onVerifyHealth && (
            <Button
              size="sm"
              variant="secondary"
              onClick={onVerifyHealth}
              className="whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {tx(language, 'Check Health', 'स्वास्थ्य जाँच')}
            </Button>
          )}
          {onExportBackup && (
            <Button
              size="sm"
              variant={backupStatus?.isOverdue ? 'primary' : 'secondary'}
              onClick={onExportBackup}
              className="whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Backup JSON', 'ब्याकअप JSON')}
            </Button>
          )}
          {onFollowShortLink && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onFollowShortLink('setup-company')}
              className="whitespace-nowrap"
            >
              {strings.actions.businessSetup}
            </Button>
          )}
          {onOpenGuide && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onOpenGuide('start')}
              className="whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {strings.actions.openGuide}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onNavigate('compliance')}
            className="whitespace-nowrap"
          >
            {strings.actions.materializedView}
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>
      </section>

      {/* Main Split: Recent Invoices + Udharo & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{strings.sections.recentInvoices}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {strings.sections.immutableSalesDesc} · {tx(language, 'FY', 'आ.व.')} {state.company.fiscalYear}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              {strings.actions.viewAllInvoices}
            </button>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600">
                {tx(language, 'No tax invoices issued yet.', 'अहिलेसम्म कर बीजक जारी भएको छैन।')}
              </p>
              <Button size="sm" variant="primary" onClick={onOpenNewInvoice} className="mt-3">
                {strings.actions.newInvoice}
              </Button>
            </div>
          ) : (
            <div className="p-3 sm:p-4">
              <DataTable
                rows={recentInvoices}
                rowKey={(inv) => inv.id}
                columns={[
                  {
                    key: 'billNo',
                    header: tx(language, 'Bill No', 'बिल नं'),
                    primary: true,
                    cell: (inv) => (
                      <span className="font-mono font-medium text-slate-900 whitespace-nowrap">
                        {inv.billNo}
                      </span>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                    cell: (inv) => (
                      <span className="text-slate-600 whitespace-nowrap">
                        {formatBsDisplay(inv.dateBs)}
                      </span>
                    ),
                  },
                  {
                    key: 'customer',
                    header: tx(language, 'Customer', 'ग्राहक'),
                    cell: (inv) => (
                      <span className="text-slate-800 max-w-[200px] truncate block">
                        {inv.customerName}
                      </span>
                    ),
                  },
                  {
                    key: 'total',
                    header: tx(language, 'Total (NPR)', 'जम्मा (रु.)'),
                    align: 'right',
                    numeric: true,
                    cell: (inv) => (
                      <span className="font-medium text-slate-900">
                        {formatNpr(inv.totalAmount, false)}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: tx(language, 'Status', 'अवस्था'),
                    cell: (inv) =>
                      inv.status === 'REVERSED' ? (
                        <StatusLabel tone="critical">{strings.status.reversedCn}</StatusLabel>
                      ) : inv.cbmsStatus === 'SYNCED' ? (
                        <StatusLabel tone="positive">{strings.status.synced}</StatusLabel>
                      ) : (
                        <StatusLabel tone="caution">{strings.status.pendingSync}</StatusLabel>
                      ),
                  },
                ]}
              />
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{strings.sections.udharoDue}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{strings.sections.activeReceivables}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              {strings.actions.openKhata}
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {topUdharo.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                {tx(language, 'All customer Udharo balances are settled.', 'सबै ग्राहकको उधारो हिसाब फर्स्योट भइसकेको छ।')}
              </div>
            ) : (
              topUdharo.map((row) => (
                <div key={row.party.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">{row.party.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {tx(language, 'PAN', 'प्यान')} {row.party.panVatNo || tx(language, 'Unregistered', 'दर्ता नभएको')} · {formatBsDisplay(row.lastActivityBs)}
                    </p>
                  </div>
                  <p className="text-xs font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {formatNpr(row.receivableBalance, false)}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="p-4 border-t border-slate-200 bg-slate-50/70 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 bg-white border border-slate-200 rounded-md hover:border-teal-600 text-xs font-medium text-slate-700 transition-colors"
            >
              <ShoppingBag className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span className="truncate max-w-full">{strings.actions.quickPos}</span>
            </button>
            <button
              type="button"
              onClick={onOpenNewInvoice}
              className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 bg-white border border-slate-200 rounded-md hover:border-teal-600 text-xs font-medium text-slate-700 transition-colors"
            >
              <FileText className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span className="truncate max-w-full">{strings.actions.billVat}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 bg-white border border-slate-200 rounded-md hover:border-teal-600 text-xs font-medium text-slate-700 transition-colors"
            >
              <Users className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span className="truncate max-w-full">{strings.actions.udharo}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
