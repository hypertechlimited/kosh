import type { ReactNode } from 'react';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: ReactNode;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string> {
  items: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'xs' | 'sm';
  /** 'underline' renders a calm single-line scrollable tab bar; 'segmented' keeps compact pill toggle style. */
  variant?: 'underline' | 'segmented';
  className?: string;
}

/**
 * Unified single-line navigation tabs for in-view section switching.
 * Defaults to clean underline tabs so dense views (e.g. 12-tab Reports) never wrap into multi-row boxes.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  variant = 'underline',
  className = '',
}: SegmentedTabsProps<T>) {
  if (variant === 'segmented') {
    const padClass = size === 'xs' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs';
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        className={`flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md w-fit max-w-full overflow-x-auto kosh-scrollbar-hidden snap-x scroll-smooth ${className}`}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              aria-pressed={active}
              onClick={() => onChange(item.id)}
              className={`${padClass} font-medium rounded whitespace-nowrap shrink-0 snap-start transition-[background-color,color,transform] duration-(--duration-fast) active:scale-[0.98] disabled:active:scale-100 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    );
  }

  const padClass = size === 'xs' ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-xs';
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto kosh-scrollbar-hidden snap-x scroll-smooth max-w-full ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            disabled={item.disabled}
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`${padClass} min-h-10 -mb-px border-b-2 font-medium whitespace-nowrap shrink-0 snap-start transition-colors duration-(--duration-fast) disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 ${
              active
                ? 'border-slate-900 dark:border-slate-100 text-slate-950 dark:text-slate-50 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
