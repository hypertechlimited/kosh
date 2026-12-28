import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  discardOutboxItem,
  enqueueOutboxItem,
  flushOutboxQueue,
  loadOutboxQueue,
  requeueOutboxItem,
  saveOutboxQueue,
  summarizeOutbox,
  validateWebhookTargetUrl,
  type OutboxItem,
  type OutboxItemKind,
} from '../core/offlineOutbox';
import { validateCbmsEndpointUrl } from '../core/security';

export interface UseOfflineOutboxOptions {
  workspaceId: string;
  isOnline: boolean;
  onSyncTrigger?: () => Promise<void> | void;
}

export function useOfflineOutbox({
  workspaceId,
  isOnline,
  onSyncTrigger,
}: UseOfflineOutboxOptions) {
  const [queue, setQueue] = useState<OutboxItem[]>(() => {
    if (typeof window === 'undefined') return [];
    return loadOutboxQueue(window.localStorage, workspaceId);
  });
  const [flushing, setFlushing] = useState(false);
  const flushingRef = useRef(false);

  // Sync queue when switching workspace
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setQueue(loadOutboxQueue(window.localStorage, workspaceId));
  }, [workspaceId]);

  const persist = useCallback(
    (next: OutboxItem[]) => {
      setQueue(next);
      if (typeof window !== 'undefined') {
        try {
          saveOutboxQueue(window.localStorage, next, workspaceId);
        } catch {
          // Storage quota full: keep in memory so operator can review/discard
        }
      }
    },
    [workspaceId]
  );

  const enqueue = useCallback(
    (input: {
      idempotencyKey: string;
      kind: OutboxItemKind;
      label: string;
      targetUrl?: string;
      payload: unknown;
      maxAttempts?: number;
    }) => {
      const res = enqueueOutboxItem(queue, {
        ...input,
        workspaceId,
      });
      if (res.enqueued) {
        persist(res.queue);
      }
      return res;
    },
    [queue, workspaceId, persist]
  );

  const flush = useCallback(
    async (onlyItemId?: string): Promise<{ succeeded: number; failed: number }> => {
      if (!isOnline || flushingRef.current) return { succeeded: 0, failed: 0 };
      flushingRef.current = true;
      setFlushing(true);
      try {
        const result = await flushOutboxQueue(
          queue,
          async (item) => {
            if (item.kind === 'WEBHOOK_EVENT') {
              if (!item.targetUrl) return { ok: false, error: 'Missing webhook URL.' };
              const check = validateWebhookTargetUrl(item.targetUrl);
              if (!check.ok) return { ok: false, error: check.error };
              const res = await fetch(check.url, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Kosh-Idempotency-Key': item.idempotencyKey,
                },
                body: JSON.stringify(item.payload),
              });
              if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
              return { ok: true };
            }
            if (item.kind === 'SYNC_PUSH') {
              if (onSyncTrigger) {
                await onSyncTrigger();
                return { ok: true };
              }
              return { ok: false, error: 'Configure sync server endpoint first.' };
            }
            // CBMS items: validate URL if present, defer to manual CBMS sync handler
            if (item.targetUrl) {
              const check = validateCbmsEndpointUrl(item.targetUrl);
              if (!check.ok) return { ok: false, error: check.error };
            }
            if (onSyncTrigger) {
              await onSyncTrigger();
              return { ok: true };
            }
            return { ok: false, error: 'Endpoint not configured.' };
          },
          { onlyItemId }
        );
        persist(result.queue);
        return { succeeded: result.succeeded, failed: result.failed };
      } finally {
        flushingRef.current = false;
        setFlushing(false);
      }
    },
    [isOnline, queue, persist, onSyncTrigger]
  );

  const retryItem = useCallback(
    (itemId: string) => {
      const next = requeueOutboxItem(queue, itemId);
      persist(next);
    },
    [queue, persist]
  );

  const discardItem = useCallback(
    (itemId: string) => {
      const next = discardOutboxItem(queue, itemId);
      persist(next);
    },
    [queue, persist]
  );

  const clearSent = useCallback(() => {
    const next = queue.filter((i) => i.status !== 'SENT');
    persist(next);
  }, [queue, persist]);

  const summary = useMemo(() => summarizeOutbox(queue), [queue]);

  // Listen for browser reconnect to automatically retry due items
  useEffect(() => {
    if (!isOnline || summary.pending === 0) return;
    const handleReconnect = () => {
      void flush();
    };
    window.addEventListener('online', handleReconnect);
    return () => window.removeEventListener('online', handleReconnect);
  }, [isOnline, summary.pending, flush]);

  return {
    queue,
    summary,
    flushing,
    enqueue,
    flush,
    retryItem,
    discardItem,
    clearSent,
  };
}
