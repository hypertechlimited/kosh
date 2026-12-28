import { forwardRef, useId, type TextareaHTMLAttributes, type ReactNode } from 'react';

export interface TextareaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hideLabel?: boolean;
  wrapperClassName?: string;
  hint?: ReactNode;
  error?: string;
}

export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(function TextareaField(
  { label, hideLabel = false, wrapperClassName = '', hint, error, id: idProp, className = '', rows = 3, ...rest },
  ref
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={`${hideLabel ? '' : 'space-y-1'} ${wrapperClassName}`.trim()}>
      <label
        htmlFor={id}
        className={hideLabel ? 'sr-only' : 'block text-xs font-medium text-ink-secondary'}
      >
        {label}
      </label>
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full min-h-22 rounded-md border bg-surface-panel px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-ring disabled:cursor-not-allowed disabled:bg-slate-50 dark:disabled:bg-slate-900 ${
          error ? 'border-rose-400 dark:border-rose-500' : 'border-border-strong'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-status-critical">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
