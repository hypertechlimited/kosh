import type { ComponentType } from 'react';
import type { ShortLinkSlug } from '../core/navigation';
import type { Language } from '../core/types';
import { tx } from '../core/i18n';

export interface QuickAction {
  slug: ShortLinkSlug;
  icon: ComponentType<{ className?: string }>;
  en: string;
  ne: string;
}

export interface QuickActionsProps {
  actions: QuickAction[];
  language: Language;
  onSelect: (slug: ShortLinkSlug) => void;
}

export function QuickActions({ actions, language, onSelect }: QuickActionsProps) {
  return (
    <div
      role="toolbar"
      aria-label={tx(language, 'Quick create actions', 'द्रुत सर्टकट')}
      className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-x-visible"
    >
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.slug}
            type="button"
            onClick={() => onSelect(action.slug)}
            className="inline-flex shrink-0 items-center gap-1.5 min-h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 transition-[color,border-color,transform] duration-(--duration-fast) hover:border-teal-600 dark:hover:border-teal-500 hover:text-teal-800 dark:hover:text-teal-300 active:scale-[0.98]"
          >
            <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span className="whitespace-nowrap">{tx(language, action.en, action.ne)}</span>
          </button>
        );
      })}
    </div>
  );
}
