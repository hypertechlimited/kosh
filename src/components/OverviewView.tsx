import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
  FileText,
  Users,
  ShoppingBag,
  BookOpen,
  Download,
  UserCheck,
  FileCheck2,
  AlertTriangle,
} from 'lucide-react';
import {
  adToBs,
  formatAdDisplay,
  formatBsDisplay,
  formatCount,
  formatFiscalYear,
  formatNpr,
} from '../core/bikramSambat';
import { buildMonthEndCloseChecklist } from '../core/closeChecklist';
import { computeTrialBalance, computeUdharoAging, FinancialSummary, PartyUdharoBalance } from '../core/doubleEntry';
import { KoshStrings, tx } from '../core/i18n';
import { GuideTopicId, NavSection, ShortLinkSlug } from '../core/navigation';
import { getStaffRoleLabel, type StaffRole } from '../core/security';
import { getFilingDeadlines } from '../core/shareTemplates';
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
  activeStaff?: { id: string; name: string; role: StaffRole } | null;
  pinLockEnabled?: boolean;
  onNavigate: (section: NavSection) => void;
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
  activeStaff,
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

  const systemTodayAd = new Date().toISOString().slice(0, 10);
  const systemTodayBsIso = useMemo(() => {
    try {
      return adToBs(systemTodayAd).formatted;
    } catch {
      return activeBsIso;
    }
  }, [systemTodayAd, activeBsIso]);

  const displayStaffName =
    activeStaff?.name || state.company.operatorName || tx(language, 'Owner', 'मालिक');
  const displayStaffRole = getStaffRoleLabel(activeStaff?.role ?? 'OWNER', language);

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

  const filingSummary = useMemo(() => {
    const items = getFilingDeadlines(state, activeDateAd);
    const overdue = items.filter((d) => d.status === 'OVERDUE').length;
    const dueSoon = items.filter((d) => d.status === 'DUE_SOON').length;
    return { overdue, dueSoon, total: items.length };
  }, [state, activeDateAd]);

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
    <div className="space-y-5">
      {/* Focused Workspace Bar: Company, BS/AD Date, Role + Primary Billing Actions & More Menu */}
      <section
        aria-label={tx(language, 'Company context and daily billing actions', 'व्यवसाय विवरण र दैनिक बिलिङ')}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {state.company.legalName}
                {state.company.branchName ? ` · ${state.company.branchName}` : ''}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                {tx(language, 'PAN', 'प्यान')}: {formatCount(state.company.panVatNo, language)} ·{' '}
                {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(state.company.fiscalYear, language)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 min-w-0">
            <CalendarDays className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
              {formatBsDisplay(systemTodayBsIso, language)}
            </span>
            <span className="hidden sm:inline text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
            <span className="hidden sm:inline font-mono tabular-nums">
              {formatAdDisplay(systemTodayAd, language)}
            </span>
            {activeDateAd !== systemTodayAd && (
              <span className="font-mono text-amber-700 dark:text-amber-400">
                ({tx(language, 'Post:', 'मिति:')} {formatBsDisplay(activeBsIso, language)})
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <UserCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <span className="font-medium text-slate-800 dark:text-slate-200">{displayStaffName}</span>
            <span aria-hidden="true">·</span>
            <span className="text-teal-800 dark:text-teal-400 font-medium">{displayStaffRole}</span>
          </div>
        </div>

        {/* Daily Counter Speed Actions + Tucked Secondary Actions Menu */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="primary" onClick={() => onNavigate('pos')} className="whitespace-nowrap">
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
            {strings.actions.quickPos}
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenNewInvoice} className="whitespace-nowrap">
            <FileText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {strings.actions.billVat}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('udharo')} className="whitespace-nowrap">
            <Users className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {strings.actions.udharo}
          </Button>

          {pendingCbmsCount > 0 && (
            <Button size="sm" variant="secondary" onClick={onSyncCbms} className="whitespace-nowrap">
              <RefreshCw className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              {strings.actions.syncCbms} ({formatCount(pendingCbmsCount, language)})
            </Button>
          )}

          <div ref={menuRef} className="relative">
            <Button
              size="sm"
              variant="secondary"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={tx(language, 'More workspace actions', 'थप कार्यहरू')}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="whitespace-nowrap"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{tx(language, 'More', 'थप')}</span>
            </Button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs"
              >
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
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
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
                    <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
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
                    <FileCheck2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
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
                    <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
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
                    <BookOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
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
      </section>

      {/* Quick Create Shortcuts */}
      {createActions && onQuickAction && (
        <section aria-label="Quick create shortcuts">
          <QuickActions actions={createActions} language={language} onSelect={onQuickAction} />
        </section>
      )}

      {/* Primary KPI Strip (click any card to drill into its register) */}
      <section aria-label="Key financial figures" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('invoices')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {strings.kpi.netSales} ({formatFiscalYear(state.company.fiscalYear, language)})
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.netSales, true, language)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5">
            <span className="whitespace-nowrap">{strings.kpi.gross} {formatNpr(summary.totalRevenue, true, language)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{strings.kpi.returns} {formatNpr(summary.salesReturns, true, language)}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.kpi.netVat}</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.netVatPayable, true, language)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5">
            <span className="whitespace-nowrap">{strings.kpi.output} {formatNpr(summary.outputVat, true, language)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{strings.kpi.input} {formatNpr(summary.inputVat, true, language)}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('udharo')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.kpi.udharoReceivable}</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.receivablesUdharo, true, language)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {strings.kpi.cashBank} {formatNpr(summary.cashAndBank, true, language)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.kpi.pendingTds}</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums tracking-tight">
            {formatNpr(summary.tdsPayable + summary.ssfPayable, true, language)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5">
            <span>{formatCount(pendingDepositCount, language)} {strings.kpi.pendingDeposits}</span>
            {summary.ssfPayable > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{strings.kpi.ssfDue} {formatNpr(summary.ssfPayable, true, language)}</span>
              </>
            )}
          </p>
        </button>
      </section>

      {/* Main Split (promoted above fold): Recent Invoices + Top Udharo Due */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{strings.sections.recentInvoices}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {strings.sections.immutableSalesDesc} · {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(state.company.fiscalYear, language)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 whitespace-nowrap"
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
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {inv.billNo}
                      </span>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                    cell: (inv) => (
                      <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap">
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
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {formatNpr(inv.totalAmount, language === 'ne', language)}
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

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{strings.sections.udharoDue}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{strings.sections.activeReceivables}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 whitespace-nowrap"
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
                <div key={row.party.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{row.party.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tx(language, 'PAN', 'प्यान')}{' '}
                      {row.party.panVatNo ? formatCount(row.party.panVatNo, language) : tx(language, 'Unregistered', 'दर्ता नभएको')} ·{' '}
                      {formatBsDisplay(row.lastActivityBs, language)}
                    </p>
                  </div>
                  <p className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatNpr(row.receivableBalance, language === 'ne', language)}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Compact Operations Snapshot */}
      <section
        aria-label={tx(language, 'Liquidity, close readiness, and Udharo aging', 'नगद, बैंक, भ्याट, बन्द स्थिति र उधारो अवधि')}
        className="grid grid-cols-1 lg:grid-cols-3 gap-4"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Cash, Bank & Net VAT', 'नगद, बैंक र खुद भ्याट')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Reports', 'रिपोर्ट')}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Cash 1010', 'नगद १०१०')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {formatNpr(cashBankSplit.cash, language === 'ne', language)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Bank 1020', 'बैंक १०२०')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {formatNpr(cashBankSplit.bank, language === 'ne', language)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Net VAT', 'खुद भ्याट')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {formatNpr(summary.netVatPayable, language === 'ne', language)}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Month-End Close Status', 'महिना-अन्त्य बन्द स्थिति')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('advisor')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Open Checklist', 'सूची खोल्नुहोस्')}
            </button>
          </div>
          <p className="text-xs font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-1">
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
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {closeSummary.blockerCount > 0
              ? tx(language, 'Resolve blockers before closing period.', 'अवधि बन्द गर्नुअघि रोक मिलाउनुहोस्।')
              : closeSummary.attentionCount > 0
                ? tx(language, 'Items waiting review in Automation Hub.', 'स्वचालन केन्द्रमा समीक्षा बाँकी छ।')
                : tx(language, 'All close checks are clear.', 'सबै बन्द जाँच स्पष्ट छन्।')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Udharo Receivable Aging', 'उधारो असुली अवधि')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('udharo')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Khata', 'खाता')}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, '0–30d', '०–३०')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {formatNpr(agingTotals.d0to30, language === 'ne', language)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, '31–60d', '३१–६०')}</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {formatNpr(agingTotals.d31to60, language === 'ne', language)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, '61–90d', '६१–९०')}</p>
              <p className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-0.5 truncate">
                {formatNpr(agingTotals.d61to90, language === 'ne', language)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{tx(language, '90+d', '९०+')}</p>
              <p className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400 mt-0.5 truncate">
                {formatNpr(agingTotals.d90Plus, language === 'ne', language)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible IRD Filing Deadlines & Integrity Details */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="w-full px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              {tx(language, 'Compliance, Deadlines & Integrity', 'अनुपालन, दाखिला म्याद र सुरक्षा')}
            </span>

            {filingSummary.overdue > 0 ? (
              <StatusLabel tone="critical">
                <AlertTriangle className="w-3 h-3 mr-1 inline" aria-hidden="true" />
                {formatCount(filingSummary.overdue, language)} {tx(language, 'overdue', 'ढिला')}
              </StatusLabel>
            ) : filingSummary.dueSoon > 0 ? (
              <StatusLabel tone="caution">
                {formatCount(filingSummary.dueSoon, language)} {tx(language, 'due soon', 'म्याद नजिक')}
              </StatusLabel>
            ) : (
              <StatusLabel tone="positive">{tx(language, 'Filings clear', 'दाखिला स्पष्ट')}</StatusLabel>
            )}

            <span className="text-slate-500 dark:text-slate-400">
              {strings.status.trialBalance}:{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {trialBalanceBalanced ? strings.status.balanced : strings.status.unbalanced}
              </span>
            </span>
            <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
              {strings.status.auditChain}:{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {auditValid
                  ? `${strings.status.verified} (${formatCount(state.auditLogs.length, language)})`
                  : tx(language, 'Mismatch', 'त्रुटि')}
              </span>
            </span>
            {backupStatus && (
              <>
                <span className="hidden md:inline text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="hidden md:inline text-slate-500 dark:text-slate-400">
                  {tx(language, 'Backup:', 'ब्याकअप:')}{' '}
                  <span
                    className={`font-medium ${
                      backupStatus.isOverdue || backupStatus.neverExported
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {backupStatus.neverExported
                      ? tx(language, 'Never', 'छैन')
                      : backupStatus.daysSinceBackup === 0
                        ? tx(language, 'Today', 'आज')
                        : tx(
                            language,
                            `${backupStatus.daysSinceBackup}d ago`,
                            `${formatCount(backupStatus.daysSinceBackup, language)} दिनअघि`
                          )}
                  </span>
                </span>
              </>
            )}
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
            {detailsOpen
              ? tx(language, 'Hide details', 'लुकाउनुहोस्')
              : tx(language, 'Show deadlines & VAT', 'म्याद र भ्याट हेर्नुहोस्')}
            {detailsOpen ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {detailsOpen && (
          <div className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <FilingDeadlinesPanel state={state} language={language} onNavigate={onNavigate} />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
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
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                    {tx(language, 'Check Health', 'स्वास्थ्य जाँच')}
                  </Button>
                )}
                {onExportBackup && (
                  <Button size="xs" variant="secondary" onClick={onExportBackup}>
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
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
