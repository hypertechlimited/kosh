import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { acquireScrollLock } from '../../hooks/useScrollLock';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const dialogStack: HTMLElement[] = [];

const SIZE_MAX_WIDTH = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
} as const;

export interface UseDialogA11yOptions {
  open: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLDivElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
}

/**
 * Shared accessible dialog behavior for modals and drawers:
 * - Stack-aware Escape handling (only closes the topmost open dialog)
 * - True Tab / Shift+Tab focus trapping (including panel-level focus & empty focus edge cases)
 * - Restores focus to the triggering element on close
 * - Acquires reference-counted body scroll lock
 */
export function useDialogA11y({
  open,
  onClose,
  panelRef,
  initialFocusRef,
  closeOnEscape = true,
}: UseDialogA11yOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogStack.push(panel);

    const target = initialFocusRef?.current;
    if (target && panel.contains(target)) {
      target.focus();
    } else if (!panel.contains(document.activeElement)) {
      panel.focus();
    }

    const getFocusable = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute('aria-hidden') && el.offsetParent !== null
      );

    const handleKeyDown = (event: KeyboardEvent) => {
      const top = dialogStack[dialogStack.length - 1];
      if (top !== panel) return;

      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active ? panel.contains(active) : false;

      if (event.shiftKey) {
        if (!inside || active === panel || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (!inside || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const releaseScrollLock = acquireScrollLock();
    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      const idx = dialogStack.lastIndexOf(panel);
      if (idx !== -1) dialogStack.splice(idx, 1);
      document.removeEventListener('keydown', handleKeyDown, true);
      releaseScrollLock();
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [open, panelRef, initialFocusRef, closeOnEscape]);
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof SIZE_MAX_WIDTH;
  maxWidthClass?: string;
  closeLabel?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Modal({
  open,
  onClose,
  labelledBy,
  title,
  children,
  footer,
  size,
  maxWidthClass,
  closeLabel = 'Close dialog',
  initialFocusRef,
}: ModalProps) {
  const autoId = useId();
  const titleId = labelledBy ?? `modal-title-${autoId}`;
  const resolvedMaxWidth = maxWidthClass ?? (size ? SIZE_MAX_WIDTH[size] : 'max-w-md');
  const panelRef = useRef<HTMLDivElement>(null);

  useDialogA11y({ open, onClose, panelRef, initialFocusRef });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-slate-950/70 p-0 sm:p-4 no-print overscroll-contain">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg w-full ${resolvedMaxWidth} p-5 sm:p-6 space-y-4 max-h-[85dvh] overflow-y-auto overscroll-y-contain pb-safe sm:pb-6 focus:outline-none`}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="touch-target -mr-2 -mt-1 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {children}
        {footer ? <div className="flex justify-end gap-2 pt-1">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}
