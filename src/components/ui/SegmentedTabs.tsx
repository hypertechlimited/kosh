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
  className?: string;
}

/**
 * Unified neutral-slate segmented control for in-view section switching.
 * Uses subtle white surface elevation and compositor-only color transitions.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className = '',
}: SegmentedTabsProps<T>) {
  const padClass = size === 'xs' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs';
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md w-fit ${className}`}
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
            className={`${padClass} font-medium rounded whitespace-nowrap transition-colors duration-(--duration-fast) disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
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
