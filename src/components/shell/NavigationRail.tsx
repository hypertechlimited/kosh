import React, { useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Settings,
} from 'lucide-react';
import { formatCount, formatFiscalYear } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import type { Language } from '../../core/types';
import {
  type EffectiveWorkspaceLens,
  SWITCHABLE_LENSES,
  WORKSPACE_LENS_CONFIGS,
  type WorkspaceLensSetting,
} from '../../core/workspaceLens';

export interface NavItemDescriptor {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

export interface NavigationRailProps {
  brand: string;
  language: Language;
  navItems: NavItemDescriptor[];
  secondaryNavItems?: NavItemDescriptor[];
  activeNav: NavSection;
  dueRecurringCount: number;
  collapsed: boolean;
  effectiveLens: EffectiveWorkspaceLens;
  lensSetting: WorkspaceLensSetting;
  canSwitchLens: boolean;
  onSelectLens: (lens: WorkspaceLensSetting) => void;
  onToggleCollapse: () => void;
  onSelectNav: (section: NavSection) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  settingsLabel: string;
  helpLabel: string;
  onSetLanguage: (lang: Language) => void;
  companyLegalName: string;
  companyBranchName?: string;
  panVatNo: string;
  fiscalYear: string;
  workspaceCount: number;
  onOpenWorkspaceModal: () => void;
}

export const NavigationRail: React.FC<NavigationRailProps> = ({
  brand,
  language,
  navItems,
  secondaryNavItems = [],
  activeNav,
  dueRecurringCount,
  collapsed,
  effectiveLens,
  canSwitchLens,
  onSelectLens,
  onToggleCollapse,
  onSelectNav,
  onOpenSettings,
  onOpenHelp,
  settingsLabel,
  helpLabel,
  onSetLanguage,
  companyLegalName,
  companyBranchName,
  panVatNo,
  fiscalYear,
  workspaceCount,
  onOpenWorkspaceModal,
}) => {
  const [moreExpanded, setMoreExpanded] = useState(false);
  const settingsActive = activeNav === 'settings';
  const helpActive = activeNav === 'architecture';
  const activeInSecondary = secondaryNavItems.some((item) => item.id === activeNav);
  const showSecondary = moreExpanded || activeInSecondary;

  const renderNavButton = (item: NavItemDescriptor) => {
    const Icon = item.icon;
    const active = activeNav === item.id;
    return (
      <button
        key={item.id}
        type="button"
        aria-current={active ? 'page' : undefined}
        title={item.label}
        onClick={() => onSelectNav(item.id)}
        className={`w-full min-h-9 flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded-md whitespace-nowrap transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 ${
          collapsed ? 'justify-center' : 'justify-center lg:justify-start'
        } ${
          active
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-slate-50 font-semibold'
            : 'text-slate-600 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
        }`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 ${
            active ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
          }`}
          aria-hidden={true}
        />
        {!collapsed && <span className="hidden lg:inline flex-1 text-left truncate">{item.label}</span>}
        {!collapsed && item.id === 'advisor' && dueRecurringCount > 0 && (
          <span className="hidden lg:inline font-mono tabular-nums text-xs font-semibold text-amber-700 dark:text-amber-400">
            {dueRecurringCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`hidden sm:flex sm:flex-col sm:shrink-0 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 no-print transition-[width] duration-(--duration-normal) ${
        collapsed ? 'w-[72px]' : 'w-[72px] lg:w-60'
      }`}
    >
      {/* Brand + Collapse Toggle */}
      <div className="h-14 px-3 lg:px-4 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => onSelectNav('overview')}
          className={`flex items-center gap-2.5 min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 ${collapsed ? 'mx-auto' : 'mx-auto lg:mx-0'}`}
          aria-label={brand}
        >
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt=""
            className="w-6 h-6 rounded shrink-0"
            referrerPolicy="no-referrer"
          />
          {!collapsed && (
            <span className="hidden lg:inline font-display text-base font-bold tracking-tight text-slate-950 dark:text-slate-50 truncate whitespace-nowrap">
              {brand}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={
            collapsed
              ? tx(language, 'Expand sidebar', 'साइडबार खोल्नुहोस्')
              : tx(language, 'Collapse sidebar to rail', 'साइडबार सानो पार्नुहोस्')
          }
          title={
            collapsed
              ? tx(language, 'Expand sidebar', 'साइडबार खोल्नुहोस्')
              : tx(language, 'Collapse sidebar', 'साइडबार सानो पार्नुहोस्')
          }
          className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Role-Adaptive Lens Switcher (desktop expanded) */}
      {!collapsed && canSwitchLens && (
        <div className="hidden lg:block px-3 pt-3 pb-1 shrink-0">
          <div
            role="group"
            aria-label={tx(language, 'Workspace lens', 'कार्यक्षेत्र दृष्टिकोण')}
            className="grid grid-cols-3 gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
          >
            {SWITCHABLE_LENSES.map((lensId) => {
              const cfg = WORKSPACE_LENS_CONFIGS[lensId as EffectiveWorkspaceLens];
              const active = effectiveLens === lensId;
              return (
                <button
                  key={lensId}
                  type="button"
                  aria-pressed={active}
                  title={language === 'ne' ? cfg.summaryNe : cfg.summaryEn}
                  onClick={() => onSelectLens(lensId)}
                  className={`px-1.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors duration-(--duration-fast) ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-50 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {language === 'ne' ? cfg.shortLabelNe : cfg.shortLabelEn}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Lens Navigation */}
      <nav
        aria-label={tx(language, 'Primary navigation', 'मुख्य नेभिगेसन')}
        className="flex-1 overflow-y-auto overscroll-y-contain px-2.5 lg:px-3 py-2.5 space-y-0.5"
      >
        {navItems.map(renderNavButton)}

        {secondaryNavItems.length > 0 && (
          <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5">
            {!collapsed ? (
              <>
                <button
                  type="button"
                  aria-expanded={showSecondary}
                  onClick={() => setMoreExpanded((prev) => !prev)}
                  className="hidden lg:flex w-full items-center justify-between px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md whitespace-nowrap"
                >
                  <span>{tx(language, 'More modules', 'थप खण्डहरू')}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-(--duration-fast) ${showSecondary ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <div className={`${showSecondary ? 'block' : 'block lg:hidden'} space-y-0.5`}>
                  {secondaryNavItems.map(renderNavButton)}
                </div>
              </>
            ) : (
              secondaryNavItems.map(renderNavButton)
            )}
          </div>
        )}
      </nav>

      {/* Utility Navigation: Settings + Help */}
      <div className="px-2.5 lg:px-3 py-2 border-t border-slate-200 dark:border-slate-800 space-y-0.5 shrink-0">
        <button
          type="button"
          aria-current={settingsActive ? 'page' : undefined}
          title={settingsLabel}
          onClick={onOpenSettings}
          className={`w-full min-h-9 flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded-md whitespace-nowrap transition-colors duration-(--duration-fast) ${
            collapsed ? 'justify-center' : 'justify-center lg:justify-start'
          } ${
            settingsActive
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-slate-50 font-semibold'
              : 'text-slate-600 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <Settings
            className={`w-4 h-4 shrink-0 ${
              settingsActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
            }`}
            aria-hidden={true}
          />
          {!collapsed && <span className="hidden lg:inline flex-1 text-left truncate">{settingsLabel}</span>}
        </button>

        <button
          type="button"
          aria-current={helpActive ? 'page' : undefined}
          title={helpLabel}
          onClick={onOpenHelp}
          className={`w-full min-h-9 flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded-md whitespace-nowrap transition-colors duration-(--duration-fast) ${
            collapsed ? 'justify-center' : 'justify-center lg:justify-start'
          } ${
            helpActive
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-slate-50 font-semibold'
              : 'text-slate-600 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
          }`}
        >
          <HelpCircle
            className={`w-4 h-4 shrink-0 ${
              helpActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
            }`}
            aria-hidden={true}
          />
          {!collapsed && <span className="hidden lg:inline flex-1 text-left truncate">{helpLabel}</span>}
        </button>
      </div>

      {/* Footer Utilities */}
      <div className="p-2.5 lg:p-3 border-t border-slate-200 dark:border-slate-800 text-xs space-y-2 shrink-0">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => onSetLanguage(language === 'en' ? 'ne' : 'en')}
              aria-label={tx(language, 'Switch language', 'भाषा बदल्नुहोस्')}
              title={tx(language, 'Switch language', 'भाषा बदल्नुहोस्')}
              className="w-9 h-9 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {language === 'en' ? 'ने' : 'EN'}
            </button>
            <button
              type="button"
              onClick={onOpenWorkspaceModal}
              aria-label={tx(language, 'Switch company or branch workspace', 'कम्पनी वा शाखा परिवर्तन गर्नुहोस्')}
              title={companyLegalName}
              className="w-9 h-9 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <Building2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex lg:hidden flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => onSetLanguage(language === 'en' ? 'ne' : 'en')}
                aria-label={tx(language, 'Switch language', 'भाषा बदल्नुहोस्')}
                title={tx(language, 'Switch language', 'भाषा बदल्नुहोस्')}
                className="w-9 h-9 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {language === 'en' ? 'ने' : 'EN'}
              </button>
              <button
                type="button"
                onClick={onOpenWorkspaceModal}
                aria-label={tx(language, 'Switch company or branch workspace', 'कम्पनी वा शाखा परिवर्तन गर्नुहोस्')}
                title={companyLegalName}
                className="w-9 h-9 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <Building2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="hidden lg:block space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div
                  className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  role="group"
                  aria-label={tx(language, 'Language switcher', 'भाषा छनोट')}
                >
                  <button
                    type="button"
                    aria-pressed={language === 'en'}
                    onClick={() => onSetLanguage('en')}
                    className={`px-2 py-0.5 text-xs font-medium rounded-xs whitespace-nowrap ${
                      language === 'en'
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-50 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    aria-pressed={language === 'ne'}
                    onClick={() => onSetLanguage('ne')}
                    className={`px-2 py-0.5 text-xs font-medium rounded-xs whitespace-nowrap ${
                      language === 'ne'
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-50 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    ने
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenWorkspaceModal}
                className="w-full text-left p-2 rounded-md hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition-colors space-y-0.5 border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                aria-label={tx(language, 'Switch company or branch workspace', 'कम्पनी वा शाखा परिवर्तन गर्नुहोस्')}
              >
                <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100 truncate">
                  <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {companyLegalName}
                    {companyBranchName ? ` · ${companyBranchName}` : ''}
                  </span>
                </p>
                <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums pl-5 truncate">
                  {tx(language, 'PAN', 'प्यान')} {formatCount(panVatNo, language)} ·{' '}
                  {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(fiscalYear, language)}
                </p>
                <p className="text-slate-700 dark:text-slate-300 text-xs font-medium pl-5">
                  {tx(
                    language,
                    `Switch workspace (${workspaceCount || 1})`,
                    `कार्यक्षेत्र बदल्नुहोस् (${formatCount(workspaceCount || 1, language)})`
                  )}
                </p>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
