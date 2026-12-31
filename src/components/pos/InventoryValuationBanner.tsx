import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { computeInventoryValuation } from '../../core/inventoryEngine';
import type { Language } from '../../core/types';
import { Button } from '../ui';

type InventoryValuationResult = ReturnType<typeof computeInventoryValuation>;

interface InventoryValuationBannerProps {
  language: Language;
  valuation: InventoryValuationResult;
  hideCostForRole: boolean;
  onOpenStockAdjustment: () => void;
}

export const InventoryValuationBanner: React.FC<InventoryValuationBannerProps> = ({
  language,
  valuation,
  hideCostForRole,
  onOpenStockAdjustment,
}) => (
  <>
    <section
      className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      aria-label={tx(language, 'Inventory valuation metrics', 'मौज्दात मूल्याङ्कन विवरण')}
    >
      <div className="bg-surface-panel border border-border-hairline rounded-lg p-4">
        <p className="text-xs font-medium text-ink-muted">
          {tx(language, 'Inventory Asset Value (GL 1300)', 'मौज्दात सम्पत्ति मूल्य (GL 1300)')}
        </p>
        <p className="mt-1.5 text-xl font-semibold text-ink-primary font-mono tabular-nums">
          {hideCostForRole
            ? tx(language, 'Restricted (Policy)', 'सीमित (नियम)')
            : formatNpr(valuation.totalAssetValue, true, language)}
        </p>
      </div>
      <div className="bg-surface-panel border border-border-hairline rounded-lg p-4">
        <p className="text-xs font-medium text-ink-muted">
          {tx(language, 'Active SKUs & Base Units', 'सक्रिय SKU र एकाइ')}
        </p>
        <p className="mt-1.5 text-xl font-semibold text-ink-primary font-mono tabular-nums">
          {valuation.skuCount} {tx(language, 'SKUs', 'SKU')} · {valuation.totalUnits} {tx(language, 'units', 'एकाइ')}
        </p>
      </div>
      <div className="bg-surface-panel border border-border-hairline rounded-lg p-4">
        <p className="text-xs font-medium text-ink-muted">
          {tx(language, 'Reorder & FEFO Alerts', 'रिअर्डर र म्याद (FEFO) सूचना')}
        </p>
        <p
          className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
            valuation.lowStockItems.length + valuation.expiredBatches.length > 0
              ? 'text-status-caution'
              : 'text-status-positive'
          }`}
        >
          {valuation.lowStockItems.length} {tx(language, 'low', 'कम')} ·{' '}
          {valuation.expiringSoonBatches.length + valuation.expiredBatches.length} FEFO
        </p>
      </div>
    </section>

    {(valuation.expiredBatches.length > 0 || valuation.expiringSoonBatches.length > 0) && (
      <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/35 border border-status-caution-border/60 rounded-md text-xs text-status-caution flex flex-wrap items-center justify-between gap-2">
        <span>
          {tx(language, 'FEFO Batch Watch:', 'FEFO ब्याच निगरानी:')}{' '}
          {valuation.expiredBatches.length > 0
            ? tx(
                language,
                `${valuation.expiredBatches.length} expired batch(es) blocked from sale. `,
                `${valuation.expiredBatches.length} म्याद सकिएको ब्याच बिक्रीबाट रोकिएको छ। `
              )
            : ''}
          {valuation.expiringSoonBatches.length > 0
            ? tx(
                language,
                `${valuation.expiringSoonBatches.length} lot(s) expiring within 30 days (${valuation.expiringSoonBatches
                  .map((b) => `${b.item.sku} ${b.batch.batchNo} · ${b.batch.expiryDateAd}`)
                  .join(', ')}).`,
                `${valuation.expiringSoonBatches.length} ब्याच ३० दिनभित्र म्याद सकिँदैछ (${valuation.expiringSoonBatches
                  .map((b) => `${b.item.sku} ${b.batch.batchNo} · ${b.batch.expiryDateAd}`)
                  .join(', ')})।`
              )
            : ''}
        </span>
        <Button
          size="xs"
          variant="ghost"
          onClick={onOpenStockAdjustment}
          className="text-amber-950 dark:text-amber-200 underline underline-offset-2"
        >
          {tx(language, 'Adjust / Write Off', 'मिलान / घटाउनुहोस्')}
        </Button>
      </div>
    )}
  </>
);
