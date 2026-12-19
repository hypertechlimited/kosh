import React from 'react';
import { ArrowUpRight, RefreshCw, ShieldCheck, FileText, Users, ShoppingBag, BookOpen } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { FinancialSummary, PartyUdharoBalance } from '../core/doubleEntry';
import { KoshStrings, tx } from '../core/i18n';
import { GuideTopicId, NavSection, ShortLinkSlug } from '../core/navigation';
import { KoshLedgerState, Language } from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { QuickActions, type QuickAction } from './QuickActions';

export type { NavSection };

interface OverviewViewProps {
  state: KoshLedgerState;
  strings: KoshStrings;
  summary: FinancialSummary;
  partyBalances: PartyUdharoBalance[];
  trialBalanceBalanced: boolean;
  auditValid: boolean;
  pendingCbmsCount: number;
  language?: Language;
  onNavigate: (section: NavSection) => void;
  onOpenNewInvoice: () => void;
  onSyncCbms: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onFollowShortLink?: (slug: ShortLinkSlug) => void;
  createActions?: QuickAction[];
  onQuickAction?: (slug: ShortLinkSlug) => void;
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

      {/* CBMS & Integrity Action Row */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span>{strings.status.integrityTitle}</span>
            </div>
            {onOpenGuide && (
              <HowItWorksLink topic="start" language={language} onOpenGuide={onOpenGuide} />
            )}
          </div>
          <p className="text-xs text-slate-600">
            {strings.status.trialBalance}:{' '}
            <span className="font-medium text-slate-900">
              {trialBalanceBalanced ? strings.status.balanced : strings.status.unbalanced}
            </span>
            {' · '}
            {strings.status.auditChain}:{' '}
            <span className="font-medium text-slate-900">
              {auditValid ? `${strings.status.verified} (${state.auditLogs.length})` : tx(language, 'Mismatch', 'त्रुटि')}
            </span>
            {' · '}
            {strings.status.cbmsQueue}:{' '}
            <span className="font-medium text-slate-900">{pendingCbmsCount}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {pendingCbmsCount > 0 && (
            <button
              type="button"
              onClick={onSyncCbms}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {strings.actions.syncCbms} ({pendingCbmsCount})
            </button>
          )}
          {onFollowShortLink && (
            <button
              type="button"
              onClick={() => onFollowShortLink('setup-company')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {strings.actions.businessSetup}
            </button>
          )}
          {onOpenGuide && (
            <button
              type="button"
              onClick={() => onOpenGuide('start')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {strings.actions.openGuide}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('compliance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            {strings.actions.materializedView}
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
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
              <button
                type="button"
                onClick={onOpenNewInvoice}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
              >
                {strings.actions.newInvoice}
              </button>
            </div>
          ) : (
            <>
              {/* Compact Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {recentInvoices.map((inv) => (
                  <div key={inv.id} className="p-4 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-slate-900">{inv.billNo}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatNpr(inv.totalAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="truncate max-w-[180px]">{inv.customerName}</span>
                      <span>
                        {inv.status === 'REVERSED'
                          ? strings.status.reversedCn
                          : inv.cbmsStatus === 'SYNCED'
                            ? strings.status.synced
                            : strings.status.pendingSync}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">{tx(language, 'Bill No', 'बिल नं')}</th>
                      <th className="py-2.5 px-4">{tx(language, 'Date (BS)', 'मिति (वि.सं.)')}</th>
                      <th className="py-2.5 px-4">{tx(language, 'Customer', 'ग्राहक')}</th>
                      <th className="py-2.5 px-4 text-right">{tx(language, 'Total (NPR)', 'जम्मा (रु.)')}</th>
                      <th className="py-2.5 px-4">{tx(language, 'Status', 'अवस्था')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {recentInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                          {inv.billNo}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatBsDisplay(inv.dateBs)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-800 max-w-[200px] truncate">
                          {inv.customerName}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-right font-medium text-slate-900 whitespace-nowrap">
                          {formatNpr(inv.totalAmount, false)}
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          {inv.status === 'REVERSED' ? (
                            <span className="text-red-700 font-medium">{strings.status.reversedCn}</span>
                          ) : inv.cbmsStatus === 'SYNCED' ? (
                            <span className="text-emerald-700 font-medium">{strings.status.synced}</span>
                          ) : (
                            <span className="text-amber-700 font-medium">{strings.status.pendingSync}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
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
                      {tx(language, 'PAN', 'प्यान')} {row.party.panVatNo || tx(language, 'Unregistered', 'दर्ता नभएको')} · {row.lastActivityBs ? formatBsDisplay(row.lastActivityBs) : '—'}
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
