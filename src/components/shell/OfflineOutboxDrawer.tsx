import React, { useMemo, useState } from 'react';
import { RefreshCw, Trash2, Wifi, WifiOff } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { OutboxItem, OutboxItemKind } from '../../core/offlineOutbox';
import type { Language } from '../../core/types';
import { Button, EmptyState, Modal, SegmentedTabs, StatusLabel } from '../ui';

export interface OfflineOutboxDrawerProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  isOnline: boolean;
  queue: OutboxItem[];
  flushing: boolean;
  canManage: boolean;
  onFlushAll: () => void;
  onRetryItem: (itemId: string) => void;
  onDiscardItem: (itemId: string) => void;
  onClearSent: () => void;
}

type OutboxFilter = 'ALL' | 'CBMS' | 'SYNC' | 'WEBHOOK';

function kindMatchesFilter(kind: OutboxItemKind, filter: OutboxFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'CBMS') return kind === 'CBMS_INVOICE' || kind === 'CBMS_CREDIT_NOTE';
  if (filter === 'SYNC') return kind === 'SYNC_PUSH';
  return kind === 'WEBHOOK_EVENT';
}

function kindLabel(kind: OutboxItemKind, language: Language): string {
  switch (kind) {
    case 'CBMS_INVOICE':
      return tx(language, 'CBMS Invoice', 'CBMS बीजक');
    case 'CBMS_CREDIT_NOTE':
      return tx(language, 'CBMS Credit Note', 'CBMS क्रेडिट नोट');
    case 'SYNC_PUSH':
      return tx(language, 'Sync Push', 'सिङ्क पुश');
    case 'WEBHOOK_EVENT':
      return tx(language, 'Webhook', 'वेबहुक');
  }
}

export const OfflineOutboxDrawer: React.FC<OfflineOutboxDrawerProps> = ({
  open,
  onClose,
  language,
  isOnline,
  queue,
  flushing,
  canManage,
  onFlushAll,
  onRetryItem,
  onDiscardItem,
  onClearSent,
}) => {
  const [filter, setFilter] = useState<OutboxFilter>('ALL');

  const filtered = useMemo(
    () =>
      [...queue]
        .filter((i) => kindMatchesFilter(i.kind, filter))
        .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso)),
    [queue, filter]
  );

  const hasSent = useMemo(() => queue.some((i) => i.status === 'SENT'), [queue]);
  const dueCount = useMemo(
    () => queue.filter((i) => i.status === 'PENDING' || i.status === 'FAILED').length,
    [queue]
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, 'Offline Outbox Queue', 'अफलाइन आउटबक्स कतार')}
      size="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-hairline">
          <div className="flex items-center gap-2 text-ink-secondary">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-status-positive" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-status-caution" aria-hidden="true" />
            )}
            <span className="font-medium text-ink-primary">
              {isOnline ? tx(language, 'Online', 'अनलाइन') : tx(language, 'Offline', 'अफलाइन')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{dueCount} {tx(language, 'queued', 'बाँकी')}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasSent && canManage && (
              <Button size="sm" variant="secondary" onClick={onClearSent}>
                {tx(language, 'Clear Sent', 'पठाइएका हटाउनुहोस्')}
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={!isOnline || flushing || dueCount === 0 || !canManage}
              onClick={onFlushAll}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${flushing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {flushing
                ? tx(language, 'Flushing...', 'पठाउँदै...')
                : tx(language, 'Flush Due', 'सबै पठाउनुहोस्')}
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <SegmentedTabs<OutboxFilter>
            value={filter}
            onChange={setFilter}
            ariaLabel={tx(language, 'Outbox channel filter', 'आउटबक्स च्यानल छान्नुहोस्')}
            items={[
              { id: 'ALL', label: tx(language, 'All', 'सबै') },
              { id: 'CBMS', label: 'CBMS' },
              { id: 'SYNC', label: tx(language, 'Sync', 'सिङ्क') },
              { id: 'WEBHOOK', label: tx(language, 'Webhooks', 'वेबहुक') },
            ]}
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={tx(language, 'Outbox is clear', 'आउटबक्स खाली छ')}
            description={tx(
              language,
              'Queued CBMS posts, sync pushes, and webhooks appear here while offline.',
              'अफलाइन हुँदा CBMS, सिङ्क र वेबहुक अनुरोध यहाँ सुरक्षित रहन्छन्।'
            )}
          />
        ) : (
          <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg overflow-hidden">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-panel"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink-primary truncate">{item.label}</span>
                    <StatusLabel
                      tone={
                        item.status === 'SENT'
                          ? 'positive'
                          : item.status === 'DEAD_LETTER'
                            ? 'critical'
                            : item.status === 'FAILED'
                              ? 'caution'
                              : 'neutral'
                      }
                      showIcon={false}
                    >
                      {item.status}
                    </StatusLabel>
                  </div>
                  <p className="text-ink-muted font-mono tabular-nums">
                    {kindLabel(item.kind, language)} · {item.attempts}/{item.maxAttempts}{' '}
                    {tx(language, 'attempts', 'प्रयास')}
                  </p>
                  {item.targetUrl && (
                    <p className="text-ink-muted font-mono truncate max-w-md">{item.targetUrl}</p>
                  )}
                  {item.lastError && (
                    <p className="text-status-critical">{item.lastError}</p>
                  )}
                </div>

                {canManage && item.status !== 'SENT' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" variant="secondary" onClick={() => onRetryItem(item.id)}>
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      {tx(language, 'Retry', 'फेरि')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={tx(language, 'Discard outbox item', 'आउटबक्स वस्तु हटाउनुहोस्')}
                      onClick={() => onDiscardItem(item.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};
