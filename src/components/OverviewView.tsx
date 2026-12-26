import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck2,
  FileText,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import {
  formatAdDisplay,
  formatBsDisplay,
  formatCount,
  formatFiscalYear,
  formatNpr,
  getTodayAdIso,
  resolveActiveDateAd,
  resolveActiveDateBs,
} from '../core/bikramSambat';
import { buildMonthEndCloseChecklist } from '../core/closeChecklist';
import { computeUdharoAging, FinancialSummary, PartyUdharoBalance } from '../core/doubleEntry';
import { KoshStrings, tx } from '../core/i18n';
import { runPreFilingChecks } from '../core/ird/preFilingChecks';
import { GuideTopicId, NavSection, ShortLinkSlug } from '../core/navigation';
import { type StaffRole } from '../core/security';
import { getFilingDeadlines } from '../core/shareTemplates';
import { KoshLedgerState, Language } from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { PreFilingValidationPanel } from './compliance/PreFilingValidationPanel';
import { CashDrawerReconCard } from './overview/CashDrawerReconCard';
import { DueTodayCard } from './overview/DueTodayCard';
import { FilingDeadlinesPanel } from './overview/FilingDeadlinesPanel';
import { type QuickAction } from './QuickActions';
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
  activeStaff?: { id: string; name: string; role: StaffRole } | null;
  pinLockEnabled?: boolean;
  onNavigate: (section: NavSection, subTab?: string) => void;
  onOpenNewInvoice: () => void;
  onSyncCbms: () => void;
  onOpenAuditReport?: () => void;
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
  onOpenDaybookClose?: () => void;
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
  pinLockEnabled = false,
  onNavigate,
  onOpenNewInvoice,
  onSyncCbms,
  onOpenAuditReport,
  onOpenGuide,
  onFollowShortLink,
  createActions,
  onQuickAction,
  backupStatus,
  onExportBackup,
  onVerifyHealth,
  onOpenDaybookClose,
}) => {
  const recentInvoices = state.invoices.slice(0, 6);
  const topUdharo = partyBalances
    .filter((b) => b.receivableBalance > 0)
    .sort((a, b) => b.receivableBalance - a.receivableBalance)
    .slice(0, 5);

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

  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const activeBsIso = useMemo(() => resolveActiveDateBs(activeDateAd), [activeDateAd]);

  const systemTodayAd = getTodayAdIso();
  const systemTodayBsIso = useMemo(() => resolveActiveDateBs(systemTodayAd), [systemTodayAd]);

  const closeSummary = useMemo(
    () => buildMonthEndCloseChecklist(state, activeDateAd),
    [state, activeDateAd]
  );

  const filingSummary = useMemo(() => {
    const items = getFilingDeadlines(state, activeDateAd);
    const overdue = items.filter((d) => d.status === 'OVERDUE').length;
    const dueSoon = items.filter((d) => d.status === 'DUE_SOON').length;
    return { overdue, dueSoon, total: items.length };
  }, [state, activeDateAd]);

  const preFilingSummary = useMemo(() => runPreFilingChecks(state), [state]);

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

  const [menuOpen, setMenuOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="space-y-5">
      {/* Slim unboxed action strip: BS/AD date + primary billing actions (company/PAN/staff already live in shell) */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400 min-w-0">
          <CalendarDays className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
            {formatBsDisplay(systemTodayBsIso, language)}
          </span>
          <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatAdDisplay(systemTodayAd, language)}</span>
          {activeDateAd !== systemTodayAd && (
            <span className="font-mono text-amber-700 dark:text-amber-400">
              ({tx(language, 'Posting', 'मिति')}: {formatBsDisplay(activeBsIso, language)})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pendingCbmsCount > 0 && (
            <Button size="sm" variant="ghost" onClick={onSyncCbms} className="whitespace-nowrap text-amber-700 dark:text-amber-400 hover:text-amber-800">
              <RefreshCw className="w-3.5 h-3.5 kosh-status-pulse" aria-hidden="true" />
              {strings.actions.syncCbms} ({formatCount(pendingCbmsCount, language)})
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => onNavigate('pos')} className="whitespace-nowrap">
            <ShoppingBag className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" aria-hidden="true" />
            {strings.actions.quickPos}
          </Button>
          <Button size="sm" variant="primary" onClick={onOpenNewInvoice} className="whitespace-nowrap">
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            {strings.actions.newInvoice}
          </Button>

          <div ref={menuRef} className="relative">
            <Button
              size="sm"
              variant="secondary"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={tx(language, 'More workspace actions', 'थप कार्यहरू')}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="whitespace-nowrap px-2.5"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </Button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-60 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm py-1 z-30 text-xs"
              >
                {createActions && onQuickAction && createActions.length > 0 && (
                  <>
                    <p className="px-3 pt-1.5 pb-1 text-xs font-medium text-slate-400 dark:text-slate-500">
                      {tx(language, 'Quick create', 'द्रुत सर्टकट')}
                    </p>
                    {createActions.map((action) => {
                      const Icon = action.icon;
                      return (
                        <button
                          key={action.slug}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            onQuickAction(action.slug);
                          }}
                          className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                          <span>{tx(language, action.en, action.ne)}</span>
                        </button>
                      );
                    })}
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  </>
                )}
                {onVerifyHealth && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onVerifyHealth();
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{tx(language, 'Check Ledger Health', 'स्वास्थ्य जाँच')}</span>
                  </button>
                )}
                {onExportBackup && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onExportBackup();
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{tx(language, 'Export Backup JSON', 'ब्याकअप JSON')}</span>
                  </button>
                )}
                {onOpenAuditReport && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAuditReport();
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <FileCheck2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{tx(language, 'CA Audit Report', 'CA अडिट रिपोर्ट')}</span>
                  </button>
                )}
                {onFollowShortLink && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onFollowShortLink('setup-company');
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>
                      {pinLockEnabled
                        ? strings.actions.businessSetup
                        : tx(language, 'Setup, Roles & PIN', 'सेटअप, भूमिका र PIN')}
                    </span>
                  </button>
                )}
                {onOpenGuide && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenGuide('start');
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{strings.actions.openGuide}</span>
                  </button>
                )}
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate('compliance');
                  }}
                  className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>{strings.actions.materializedView}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Single Unified 4-Metric Financial Strip (1 calm broadsheet surface with crisp hairline rules) */}
      <section
        aria-label={tx(language, 'Key financial figures', 'प्रमुख वित्तीय तथ्यांक')}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden"
      >
        <button
          type="button"
          onClick={() => onNavigate('invoices')}
          className="group text-left p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors duration-150"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {strings.kpi.netSales} ({formatFiscalYear(state.company.fiscalYear, language)})
          </p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight leading-none">
            {formatNpr(summary.netSales, true, language)}
          </p>
          <p className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {strings.kpi.gross} {formatNpr(summary.totalRevenue, false, language)} · {strings.kpi.returns} {formatNpr(summary.salesReturns, false, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="group text-left p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors duration-150 sm:border-l border-slate-200 dark:border-slate-800 lg:border-l-0"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.kpi.netVat}</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight leading-none">
            {formatNpr(summary.netVatPayable, true, language)}
          </p>
          <p className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {strings.kpi.output} {formatNpr(summary.outputVat, false, language)} · {strings.kpi.input} {formatNpr(summary.inputVat, false, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('udharo')}
          className="group text-left p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors duration-150 sm:border-t lg:border-t-0 border-slate-200 dark:border-slate-800"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.kpi.udharoReceivable}</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight leading-none">
            {formatNpr(summary.receivablesUdharo, true, language)}
          </p>
          <p className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {strings.kpi.cashBank} {formatNpr(summary.cashAndBank, false, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="group text-left p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors duration-150 sm:border-t sm:border-l lg:border-t-0 lg:border-l-0 border-slate-200 dark:border-slate-800"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.kpi.pendingTds}</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight leading-none">
            {formatNpr(summary.tdsPayable + summary.ssfPayable, true, language)}
          </p>
          <p className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {formatCount(pendingDepositCount, language)} {strings.kpi.pendingDeposits}
          </p>
        </button>
      </section>

      {state.invoices.length === 0 && state.parties.length <= 1 && (
        <section
          aria-label={tx(language, 'Launch checklist', 'सुरुवात जाँचसूची')}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'Quick start · First 3 steps', 'छिटो सुरुवात · पहिला ३ चरण')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="p-3 rounded-md border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 text-left transition-colors"
            >
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                1. {tx(language, 'Add product or service', 'सामान वा सेवा थप्नुहोस्')}
              </span>
              <span className="block text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {formatCount(state.inventory.length, language)} {tx(language, 'items', 'सामान')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="p-3 rounded-md border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 text-left transition-colors"
            >
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                2. {tx(language, 'Add customer or supplier', 'ग्राहक वा सप्लायर थप्नुहोस्')}
              </span>
              <span className="block text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {formatCount(Math.max(0, state.parties.length - 1), language)} {tx(language, 'added', 'थपिएका')}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenNewInvoice}
              className="p-3 rounded-md border border-slate-900/20 dark:border-slate-100/20 bg-slate-100/70 dark:bg-slate-800/60 hover:border-slate-900/40 dark:hover:border-slate-100/40 text-left transition-colors"
            >
              <span className="font-semibold text-slate-950 dark:text-slate-50">
                3. {tx(language, 'Issue first tax invoice', 'पहिलो कर बीजक जारी गर्नुहोस्')}
              </span>
              <span className="block text-slate-600 dark:text-slate-300 mt-0.5">
                {tx(language, 'Ready for IRD Annex 13', 'IRD अनुसूची १३ को लागि तयार')}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Main Split: Flush Recent Invoices + Udharo Due */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {strings.sections.recentInvoices}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white whitespace-nowrap"
            >
              {strings.actions.viewAllInvoices}
            </button>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {tx(language, 'No tax invoices issued yet.', 'अहिलेसम्म कर बीजक जारी भएको छैन।')}
              </p>
              <Button size="sm" variant="primary" onClick={onOpenNewInvoice} className="mt-3">
                {strings.actions.newInvoice}
              </Button>
            </div>
          ) : (
            <div className="p-3 md:p-0">
              <DataTable
                rows={recentInvoices}
                rowKey={(inv) => inv.id}
                onRowClick={() => onNavigate('invoices')}
                columns={[
                  {
                    key: 'billNo',
                    header: tx(language, 'Bill No', 'बिल नं'),
                    primary: true,
                    cell: (inv) => (
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {inv.billNo}
                      </span>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                    cell: (inv) => (
                      <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatBsDisplay(inv.dateBs, language)}
                      </span>
                    ),
                  },
                  {
                    key: 'customer',
                    header: tx(language, 'Customer', 'ग्राहक'),
                    cell: (inv) => (
                      <span className="text-slate-800 dark:text-slate-200 max-w-[200px] truncate block">
                        {inv.customerName}
                      </span>
                    ),
                  },
                  {
                    key: 'total',
                    header: tx(language, 'Total (NPR)', 'जम्मा (रु)'),
                    align: 'right',
                    numeric: true,
                    cell: (inv) => (
                      <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatNpr(inv.totalAmount, language === 'ne', language)}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: tx(language, 'Status', 'अवस्था'),
                    cell: (inv) =>
                      inv.status === 'REVERSED' ? (
                        <StatusLabel tone="critical" showIcon={false} transitionKey="REVERSED">
                          {strings.status.reversedCn}
                        </StatusLabel>
                      ) : inv.cbmsStatus === 'SYNCED' ? (
                        <StatusLabel tone="positive" showIcon={false} transitionKey="SYNCED">
                          {strings.status.synced}
                        </StatusLabel>
                      ) : (
                        <StatusLabel tone="caution" showIcon={false} transitionKey="PENDING_SYNC">
                          {strings.status.pendingSync}
                        </StatusLabel>
                      ),
                  },
                ]}
              />
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {strings.sections.udharoDue}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white whitespace-nowrap"
            >
              {strings.actions.openKhata}
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {topUdharo.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                {tx(language, 'All customer Udharo balances are settled.', 'सबै ग्राहकको उधारो हिसाब फर्स्योट भइसकेको छ।')}
              </div>
            ) : (
              topUdharo.map((row) => (
                <button
                  key={row.party.id}
                  type="button"
                  onClick={() => onNavigate('udharo')}
                  className="w-full text-left px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {row.party.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {formatBsDisplay(row.lastActivityBs, language)}
                    </p>
                  </div>
                  <p className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatNpr(row.receivableBalance, language === 'ne', language)}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Actionable Due Today queue & NPR 20 crore CBMS threshold watch */}
      <DueTodayCard
        state={state}
        activeDateAd={activeDateAd}
        language={language}
        onNavigate={onNavigate}
      />

      {/* Daily Cash Drawer Reconciliation */}
      <CashDrawerReconCard
        state={state}
        activeDateAd={activeDateAd}
        language={language}
        onOpenDaybookClose={onOpenDaybookClose}
        onOpenBankRecon={
          onFollowShortLink ? () => onFollowShortLink('bank-recon') : () => onNavigate('udharo')
        }
      />

      {/* Unified Collapsible Health, Close & Compliance Drawer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
              {tx(language, 'Compliance & Close', 'अनुपालन र बन्द जाँच')}
            </span>

            {filingSummary.overdue > 0 ? (
              <StatusLabel tone="critical" pulse transitionKey="OVERDUE">
                {formatCount(filingSummary.overdue, language)} {tx(language, 'overdue', 'ढिला')}
              </StatusLabel>
            ) : preFilingSummary.blockerCount > 0 ? (
              <StatusLabel tone="critical" transitionKey="BLOCKER">
                {formatCount(preFilingSummary.blockerCount, language)} {tx(language, 'blocker(s)', 'रोक')}
              </StatusLabel>
            ) : preFilingSummary.warningCount > 0 ? (
              <StatusLabel tone="caution" transitionKey="WARN">
                {formatCount(preFilingSummary.warningCount, language)} {tx(language, 'check(s)', 'चेतावनी')}
              </StatusLabel>
            ) : (
              <StatusLabel tone="positive" transitionKey="CLEAR">
                {tx(language, 'All clear', 'सबै ठीक छ')}
              </StatusLabel>
            )}

            <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
              {trialBalanceBalanced ? strings.status.balanced : strings.status.unbalanced} ·{' '}
              {auditValid
                ? `${strings.status.verified} (${formatCount(state.auditLogs.length, language)})`
                : tx(language, 'Audit mismatch', 'अडिट त्रुटि')}
            </span>

            {backupStatus && (backupStatus.isOverdue || backupStatus.neverExported) && (
              <span className="hidden md:inline text-amber-700 dark:text-amber-400 font-medium">
                {tx(language, 'Backup due', 'ब्याकअप बाँकी')}
              </span>
            )}
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
            {detailsOpen ? tx(language, 'Hide', 'लुकाउनुहोस्') : tx(language, 'Inspect', 'हेर्नुहोस्')}
            {detailsOpen ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
          </span>
        </button>

        {detailsOpen && (
          <div className="px-5 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    {tx(language, 'Month-End Close', 'महिना-अन्त्य बन्द')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('advisor')}
                    className="font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:underline"
                  >
                    {tx(language, 'Open Checklist', 'सूची खोल्नुहोस्')}
                  </button>
                </div>
                <p className="font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    {formatCount(closeSummary.readyCount, language)} {tx(language, 'ready', 'तयार')}
                  </span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    {formatCount(closeSummary.attentionCount, language)} {tx(language, 'review', 'समीक्षा')}
                  </span>
                  <span className="text-rose-700 dark:text-rose-400 font-semibold">
                    {formatCount(closeSummary.blockerCount, language)} {tx(language, 'blockers', 'रोक')}
                  </span>
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    {tx(language, 'Udharo Receivable Aging', 'उधारो असुली अवधि')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('udharo')}
                    className="font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:underline"
                  >
                    {tx(language, 'Open Khata', 'खाता')}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">{tx(language, '0–30d', '०–३०')}</p>
                    <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 truncate">
                      {formatNpr(agingTotals.d0to30, false, language)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">{tx(language, '31–60d', '३१–६०')}</p>
                    <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 truncate">
                      {formatNpr(agingTotals.d31to60, false, language)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">{tx(language, '61–90d', '६१–९०')}</p>
                    <p className="font-mono tabular-nums font-medium text-amber-700 dark:text-amber-400 truncate">
                      {formatNpr(agingTotals.d61to90, false, language)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">{tx(language, '90+d', '९०+')}</p>
                    <p className="font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400 truncate">
                      {formatNpr(agingTotals.d90Plus, false, language)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <FilingDeadlinesPanel state={state} language={language} onNavigate={onNavigate} />
            </div>

            <PreFilingValidationPanel
              state={state}
              language={language}
              compact
              onNavigate={onNavigate}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-400">
                <span>
                  {strings.status.cbmsQueue}:{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatCount(pendingCbmsCount, language)}
                  </span>
                </span>
                {onOpenGuide && (
                  <HowItWorksLink topic="start" language={language} onOpenGuide={onOpenGuide} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onVerifyHealth && (
                  <Button size="xs" variant="secondary" onClick={onVerifyHealth}>
                    {tx(language, 'Check Health', 'स्वास्थ्य जाँच')}
                  </Button>
                )}
                {onExportBackup && (
                  <Button size="xs" variant="secondary" onClick={onExportBackup}>
                    {tx(language, 'Backup JSON', 'ब्याकअप JSON')}
                  </Button>
                )}
                <Button size="xs" variant="secondary" onClick={() => onNavigate('compliance')}>
                  {strings.actions.materializedView}
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
