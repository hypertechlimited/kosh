import { useEffect } from 'react';
import type { NavSection } from '../core/navigation';

export interface UseGlobalShortcutsOptions {
  onToggleCommandPalette: () => void;
  onToggleShortcuts: () => void;
  onOpenNewInvoice: () => void;
  onSelectNav: (section: NavSection) => void;
  onEscapeTopLayer: () => boolean;
}

/**
 * Registers global keyboard shortcuts (Ctrl+K, ?, N, P, /, Esc) while ignoring
 * keystrokes inside text inputs, textareas, selects, and editable elements.
 */
export function useGlobalShortcuts({
  onToggleCommandPalette,
  onToggleShortcuts,
  onOpenNewInvoice,
  onSelectNav,
  onEscapeTopLayer,
}: UseGlobalShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        onEscapeTopLayer();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        onToggleShortcuts();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        onOpenNewInvoice();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        onSelectNav('pos');
      } else if (e.key === '/') {
        e.preventDefault();
        const existingSearch = document.querySelector<HTMLInputElement>(
          'input[data-kosh-search="true"], input[type="search"]'
        );
        if (existingSearch) {
          existingSearch.focus();
          existingSearch.select();
        } else {
          onSelectNav('invoices');
          window.requestAnimationFrame(() => {
            const invoiceSearch = document.getElementById('invoice-search') as HTMLInputElement | null;
            invoiceSearch?.focus();
          });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onEscapeTopLayer,
    onOpenNewInvoice,
    onSelectNav,
    onToggleCommandPalette,
    onToggleShortcuts,
  ]);
}
