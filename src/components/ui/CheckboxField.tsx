import React from 'react';

export interface CheckboxFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: React.ReactNode;
  wrapperClassName?: string;
}

/**
 * Accessible monochrome checkbox primitive aligned with Kosh's flat hairline system
 * and minimum mobile touch-target comfort.
 */
export const CheckboxField = React.forwardRef<HTMLInputElement, CheckboxFieldProps>(
  ({ label, className = '', wrapperClassName = '', id, ...props }, ref) => {
    const inputEl = (
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className={`w-4 h-4 rounded border border-border-strong bg-surface accent-slate-900 dark:accent-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
        {...props}
      />
    );

    if (!label) return inputEl;

    return (
      <label
        className={`inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer min-h-11 md:min-h-0 ${wrapperClassName}`}
      >
        {inputEl}
        <span>{label}</span>
      </label>
    );
  }
);

CheckboxField.displayName = 'CheckboxField';
