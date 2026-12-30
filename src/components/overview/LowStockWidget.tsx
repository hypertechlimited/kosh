import React, { useMemo } from 'react';
import { AlertTriangle, PackagePlus, ShoppingCart } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getLowStockReorderAlerts } from '../../core/lowStockReorder';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

interface LowStockWidgetProps {
  state: KoshLedgerState;
  language: Language;
  onReorderPo?: ((itemId: string, qty: number, supplierId?: string) => void) | undefined;
  onOpenInventoryAlerts: () => void;
}

export const LowStockWidget: React.FC<LowStockWidgetProps> = ({
  state,
  language,
  onReorderPo,
  onOpenInventoryAlerts,
}) => {
  const allAlerts = useMemo(() => getLowStockReorderAlerts(state), [state]);
  const visible = allAlerts.slice(0, 6);
  const outCount = allAlerts.filter((a) => a.severity === 'OUT_OF_STOCK').length;

  if (allAlerts.length === 0) return null;

  return (
    <section
      aria-label={tx(language, 'Low stock inventory warnings', 'न्यून स्टक चेतावनी')}
      className="bg-surface-panel border border-status-caution-border rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3 border-b border-border-hairline bg-status-caution-soft/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 text-status-caution shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink-primary">
            {tx(language, 'Low-Stock Warehouse Warning', 'न्यून स्टक गोदाम चेतावनी')}
          </h2>
          <StatusLabel tone={outCount > 0 ? 'critical' : 'caution'} pulse={outCount > 0}>
            {allAlerts.length} {tx(language, 'SKU(s)', 'सामान')}
          </StatusLabel>
          {outCount > 0 && (
            <span className="text-status-critical font-medium">
              {outCount} {tx(language, 'out of stock', 'सकिएको')}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenInventoryAlerts}
          className="text-xs font-medium text-ink-secondary hover:text-ink-primary whitespace-nowrap"
        >
          {tx(language, 'View all alerts', 'सबै हेर्नुहोस्')}
        </button>
      </div>

      <div className="divide-y divide-border-hairline">
        {visible.map((alert) => {
          const branchText = alert.branches
            .filter((b) => alert.branches.length > 1 || b.qty !== alert.stockQty)
            .map((b) => `${b.godownName}: ${b.qty}`)
            .join(' · ');
          return (
            <div
              key={alert.item.id}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink-primary truncate">{alert.item.name}</span>
                  <span className="font-mono text-ink-muted">{alert.item.sku}</span>
                  <StatusLabel
                    tone={alert.severity === 'OUT_OF_STOCK' ? 'critical' : 'caution'}
                    showIcon={false}
                  >
                    {alert.severity === 'OUT_OF_STOCK'
                      ? tx(language, 'Out', 'सकियो')
                      : tx(language, 'Low', 'कम')}
                  </StatusLabel>
                </div>
                <p className="text-ink-muted font-mono tabular-nums">
                  {tx(language, 'On hand', 'मौज्दात')}: {alert.stockQty} {alert.item.unit} ·{' '}
                  {tx(language, 'Min', 'न्यूनतम')}: {alert.reorderLevel} ·{' '}
                  {tx(language, 'Suggest PO', 'सुझाव PO')}: {alert.suggestedReorderQty} {alert.item.unit} (
                  {formatNpr(alert.estimatedOrderValue, false, language)})
                </p>
                {branchText && <p className="text-ink-muted truncate">{branchText}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {onReorderPo ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    onClick={() =>
                      onReorderPo(alert.item.id, alert.suggestedReorderQty, alert.lastSupplierId)
                    }
                  >
                    <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Reorder PO', 'PO अर्डर')}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    onClick={onOpenInventoryAlerts}
                  >
                    <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Restock', 'थप्नुहोस्')}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
