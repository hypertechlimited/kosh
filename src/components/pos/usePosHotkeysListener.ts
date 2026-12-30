import { useEffect } from 'react';
import { matchesPosHotkey } from '../../core/posHotkeys';
import type { PosHotkeyConfig, TaxInvoice } from '../../core/types';

export interface PosHotkeyListenerOptions {
  active: boolean;
  hotkeys: PosHotkeyConfig;
  quickTiles: Array<{ itemId: string; hotkeyIndex?: number | undefined; isOutOfStock: boolean }>;
  cartLength: number;
  hasBlockingOverlay: boolean;
  hasSearchQuery: boolean;
  onAddQuickTile: (itemId: string) => void;
  onFocusLookup: () => void;
  onCompleteBill: () => void;
  onSelectPaymentMode: (mode: TaxInvoice['paymentMode']) => void;
  onParkCart: () => void;
  onQtyStep: (delta: number) => void;
  onEscape: () => void;
}

export function usePosHotkeysListener(opts: PosHotkeyListenerOptions): void {
  useEffect(() => {
    if (!opts.active) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      );
      if (e.altKey && e.key >= '1' && e.key <= '9') {
        const hit = opts.quickTiles.find((t) => t.hotkeyIndex === Number(e.key) && !t.isOutOfStock);
        if (hit) {
          e.preventDefault();
          opts.onAddQuickTile(hit.itemId);
        }
        return;
      }
      if (matchesPosHotkey(e, opts.hotkeys.focusLookup) || (e.key === '/' && !inEditable)) {
        e.preventDefault();
        opts.onFocusLookup();
      } else if (
        (matchesPosHotkey(e, opts.hotkeys.completeBill) || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) &&
        opts.cartLength > 0 &&
        !opts.hasBlockingOverlay
      ) {
        e.preventDefault();
        opts.onCompleteBill();
      } else if (matchesPosHotkey(e, opts.hotkeys.tenderCash) && !inEditable) {
        e.preventDefault();
        opts.onSelectPaymentMode('CASH');
      } else if (matchesPosHotkey(e, opts.hotkeys.tenderBankQr) && !inEditable) {
        e.preventDefault();
        opts.onSelectPaymentMode('BANK_QR');
      } else if (matchesPosHotkey(e, opts.hotkeys.tenderUdharo) && !inEditable) {
        e.preventDefault();
        opts.onSelectPaymentMode('UDHARO_CREDIT');
      } else if (matchesPosHotkey(e, opts.hotkeys.tenderSplit) && !inEditable) {
        e.preventDefault();
        opts.onSelectPaymentMode('SPLIT');
      } else if (matchesPosHotkey(e, opts.hotkeys.parkCart) && opts.cartLength > 0 && !inEditable) {
        e.preventDefault();
        opts.onParkCart();
      } else if (!inEditable && opts.cartLength > 0 && matchesPosHotkey(e, opts.hotkeys.qtyIncrement)) {
        e.preventDefault();
        opts.onQtyStep(1);
      } else if (!inEditable && opts.cartLength > 0 && matchesPosHotkey(e, opts.hotkeys.qtyDecrement)) {
        e.preventDefault();
        opts.onQtyStep(-1);
      } else if (e.key === 'Escape') {
        opts.onEscape();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [opts]);
}
