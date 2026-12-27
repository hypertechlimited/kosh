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
  primaryIds?: NavSection[];
  activeNav: NavSection;
  onSelectNav: (section: NavSection) => void;
  onOpenMore: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  language,
  navItems,
  primaryIds,
  activeNav,
  onSelectNav,
  onOpenMore,
}) => {
  const orderedIds = primaryIds && primaryIds.length > 0 ? primaryIds : MOBILE_PRIMARY_IDS;
  const primaryTabs = orderedIds
    .map((id) => navItems.find((item) => item.id === id))
    .filter((item): item is NavItemDescriptor => Boolean(item))
    .slice(0, 4);
  const moreActive = !primaryTabs.some((t) => t.id === activeNav);

  const getShortLabel = (id: NavSection, fallback: string): string => {
    switch (id) {
      case 'pos':
        return tx(language, 'POS', 'POS');
      case 'overview':
        return tx(language, 'Home', 'मुख्य');
      case 'invoices':
        return tx(language, 'Bills', 'बीजक');
      case 'udharo':
        return tx(language, 'Udharo', 'उधारो');
      case 'purchases':
        return tx(language, 'Buy', 'खरिद');
      case 'reports':
        return tx(language, 'Reports', 'रिपोर्ट');
      case 'compliance':
        return tx(language, 'IRD', 'IRD');
      default:
        return fallback;
    }
  };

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
              className={`flex-1 min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 px-1 border-t-2 -mt-px transition-[color,border-color,transform] duration-(--duration-fast) active:scale-95 ${
                active
                  ? 'border-slate-950 dark:border-slate-100 text-slate-950 dark:text-slate-50 font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
              <span className="text-xs font-medium leading-none truncate max-w-full whitespace-nowrap">
                {getShortLabel(item.id, item.label)}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-label={tx(language, 'More sections and settings', 'थप खण्ड र सेटिङ')}
          className={`flex-1 min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 px-1 border-t-2 -mt-px transition-[color,border-color,transform] duration-(--duration-fast) active:scale-95 ${
            moreActive
              ? 'border-slate-950 dark:border-slate-100 text-slate-950 dark:text-slate-50 font-semibold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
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
