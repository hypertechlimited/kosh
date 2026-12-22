import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { ShortLinkSlug } from '../core/navigation';
import type { Language } from '../core/types';
import { tx } from '../core/i18n';
import { useScrollLock } from '../hooks/useScrollLock';
import type { QuickAction } from './QuickActions';

export interface FabSpeedDialProps {
  actions: QuickAction[];
  language: Language;
  onSelect: (slug: ShortLinkSlug) => void;
}

export function FabSpeedDial({ actions, language, onSelect }: FabSpeedDialProps) {
  const [open, setOpen] = useState(false);
  const fabRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        fabRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleSelect = (slug: ShortLinkSlug) => {
    setOpen(false);
    onSelect(slug);
  };

  return (
    <div className="lg:hidden">
      {open && (
        <div
          className="fixed inset-0 z-20 bg-slate-900/35 dark:bg-slate-950/65 no-print overscroll-contain"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}
      <div className="fixed z-30 right-4 bottom-[calc(4.25rem_+_env(safe-area-inset-bottom))] sm:bottom-[calc(1.25rem_+_env(safe-area-inset-bottom))] flex flex-col items-end gap-2 no-print">
        {open && (
          <div role="menu" aria-label={tx(language, 'Create shortcuts', 'सर्टकट')}>
            <ul className="flex flex-col items-end gap-2">
              {actions.map((action, index) => {
                const Icon = action.icon;
                return (
                  <li key={action.slug}>
                    <button
                      ref={index === 0 ? firstItemRef : undefined}
                      role="menuitem"
                      type="button"
                      onClick={() => handleSelect(action.slug)}
                      className="inline-flex items-center gap-2 min-h-11 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 shadow-lg text-xs font-medium text-slate-800 dark:text-slate-100"
                    >
                      <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                      <span className="whitespace-nowrap">{tx(language, action.en, action.ne)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <button
          ref={fabRef}
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={
            open
              ? tx(language, 'Close create shortcuts', 'सर्टकट बन्द गर्नुहोस्')
              : tx(language, 'Open create shortcuts', 'सर्टकट खोल्नुहोस्')
          }
          className={`w-14 h-14 rounded-full bg-teal-700 text-white shadow-lg inline-flex items-center justify-center transition-transform duration-(--duration-fast) ${
            open ? 'rotate-45' : ''
          }`}
        >
          <Plus className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
