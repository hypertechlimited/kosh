import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'ghost' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white disabled:bg-slate-400 dark:disabled:bg-slate-700 dark:disabled:text-slate-400',
  secondary:
    'bg-surface-panel text-ink-primary border border-border-strong hover:bg-surface-muted disabled:text-slate-400',
  subtle:
    'bg-surface-panel text-ink-primary border border-border-hairline hover:bg-surface-muted disabled:text-slate-400 disabled:border-slate-200',
  ghost:
    'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary disabled:text-slate-400',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-600/50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'min-h-7 px-2.5 py-1 text-xs gap-1',
  sm: 'min-h-9 px-3 text-xs gap-1.5',
  md: 'min-h-11 px-4 text-sm gap-2',
  lg: 'min-h-12 px-5 text-base gap-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', type = 'button', className = '', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center rounded-md font-medium [&_svg]:shrink-0 transition-[background-color,color,border-color,transform] duration-(--duration-fast) ease-(--ease-kosh) active:scale-[0.985] disabled:active:scale-100 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ring ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    />
  );
});
