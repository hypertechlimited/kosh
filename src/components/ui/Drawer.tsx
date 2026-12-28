import { useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDialogA11y } from './Modal';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  maxWidthClass?: string;
  closeLabel: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  noPrint?: boolean;
  children: ReactNode;
}

/**
 * Shared accessible slide-over drawer (bottom sheet on mobile) for help,
 * quick guides, and contextual inspection panels.
 */
export function Drawer({
  open,
  onClose,
  titleId,
  title,
  subtitle,
  icon,
  maxWidthClass = 'sm:max-w-lg',
  closeLabel,
  initialFocusRef,
  headerExtra,
  footer,
  noPrint = true,
  children,
}: DrawerProps) {
  const internalCloseRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const resolvedFocusRef = initialFocusRef ?? internalCloseRef;

  useDialogA11y({ open, onClose, panelRef, initialFocusRef: resolvedFocusRef });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end overscroll-contain${noPrint ? ' no-print' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[1px]"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88dvh] sm:max-h-full bg-surface-panel border-t sm:border-t-0 sm:border-l border-border-hairline flex flex-col rounded-t-xl sm:rounded-none shadow-sm focus:outline-none`}
      >
        <header className="px-4 sm:px-6 py-4 border-b border-border-hairline flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            {icon}
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base font-semibold text-ink-primary leading-snug"
              >
                {title}
              </h2>
              {subtitle ? (
                <div className="text-xs text-ink-muted mt-0.5 truncate">
                  {subtitle}
                </div>
              ) : null}
            </div>
          </div>
          <button
            ref={internalCloseRef}
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="touch-target inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>

        {headerExtra ? (
          <div className="px-4 sm:px-6 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
            {headerExtra}
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 sm:px-6 py-4">
          {children}
        </div>

        {footer ? (
          <footer className="px-4 sm:px-6 py-3.5 pb-safe border-t border-border-hairline bg-slate-50 dark:bg-slate-900 flex items-center justify-end gap-3 shrink-0">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
