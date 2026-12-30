import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck2,
  FileText,
  MoreHorizontal,
  Play,
  Printer,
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
import { KoshLedgerState, Language, RecurringTemplate } from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { PreFilingValidationPanel } from './compliance/PreFilingValidationPanel';
import { CashDrawerReconCard } from './overview/CashDrawerReconCard';
import { DashboardQuickLookup } from './overview/DashboardQuickLookup';
import { DueTodayCard } from './overview/DueTodayCard';
import { FilingDeadlinesPanel } from './overview/FilingDeadlinesPanel';
import { LowStockWidget } from './overview/LowStockWidget';
import { type QuickAction } from './QuickActions';
import { Button, DataTable, StatusLabel } from './ui';

const RecurringSchedulerModal = lazy(() =>
  import('./overview/RecurringSchedulerModal').then((m) => ({
    default: m.RecurringSchedulerModal,
  }))
);

export type { NavSection };

const MENU_ITEM_CLASS =
  'w-full min-h-10 px-3 py-2 text-left flex items-center gap-2 text-ink-secondary hover:bg-surface-muted active:bg-slate-100 dark:active:bg-slate-700/70 transition-colors';
const MENU_ICON_CLASS = 'w-3.5 h-3.5 text-ink-muted shrink-0';
const KPI_CELL_CLASS =
  'group relative text-left p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 active:bg-slate-100/70 dark:active:bg-slate-800/70 active:scale-[0.99] transition-[background-color,transform] duration-(--duration-fast) ease-(--ease-kosh)';
const KPI_LABEL_CLASS = 'text-xs font-medium text-ink-muted pr-5';
const KPI_VALUE_CLASS =
  'mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight leading-none';
const KPI_META_CLASS =
  'mt-2 text-xs font-mono tabular-nums text-ink-muted truncate';
const KPI_ARROW_CLASS =
  'w-3.5 h-3.5 text-ink-muted absolute top-4 right-4 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-[opacity,transform] duration-150';
const QUICKSTART_CARD_CLASS =
  'p-3 rounded-md border border-border-hairline hover:border-slate-400 dark:hover:border-slate-600 active:scale-[0.99] text-left transition-[border-color,transform] duration-(--duration-fast)';
