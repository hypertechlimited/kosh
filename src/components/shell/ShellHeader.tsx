import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatCount, formatFiscalYear } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { PinLockConfig, StaffRole } from '../../core/security';
import type { AuditAction, Language } from '../../core/types';
import { PWAInstallButton } from '../PWAInstallButton';
import { ProfileMenuPopover } from './ProfileMenuPopover';

export interface ShellHeaderProps {
  brand: string;
  activeTitle: string;
  language: Language;
  todayBs: string;
  fiscalYear: string;
  themeMode: 'light' | 'dark' | 'system';
  activeStaffId: string | null;
  activeStaffName: string;
  activeStaffRole: StaffRole | null;
  companyName: string;
  pinConfig: PinLockConfig | null;
  canAccessSettings: boolean;
  outboxCount: number;
  pendingCbmsCount?: number;
  trialBalanceBalanced?: boolean;
  auditValid?: boolean;
  overdueFilingCount?: number;
  onOpenInvoicesStatus?: () => void;
  onOpenComplianceStatus?: () => void;
  onOpenCommandPalette: () => void;
  onOpenOutbox: () => void;
  onSetLanguage: (lang: Language) => void;
  onToggleTheme: () => void;
  onOpenWorkspaces: () => void;
  onOpenProfileSettings: () => void;
  onLockNow: () => void;
  onSavePinConfig: (next: PinLockConfig) => void;
  onAuditStaffEvent: (action: AuditAction, summary: string, meta?: Record<string, unknown>) => void;
}

