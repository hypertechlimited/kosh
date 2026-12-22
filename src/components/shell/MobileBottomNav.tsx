import React from 'react';
import { Menu } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import type { Language } from '../../core/types';
import type { NavItemDescriptor } from './NavigationRail';

const MOBILE_PRIMARY_IDS: NavSection[] = ['overview', 'pos', 'invoices', 'udharo'];

export interface MobileBottomNavProps {
  language: Language;
  navItems: NavItemDescriptor[];
  activeNav: NavSection;
  onSelectNav: (section: NavSection) => void;
  onOpenMore: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  language,
  navItems,
  activeNav,
  onSelectNav,
  onOpenMore,
}) => {
  const primaryTabs = MOBILE_PRIMARY_IDS.map((id) => navItems.find((item) => item.id === id)).filter(
    (item): item is NavItemDescriptor => Boolean(item)
  );
  const moreActive = !primaryTabs.some((t) => t.id === activeNav);

  return (
    <nav
      aria-label={tx(language, 'Mobile quick navigation', 'मोबाइल मुख्य नेभिगेसन')}
      className="sm:hidden shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe no-print z-30"
    >
      <div className="flex items-stretch justify-around h-13 px-1">
        {primaryTabs.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectNav(item.id)}
              className={`flex-1 min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 px-1 rounded-md transition-colors duration-(--duration-fast) ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
              <span className="text-xs font-medium leading-none truncate max-w-full whitespace-nowrap">
                {item.id === 'pos'
                  ? tx(language, 'POS', 'POS')
                  : item.id === 'overview'
                    ? tx(language, 'Home', 'मुख्य')
                    : item.id === 'invoices'
                      ? tx(language, 'Bills', 'बीजक')
                      : tx(language, 'Udharo', 'उधारो')}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-label={tx(language, 'More sections and settings', 'थप खण्ड र सेटिङ')}
          className={`flex-1 min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 px-1 rounded-md transition-colors duration-(--duration-fast) ${
            moreActive
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Menu className="w-4 h-4 shrink-0" aria-hidden={true} />
          <span className="text-xs font-medium leading-none truncate max-w-full whitespace-nowrap">
            {tx(language, 'More', 'थप')}
          </span>
        </button>
      </div>
    </nav>
  );
};
