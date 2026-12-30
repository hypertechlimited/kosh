import { useEffect, useRef } from 'react';
import type { NavSection } from '../core/navigation';

export interface UseGlobalShortcutsOptions {
  onToggleCommandPalette: () => void;
  onToggleShortcuts: () => void;
  onOpenNewInvoice: () => void;
  onOpenDailySummary?: () => void;
  onSelectNav: (section: NavSection) => void;
  onEscapeTopLayer: () => boolean;
}

const CHORD_NAV_MAP: Record<string, NavSection> = {
  o: 'overview',
  p: 'pos',
  i: 'invoices',
  t: 'gates',
  u: 'udharo',
  b: 'purchases',
  r: 'reports',
  c: 'compliance',
  a: 'advisor',
  s: 'settings',
};

const ALT_NUM_NAV_MAP: Record<string, NavSection> = {
  '1': 'overview',
  '2': 'pos',
  '3': 'invoices',
  '4': 'gates',
  '5': 'udharo',
  '6': 'purchases',
  '7': 'reports',
  '8': 'compliance',
  '9': 'advisor',
};

const CHORD_TIMEOUT_MS = 900;

/**
 * Pure helper mapping a chord letter (after pressing `g`) to its target nav section.
 */
export function resolveChordNav(key: string): NavSection | null {
  return CHORD_NAV_MAP[key.toLowerCase()] ?? null;
}

/**
 * Pure helper mapping Alt+1..9 digit keys to accounting tab sections.
 */
export function resolveAltNumberNav(key: string): NavSection | null {
  return ALT_NUM_NAV_MAP[key] ?? null;
}

/**
 * Registers global keyboard shortcuts (Ctrl+K, ?, N, P, D, /, Esc, G+<key> chords,
 * and Alt+1..9 tab jumps) while ignoring keystrokes inside editable elements.
 */
export function useGlobalShortcuts({
  onToggleCommandPalette,
  onToggleShortcuts,
  onOpenNewInvoice,
  onOpenDailySummary,
  onSelectNav,
  onEscapeTopLayer,
}: UseGlobalShortcutsOptions): void {
  const pendingChordRef = useRef<boolean>(false);
  const chordTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearChord = () => {
      pendingChordRef.current = false;
      if (chordTimerRef.current !== null) {
        window.clearTimeout(chordTimerRef.current);
        chordTimerRef.current = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        clearChord();
        onToggleCommandPalette();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.altKey && !e.ctrlKey && !e.metaKey && !isEditable) {
        const altTarget = resolveAltNumberNav(e.key);
        if (altTarget) {
          e.preventDefault();
          clearChord();
          onSelectNav(altTarget);
          return;
        }
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        clearChord();
        onEscapeTopLayer();
        return;
      }

      if (isEditable) {
        clearChord();
        return;
      }

      if (pendingChordRef.current) {
        const chordTarget = resolveChordNav(e.key);
        clearChord();
        if (chordTarget) {
          e.preventDefault();
          onSelectNav(chordTarget);
          return;
        }
      }

      const lower = e.key.toLowerCase();
      if (lower === 'g') {
        pendingChordRef.current = true;
        if (chordTimerRef.current !== null) window.clearTimeout(chordTimerRef.current);
        chordTimerRef.current = window.setTimeout(clearChord, CHORD_TIMEOUT_MS);
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        onToggleShortcuts();
      } else if (lower === 'n') {
        e.preventDefault();
        onOpenNewInvoice();
      } else if (lower === 'p') {
        e.preventDefault();
        onSelectNav('pos');
      } else if (lower === 'd' && onOpenDailySummary) {
        e.preventDefault();
        onOpenDailySummary();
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

    const onBlur = () => clearChord();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      clearChord();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    onEscapeTopLayer,
    onOpenDailySummary,
    onOpenNewInvoice,
    onSelectNav,
    onToggleCommandPalette,
    onToggleShortcuts,
  ]);
}