export const ShellHeader: React.FC<ShellHeaderProps> = ({
  brand,
  activeTitle,
  language,
  todayBs,
  fiscalYear,
  themeMode,
  activeStaffId,
  activeStaffName,
  activeStaffRole,
  companyName,
  pinConfig,
  canAccessSettings,
  outboxCount,
  pendingCbmsCount = 0,
  trialBalanceBalanced = true,
  auditValid = true,
  overdueFilingCount = 0,
  onOpenInvoicesStatus,
  onOpenComplianceStatus,
  onOpenCommandPalette,
  onOpenOutbox,
  onSetLanguage,
  onToggleTheme,
  onOpenWorkspaces,
  onOpenProfileSettings,
  onLockNow,
  onSavePinConfig,
  onAuditStaffEvent,
}) => {
  const invoiceStateKey = pendingCbmsCount > 0 ? `pending-${pendingCbmsCount}` : 'synced';
  const complianceIssue = !trialBalanceBalanced || !auditValid || overdueFilingCount > 0;
  const complianceTone: 'critical' | 'caution' | 'positive' =
    !trialBalanceBalanced || !auditValid
      ? 'critical'
      : overdueFilingCount > 0
        ? 'caution'
        : 'positive';
  const complianceLabel = !trialBalanceBalanced
    ? tx(language, 'Unbalanced', 'असन्तुलित')
    : !auditValid
      ? tx(language, 'Audit Alert', 'अडिट चेतावनी')
      : overdueFilingCount > 0
        ? tx(
            language,
            `${formatCount(overdueFilingCount, language)} overdue`,
            `${formatCount(overdueFilingCount, language)} ढिला`
          )
        : tx(language, 'Compliant', 'अनुपालन ठीक');
  const complianceStateKey = `${complianceTone}-${overdueFilingCount}-${trialBalanceBalanced ? '1' : '0'}-${auditValid ? '1' : '0'}`;

  return (
    <header className="h-14 pt-safe shrink-0 bg-surface-panel border-b border-border-hairline px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-4 no-print">
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src={`${import.meta.env.BASE_URL}icon.svg`}
          alt={brand}
          className="w-6 h-6 rounded sm:hidden shrink-0"
          referrerPolicy="no-referrer"
        />
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-ink-muted hidden sm:inline whitespace-nowrap">{brand}</span>
          <span className="text-border-strong hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-ink-primary truncate whitespace-nowrap">{activeTitle}</h1>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Monochrome hairline status indicators with subtle <=200ms compositor-only settle animation */}
        <div className="hidden xl:flex items-center gap-1.5 pr-2 mr-0.5 border-r border-border-hairline">
          <button
            key={invoiceStateKey}
            type="button"
            onClick={onOpenInvoicesStatus}
            disabled={!onOpenInvoicesStatus}
            aria-label={
              pendingCbmsCount > 0
                ? tx(
                    language,
                    `${pendingCbmsCount} invoice(s) pending CBMS sync`,
                    `${pendingCbmsCount} बीजक CBMS सिङ्क बाँकी`
                  )
                : tx(language, 'All invoices synced', 'सबै बीजक सिङ्क छन्')
            }
            className="kosh-badge-settle inline-flex items-center gap-1.5 min-h-8 px-2 py-1 text-xs font-medium rounded-md border border-border-hairline bg-surface-panel hover:bg-surface-muted transition-colors duration-(--duration-fast) whitespace-nowrap shrink-0 disabled:cursor-default"
          >
            {pendingCbmsCount > 0 ? (
              <Clock className="w-3.5 h-3.5 text-status-caution shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-status-positive shrink-0" aria-hidden="true" />
            )}
            <span className={pendingCbmsCount > 0 ? 'text-status-caution tabular-nums font-mono' : 'text-ink-secondary'}>
              {pendingCbmsCount > 0
                ? tx(
                    language,
                    `${formatCount(pendingCbmsCount, language)} CBMS pending`,
                    `${formatCount(pendingCbmsCount, language)} बाँकी`
                  )
                : tx(language, 'Bills synced', 'बिल सिङ्क')}
            </span>
          </button>

          <button
            key={complianceStateKey}
            type="button"
            onClick={onOpenComplianceStatus}
            disabled={!onOpenComplianceStatus}
            aria-label={complianceLabel}
            className="kosh-badge-settle inline-flex items-center gap-1.5 min-h-8 px-2 py-1 text-xs font-medium rounded-md border border-border-hairline bg-surface-panel hover:bg-surface-muted transition-colors duration-(--duration-fast) whitespace-nowrap shrink-0 disabled:cursor-default"
          >
            {complianceTone === 'critical' ? (
              <ShieldAlert className="w-3.5 h-3.5 text-status-critical shrink-0" aria-hidden="true" />
            ) : complianceTone === 'caution' ? (
              <AlertTriangle className="w-3.5 h-3.5 text-status-caution shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-status-positive shrink-0" aria-hidden="true" />
            )}
            <span
              className={
                complianceIssue
                  ? complianceTone === 'critical'
                    ? 'text-status-critical tabular-nums'
                    : 'text-status-caution tabular-nums'
                  : 'text-ink-secondary'
              }
            >
              {complianceLabel}
            </span>
          </button>
        </div>

        <span className="hidden md:inline text-xs text-ink-muted whitespace-nowrap font-mono tabular-nums">
          {todayBs} · {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(fiscalYear, language)}
        </span>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label={tx(language, 'Open quick search (Ctrl+K)', 'छिटो खोज खोल्नुहोस् (Ctrl+K)')}
          className="inline-flex items-center gap-1.5 min-h-9 px-2.5 py-1.5 text-xs font-medium text-ink-secondary bg-surface-muted border border-border-hairline rounded-md hover:border-border-strong hover:text-ink-primary whitespace-nowrap transition-colors duration-(--duration-fast)"
        >
          <Search className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
          <span className="hidden sm:inline">{tx(language, 'Search', 'खोज')}</span>
          <kbd className="hidden lg:inline px-1 py-0.5 text-xs font-mono text-ink-muted bg-surface-panel border border-border-hairline rounded">
            Ctrl+K
          </kbd>
        </button>

        <div className="inline-flex items-center gap-1.5">
          <ProfileMenuPopover
            language={language}
            theme={themeMode === 'dark' ? 'dark' : 'light'}
            activeStaffId={activeStaffId}
            activeStaffName={activeStaffName}
            activeStaffRole={activeStaffRole}
            companyName={companyName}
            pinConfig={pinConfig}
            canAccessSettings={canAccessSettings}
            outboxCount={outboxCount}
            onOpenOutbox={onOpenOutbox}
            onSetLanguage={onSetLanguage}
            onToggleTheme={onToggleTheme}
            onOpenWorkspaces={onOpenWorkspaces}
            onOpenSettings={onOpenProfileSettings}
            onLockNow={onLockNow}
            onSavePinConfig={onSavePinConfig}
            onAuditStaffEvent={onAuditStaffEvent}
          />
          {pinConfig?.enabled && (
            <button
              type="button"
              onClick={onLockNow}
              aria-label={tx(language, 'Lock workspace with PIN', 'PIN द्वारा लक गर्नुहोस्')}
              title={tx(language, 'Lock workspace', 'लक गर्नुहोस्')}
              className="inline-flex items-center justify-center w-9 h-9 text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-muted hover:text-ink-primary transition-colors duration-(--duration-fast)"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <PWAInstallButton language={language} />
      </div>
    </header>
  );
};
