import React from 'react';
import { Lock, Search } from 'lucide-react';
import { formatFiscalYear } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { PinLockConfig } from '../../core/security';
import type { AuditAction, Language } from '../../core/types';
import type { StaffRole } from '../../core/security';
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
  onOpenCommandPalette,
  onOpenOutbox,
  onSetLanguage,
  onToggleTheme,
  onOpenWorkspaces,
  onOpenProfileSettings,
  onLockNow,
  onSavePinConfig,
  onAuditStaffEvent,
}) => (
  <header className="h-14 pt-safe shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-4 no-print">
    <div className="flex items-center gap-2.5 min-w-0">
      <img
        src={`${import.meta.env.BASE_URL}icon.svg`}
        alt={brand}
        className="w-6 h-6 rounded sm:hidden shrink-0"
        referrerPolicy="no-referrer"
      />
      <div className="flex items-center gap-2 text-sm min-w-0">
        <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">{brand}</span>
        <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
          /
        </span>
        <h1 className="font-semibold text-slate-950 dark:text-slate-50 truncate whitespace-nowrap">{activeTitle}</h1>
      </div>
    </div>

    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono tabular-nums">
        {todayBs} · {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(fiscalYear, language)}
      </span>
      <button
        type="button"
        onClick={onOpenCommandPalette}
        aria-label={tx(language, 'Open quick search (Ctrl+K)', 'छिटो खोज खोल्नुहोस् (Ctrl+K)')}
        className="inline-flex items-center gap-1.5 min-h-9 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-slate-50 whitespace-nowrap transition-colors duration-(--duration-fast)"
      >
        <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <span className="hidden sm:inline">{tx(language, 'Search', 'खोज')}</span>
        <kbd className="hidden lg:inline px-1 py-0.5 text-xs font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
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
            className="inline-flex items-center justify-center w-9 h-9 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors duration-(--duration-fast)"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <PWAInstallButton language={language} />
    </div>
  </header>
);
