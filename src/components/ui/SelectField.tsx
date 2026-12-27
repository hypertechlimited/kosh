import { forwardRef, useId, type SelectHTMLAttributes, type ReactNode } from 'react';

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { label, hint, error, id: idProp, className = '', children, ...rest },
  ref
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
      </label>
      <select
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full min-h-11 rounded-md border bg-white dark:bg-slate-950 pl-3 pr-9 py-2 leading-normal text-sm text-slate-900 dark:text-slate-100 transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 disabled:cursor-not-allowed disabled:bg-slate-50 dark:disabled:bg-slate-900 ${
          error ? 'border-rose-400 dark:border-rose-500' : 'border-slate-300 dark:border-slate-700'
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-rose-700 dark:text-rose-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
