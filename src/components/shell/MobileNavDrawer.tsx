import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  CalendarCheck2,
  HelpCircle,
  Settings,
  X,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import type { Language } from '../../core/types';
import { useDialogA11y } from '../ui';
import type { NavItemDescriptor } from './NavigationRail';

export interface MobileNavDrawerProps {
  open: boolean;
  brand: string;
  language: Language;
  navItems: NavItemDescriptor[];
  activeNav: NavSection;
  dueRecurringCount: number;
  canCloseDaybook: boolean;
  settingsLabel: string;
  helpLabel: string;
  onClose: () => void;
  onSelectNav: (section: NavSection) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenWorkspaces: () => void;
  onOpenDaybook: () => void;
  onSetLanguage: (lang: Language) => void;
}

export const MobileNavDrawer: React.FC<MobileNavDrawerProps> = ({
  open,
  brand,
  language,
  navItems,
  activeNav,
  dueRecurringCount,
  canCloseDaybook,
  settingsLabel,
  helpLabel,
  onClose,
  onSelectNav,
  onOpenSettings,
  onOpenHelp,
  onOpenWorkspaces,
  onOpenDaybook,
  onSetLanguage,
}) => {
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useDialogA11y({ open, onClose, panelRef: drawerRef, initialFocusRef: closeBtnRef });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 sm:hidden flex no-print overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label={tx(language, 'Navigation menu', 'नेभिगेसन मेनु')}
    >
      <button
        type="button"
        aria-label={tx(language, 'Close navigation menu', 'नेभिगेसन मेनु बन्द गर्नुहोस्')}
        className="fixed inset-0 bg-slate-900/45 dark:bg-slate-950/70 backdrop-blur-[1px] cursor-default"
        onClick={onClose}
      />
      <div
        ref={drawerRef}
        tabIndex={-1}
        className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 flex flex-col z-10 overscroll-contain focus:outline-none"
      >
        <div className="h-14 pt-safe px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt={brand}
              className="w-6 h-6 rounded"
              referrerPolicy="no-referrer"
            />
            <span className="text-base font-bold text-slate-900 dark:text-slate-100">{brand}</span>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close navigation menu', 'नेभिगेसन मेनु बन्द गर्नुहोस्')}
            className="touch-target inline-flex items-center justify-center -mr-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav
          aria-label={tx(language, 'Mobile navigation', 'मोबाइल नेभिगेसन')}
          className="flex-1 p-3 space-y-1 overflow-y-auto overscroll-y-contain"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectNav(item.id)}
                className={`w-full min-h-11 flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-slate-50 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.id === 'advisor' && dueRecurringCount > 0 && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-700 dark:text-amber-400">
                    {dueRecurringCount}
                  </span>
                )}
              </button>
            );
          })}

          <div className="my-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
            <button
              type="button"
              aria-current={activeNav === 'settings' ? 'page' : undefined}
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className={`w-full min-h-11 flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                activeNav === 'settings'
                  ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" aria-hidden={true} />
              <span className="flex-1 text-left truncate">{settingsLabel}</span>
            </button>

            <button
              type="button"
              aria-current={activeNav === 'architecture' ? 'page' : undefined}
              onClick={() => {
                onClose();
                onOpenHelp();
              }}
              className={`w-full min-h-11 flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                activeNav === 'architecture'
                  ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <HelpCircle className="w-4 h-4 shrink-0" aria-hidden={true} />
              <span className="flex-1 text-left truncate">{helpLabel}</span>
            </button>
          </div>
        </nav>

        <div className="p-4 pb-safe border-t border-slate-200 dark:border-slate-800 text-xs space-y-3 shrink-0">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWorkspaces();
              }}
              className="min-h-11 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors duration-150"
            >
              <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{tx(language, 'Workspaces', 'कार्यक्षेत्र')}</span>
            </button>
            {canCloseDaybook && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDaybook();
                }}
                className="min-h-11 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors duration-150"
              >
                <CalendarCheck2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{tx(language, 'Close Daybook', 'दिन खाता बन्द')}</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-center">
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
              role="group"
              aria-label={tx(language, 'Mobile language switcher', 'मोबाइल भाषा छनोट')}
            >
              <button
                type="button"
                aria-pressed={language === 'en'}
                onClick={() => onSetLanguage('en')}
                className={`px-3 py-1.5 text-xs font-medium rounded-xs ${
                  language === 'en'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={language === 'ne'}
                onClick={() => onSetLanguage('ne')}
                className={`px-3 py-1.5 text-xs font-medium rounded-xs ${
                  language === 'ne'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                ने
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