const SECTION_LINK_CLASS =
  'text-xs font-medium text-ink-secondary hover:text-ink-primary whitespace-nowrap transition-colors';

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
  onCreateRecurring?: (
    input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>,
    options?: { postNow?: boolean }
  ) => void;
  onToggleRecurring?: (id: string) => void;
  onDeleteRecurring?: (id: string) => void;
  onPostRecurring?: (ids: string[]) => void;
  onReorderLowStock?: (itemId: string, qty: number, supplierId?: string) => void;
  language?: Language;
  activeStaff?: { id: string; name: string; role: StaffRole } | null;
  pinLockEnabled?: boolean;
  onNavigate: (section: NavSection, subTab?: string, focusId?: string) => void;
  onOpenNewInvoice: () => void;
  onOpenDailySummary?: () => void;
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
  dueRecurringCount = 0,
  onPostAllDueRecurring,
  onCreateRecurring,
  onToggleRecurring,
  onDeleteRecurring,
  onPostRecurring,
  onReorderLowStock,
  language = 'en',
  pinLockEnabled = false,
  onNavigate,
  onOpenNewInvoice,
  onOpenDailySummary,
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
  const [schedulerOpen, setSchedulerOpen] = useState(false);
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
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-secondary min-w-0">
          <CalendarDays className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
          <span className="font-mono tabular-nums font-medium text-ink-primary">
            {formatBsDisplay(systemTodayBsIso, language)}
          </span>
          <span className="text-ink-muted" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatAdDisplay(systemTodayAd, language)}</span>
          {activeDateAd !== systemTodayAd && (
            <span className="font-mono text-status-caution">
              ({tx(language, 'Posting', 'मिति')}: {formatBsDisplay(activeBsIso, language)})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pendingCbmsCount > 0 && (
            <Button size="sm" variant="ghost" onClick={onSyncCbms} className="whitespace-nowrap text-status-caution hover:text-amber-800">
              <RefreshCw className="w-3.5 h-3.5 kosh-status-pulse" aria-hidden="true" />
              {strings.actions.syncCbms} ({formatCount(pendingCbmsCount, language)})
            </Button>
          )}
          {onOpenDailySummary && (
            <Button
              size="sm"
              variant="secondary"
              onClick={onOpenDailySummary}
              title={tx(language, 'Print today’s sales summary (D)', 'आजको बिक्री सारांश प्रिन्ट गर्नुहोस् (D)')}
              className="whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
              {tx(language, 'Daily Summary', 'दैनिक सारांश')}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => onNavigate('pos')} className="whitespace-nowrap">
            <ShoppingBag className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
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
                className="kosh-badge-settle absolute right-0 mt-1.5 w-60 rounded-lg border border-border-hairline bg-surface-panel shadow-sm py-1 z-30 text-xs"
              >
                {createActions && onQuickAction && createActions.length > 0 && (
                  <>
                    <p className="px-3 pt-1.5 pb-1 text-xs font-medium text-ink-muted">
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
                          className={MENU_ITEM_CLASS}
                        >
                          <Icon className={MENU_ICON_CLASS} aria-hidden="true" />
                          <span>{tx(language, action.en, action.ne)}</span>
                        </button>
                      );
                    })}
                    <div className="my-1 border-t border-border-hairline" />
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
                    className={MENU_ITEM_CLASS}
                  >
                    <ShieldCheck className={MENU_ICON_CLASS} aria-hidden="true" />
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
                    className={MENU_ITEM_CLASS}
                  >
                    <Download className={MENU_ICON_CLASS} aria-hidden="true" />
                    <span>{tx(language, 'Export Backup JSON', 'ब्याकअप JSON')}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setSchedulerOpen(true);
                  }}
                  className={MENU_ITEM_CLASS}
                >
                  <CalendarClock className={MENU_ICON_CLASS} aria-hidden="true" />
                  <span>{tx(language, 'Recurring Scheduler', 'आवर्ती बिलिङ तालिका')}</span>
                </button>
                {onOpenAuditReport && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAuditReport();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <FileCheck2 className={MENU_ICON_CLASS} aria-hidden="true" />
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
                    className={MENU_ITEM_CLASS}
                  >
                    <Building2 className={MENU_ICON_CLASS} aria-hidden="true" />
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
                    className={MENU_ITEM_CLASS}
                  >
                    <BookOpen className={MENU_ICON_CLASS} aria-hidden="true" />
                    <span>{strings.actions.openGuide}</span>
                  </button>
                )}
                <div className="my-1 border-t border-border-hairline" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate('compliance');
                  }}
                  className={`${MENU_ITEM_CLASS} justify-between`}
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
        className="bg-surface-panel border border-border-hairline rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-border-hairline overflow-hidden"
      >
        <button
          type="button"
          onClick={() => onNavigate('invoices')}
          className={KPI_CELL_CLASS}
        >
          <ArrowUpRight className={KPI_ARROW_CLASS} aria-hidden="true" />
          <p className={KPI_LABEL_CLASS}>
            {strings.kpi.netSales} ({formatFiscalYear(state.company.fiscalYear, language)})
          </p>
          <p className={KPI_VALUE_CLASS}>
            {formatNpr(summary.netSales, true, language)}
          </p>
          <p className={KPI_META_CLASS}>
            {strings.kpi.gross} {formatNpr(summary.totalRevenue, false, language)} · {strings.kpi.returns} {formatNpr(summary.salesReturns, false, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className={`${KPI_CELL_CLASS} sm:border-l border-border-hairline lg:border-l-0`}
        >
          <ArrowUpRight className={KPI_ARROW_CLASS} aria-hidden="true" />
          <p className={KPI_LABEL_CLASS}>{strings.kpi.netVat}</p>
          <p className={KPI_VALUE_CLASS}>
            {formatNpr(summary.netVatPayable, true, language)}
          </p>
          <p className={KPI_META_CLASS}>
            {strings.kpi.output} {formatNpr(summary.outputVat, false, language)} · {strings.kpi.input} {formatNpr(summary.inputVat, false, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('udharo')}
          className={`${KPI_CELL_CLASS} sm:border-t lg:border-t-0 border-border-hairline`}
        >
          <ArrowUpRight className={KPI_ARROW_CLASS} aria-hidden="true" />
          <p className={KPI_LABEL_CLASS}>{strings.kpi.udharoReceivable}</p>
          <p className={KPI_VALUE_CLASS}>
            {formatNpr(summary.receivablesUdharo, true, language)}
          </p>
          <p className={KPI_META_CLASS}>
            {strings.kpi.cashBank} {formatNpr(summary.cashAndBank, false, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className={`${KPI_CELL_CLASS} sm:border-t sm:border-l lg:border-t-0 lg:border-l-0 border-border-hairline`}
        >
          <ArrowUpRight className={KPI_ARROW_CLASS} aria-hidden="true" />
          <p className={KPI_LABEL_CLASS}>{strings.kpi.pendingTds}</p>
          <p className={KPI_VALUE_CLASS}>
            {formatNpr(summary.tdsPayable + summary.ssfPayable, true, language)}
          </p>
          <p className={KPI_META_CLASS}>
            {formatCount(pendingDepositCount, language)} {strings.kpi.pendingDeposits}
          </p>
        </button>
      </section>

      {/* Instant Inline Quick Search Filter for GL Accounts & Inventory Items */}
      <DashboardQuickLookup
        accounts={state.accounts}
        inventory={state.inventory}
        language={language}
        onJumpToAccount={(section, subTab, focusId) => onNavigate(section, subTab, focusId)}
        onJumpToInventory={(section, subTab, focusId) => onNavigate(section, subTab, focusId)}
      />

      {state.invoices.length === 0 && state.parties.length <= 1 && (
        <section
          aria-label={tx(language, 'Launch checklist', 'सुरुवात जाँचसूची')}
          className="bg-surface-panel border border-border-hairline rounded-lg p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-ink-primary">
            {tx(language, 'Quick start · First 3 steps', 'छिटो सुरुवात · पहिला ३ चरण')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className={QUICKSTART_CARD_CLASS}
            >
              <span className="font-semibold text-ink-primary">
                1. {tx(language, 'Add product or service', 'सामान वा सेवा थप्नुहोस्')}
              </span>
              <span className="block text-ink-muted mt-0.5 tabular-nums">
                {formatCount(state.inventory.length, language)} {tx(language, 'items', 'सामान')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className={QUICKSTART_CARD_CLASS}
            >
              <span className="font-semibold text-ink-primary">
                2. {tx(language, 'Add customer or supplier', 'ग्राहक वा सप्लायर थप्नुहोस्')}
              </span>
              <span className="block text-ink-muted mt-0.5 tabular-nums">
                {formatCount(Math.max(0, state.parties.length - 1), language)} {tx(language, 'added', 'थपिएका')}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenNewInvoice}
              className="p-3 rounded-md border border-slate-900/20 dark:border-slate-100/20 bg-slate-100/70 dark:bg-slate-800/60 hover:border-slate-900/40 dark:hover:border-slate-100/40 active:scale-[0.99] text-left transition-[border-color,transform] duration-(--duration-fast)"
            >
              <span className="font-semibold text-ink-primary">
                3. {tx(language, 'Issue first tax invoice', 'पहिलो कर बीजक जारी गर्नुहोस्')}
              </span>
              <span className="block text-ink-secondary mt-0.5">
                {tx(language, 'Ready for IRD Annex 13', 'IRD अनुसूची १३ को लागि तयार')}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Main Split: Flush Recent Invoices + Udharo Due */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <section className="lg:col-span-2 bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-ink-primary">
              {strings.sections.recentInvoices}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className={SECTION_LINK_CLASS}
            >
              {strings.actions.viewAllInvoices}
            </button>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-ink-secondary">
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
                      <span className="font-mono font-medium text-ink-primary whitespace-nowrap">
                        {inv.billNo}
                      </span>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                    cell: (inv) => (
                      <span className="text-ink-muted whitespace-nowrap">
                        {formatBsDisplay(inv.dateBs, language)}
                      </span>
                    ),
                  },
                  {
                    key: 'customer',
                    header: tx(language, 'Customer', 'ग्राहक'),
                    cell: (inv) => (
                      <span className="text-ink-primary max-w-[200px] truncate block">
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
                      <span className="font-medium text-ink-primary whitespace-nowrap">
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

        <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-ink-primary">
              {strings.sections.udharoDue}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className={SECTION_LINK_CLASS}
            >
              {strings.actions.openKhata}
            </button>
          </div>

          <div className="divide-y divide-border-hairline">
            {topUdharo.length === 0 ? (
              <div className="p-6 text-xs text-ink-muted">
                {tx(language, 'All customer Udharo balances are settled.', 'सबै ग्राहकको उधारो हिसाब फर्स्योट भइसकेको छ।')}
              </div>
            ) : (
              topUdharo.map((row) => (
                <button
                  key={row.party.id}
                  type="button"
                  onClick={() => onNavigate('udharo')}
                  className="w-full text-left px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 active:bg-slate-100/70 dark:active:bg-slate-800/70 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-primary truncate">
                      {row.party.name}
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5 truncate">
                      {formatBsDisplay(row.lastActivityBs, language)}
                    </p>
                  </div>
                  <p className="text-xs font-mono tabular-nums font-semibold text-ink-primary whitespace-nowrap">
                    {formatNpr(row.receivableBalance, language === 'ne', language)}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Due Recurring Invoice & Auto-Journal Scheduler Banner */}
      {(dueRecurringCount > 0 || (state.recurringTemplates ?? []).length > 0) && (
        <section className="px-4 py-3 rounded-lg border border-border-hairline bg-surface-panel flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <CalendarClock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-ink-primary">
              {dueRecurringCount > 0
                ? tx(
                    language,
                    `${dueRecurringCount} recurring bill(s) / auto-journal(s) due for posting`,
                    `${dueRecurringCount} आवर्ती बिल / अटो-जर्नल पोस्ट हुन बाँकी`
                  )
                : tx(
                    language,
                    `${(state.recurringTemplates ?? []).length} recurring billing schedule(s) active`,
                    `${(state.recurringTemplates ?? []).length} आवर्ती बिलिङ तालिका सक्रिय`
                  )}
            </span>
            {dueRecurringCount > 0 && (
              <StatusLabel tone="caution" pulse>
                {tx(language, 'Due', 'बाँकी')}
              </StatusLabel>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {dueRecurringCount > 0 && onPostAllDueRecurring && (
              <Button type="button" size="xs" variant="primary" onClick={onPostAllDueRecurring}>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Post All Due', 'सबै पोस्ट गर्नुहोस्')}
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={() => setSchedulerOpen(true)}
            >
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Scheduler', 'तालिका')}
            </Button>
          </div>
        </section>
      )}

      {/* Prominent Low-Stock Warehouse Warning Widget */}
      <LowStockWidget
        state={state}
        language={language}
        onReorderPo={onReorderLowStock}
        onOpenInventoryAlerts={() => onNavigate('pos', 'alerts')}
      />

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
      <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 active:bg-slate-100/70 dark:active:bg-slate-800/70 transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
              <ShieldCheck className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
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

            <span className="hidden sm:inline text-ink-muted">
              {trialBalanceBalanced ? strings.status.balanced : strings.status.unbalanced} ·{' '}
              {auditValid
                ? `${strings.status.verified} (${formatCount(state.auditLogs.length, language)})`
                : tx(language, 'Audit mismatch', 'अडिट त्रुटि')}
            </span>

            {backupStatus && (backupStatus.isOverdue || backupStatus.neverExported) && (
              <span className="hidden md:inline text-status-caution font-medium">
                {tx(language, 'Backup due', 'ब्याकअप बाँकी')}
              </span>
            )}
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary whitespace-nowrap shrink-0">
            {detailsOpen ? tx(language, 'Hide', 'लुकाउनुहोस्') : tx(language, 'Inspect', 'हेर्नुहोस्')}
            {detailsOpen ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
          </span>
        </button>

        {detailsOpen && (
          <div className="px-5 pb-5 pt-4 border-t border-border-hairline space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ink-primary">
                    {tx(language, 'Month-End Close', 'महिना-अन्त्य बन्द')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('advisor')}
                    className="font-medium text-ink-secondary hover:text-ink-primary hover:underline"
                  >
                    {tx(language, 'Open Checklist', 'सूची खोल्नुहोस्')}
                  </button>
                </div>
                <p className="font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                  <span className="text-status-positive font-semibold">
                    {formatCount(closeSummary.readyCount, language)} {tx(language, 'ready', 'तयार')}
                  </span>
                  <span className="text-status-caution font-semibold">
                    {formatCount(closeSummary.attentionCount, language)} {tx(language, 'review', 'समीक्षा')}
                  </span>
                  <span className="text-status-critical font-semibold">
                    {formatCount(closeSummary.blockerCount, language)} {tx(language, 'blockers', 'रोक')}
                  </span>
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ink-primary">
                    {tx(language, 'Udharo Receivable Aging', 'उधारो असुली अवधि')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('udharo')}
                    className="font-medium text-ink-secondary hover:text-ink-primary hover:underline"
                  >
                    {tx(language, 'Open Khata', 'खाता')}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <p className="text-ink-muted">{tx(language, '0–30d', '०–३०')}</p>
                    <p className="font-mono tabular-nums font-medium text-ink-primary truncate">
                      {formatNpr(agingTotals.d0to30, false, language)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">{tx(language, '31–60d', '३१–६०')}</p>
                    <p className="font-mono tabular-nums font-medium text-ink-primary truncate">
                      {formatNpr(agingTotals.d31to60, false, language)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">{tx(language, '61–90d', '६१–९०')}</p>
                    <p className="font-mono tabular-nums font-medium text-status-caution truncate">
                      {formatNpr(agingTotals.d61to90, false, language)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">{tx(language, '90+d', '९०+')}</p>
                    <p className="font-mono tabular-nums font-medium text-status-critical truncate">
                      {formatNpr(agingTotals.d90Plus, false, language)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-border-hairline">
              <FilingDeadlinesPanel state={state} language={language} onNavigate={onNavigate} />
            </div>

            <PreFilingValidationPanel
              state={state}
              language={language}
              compact
              onNavigate={onNavigate}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border-hairline text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-secondary">
                <span>
                  {strings.status.cbmsQueue}:{' '}
                  <span className="font-semibold text-ink-primary">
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

      {schedulerOpen && (
        <Suspense fallback={null}>
          <RecurringSchedulerModal
            open={schedulerOpen}
            onClose={() => setSchedulerOpen(false)}
            state={state}
            language={language}
            onCreateRecurring={onCreateRecurring}
            onToggleRecurring={onToggleRecurring}
            onDeleteRecurring={onDeleteRecurring}
            onPostRecurring={onPostRecurring}
            onPostAllDue={onPostAllDueRecurring}
          />
        </Suspense>
      )}
    </div>
  );
};
