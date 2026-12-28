import { IMPORT_LIMITS, safeJsonParse, validateCbmsEndpointUrl } from './security';

/**
 * Unified, workspace-scoped offline outbox queue for Hybrid ERP resilience.
 * Handles CBMS dispatches, encrypted workspace sync pushes, and signed outgoing
 * ERP webhooks with idempotency keys, exponential backoff, and dead-letter review.
 */

export type OutboxItemKind = 'CBMS_INVOICE' | 'CBMS_CREDIT_NOTE' | 'SYNC_PUSH' | 'WEBHOOK_EVENT';

export type OutboxItemStatus = 'PENDING' | 'FAILED' | 'DEAD_LETTER' | 'SENT';

export interface OutboxItem {
  id: string;
  idempotencyKey: string;
  workspaceId: string;
  kind: OutboxItemKind;
  label: string;
  targetUrl?: string;
  payload: unknown;
  status: OutboxItemStatus;
  attempts: number;
  maxAttempts: number;
  createdAtIso: string;
  updatedAtIso: string;
  nextRetryAtIso: string;
  lastError?: string;
}

export interface OutboxStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const OUTBOX_STORAGE_KEY_PREFIX = 'kosh_offline_outbox_v1';
export const OUTBOX_DEFAULT_MAX_ATTEMPTS = 5;
export const OUTBOX_MAX_ITEMS = 250;
const BASE_BACKOFF_MS = 15_000;
const MAX_BACKOFF_MS = 30 * 60_000;

export function getOutboxStorageKey(workspaceId?: string): string {
  const clean = workspaceId?.trim();
  if (!clean || clean === 'default') return OUTBOX_STORAGE_KEY_PREFIX;
  return `${OUTBOX_STORAGE_KEY_PREFIX}:${clean}`;
}

export function computeOutboxBackoffMs(attempts: number): number {
  const safe = Math.max(0, Math.min(attempts, 10));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** safe);
}

export function validateWebhookTargetUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const baseCheck = validateCbmsEndpointUrl(rawUrl);
  if (!baseCheck.ok) return baseCheck;
  try {
    const parsed = new URL(baseCheck.url);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return { ok: false, error: 'Webhook endpoints must use HTTPS (except localhost for testing).' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Invalid webhook URL.' };
  }
}

export function loadOutboxQueue(storage: OutboxStorage, workspaceId?: string): OutboxItem[] {
  const raw = storage.getItem(getOutboxStorageKey(workspaceId));
  if (!raw) return [];
  try {
    const parsed = safeJsonParse<unknown>(raw, IMPORT_LIMITS.MAX_BACKUP_BYTES);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OutboxItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as OutboxItem).id === 'string' &&
        typeof (item as OutboxItem).idempotencyKey === 'string' &&
        typeof (item as OutboxItem).kind === 'string' &&
        typeof (item as OutboxItem).status === 'string' &&
        typeof (item as OutboxItem).attempts === 'number' &&
        Number.isFinite((item as OutboxItem).attempts)
    );
  } catch {
    return [];
  }
}

export function saveOutboxQueue(storage: OutboxStorage, queue: OutboxItem[], workspaceId?: string): void {
  const key = getOutboxStorageKey(workspaceId);
  if (queue.length === 0) {
    storage.removeItem(key);
    return;
  }
  const bounded = queue.slice(-OUTBOX_MAX_ITEMS);
  storage.setItem(key, JSON.stringify(bounded));
}

export function enqueueOutboxItem(
  queue: OutboxItem[],
  input: {
    idempotencyKey: string;
    workspaceId?: string;
    kind: OutboxItemKind;
    label: string;
    targetUrl?: string;
    payload: unknown;
    maxAttempts?: number;
    nowIso?: string;
  }
): { queue: OutboxItem[]; item: OutboxItem | null; enqueued: boolean; reason?: 'DUPLICATE' | 'INVALID_URL' | 'CAPACITY' } {
  const workspaceId = input.workspaceId?.trim() || 'default';
  const key = input.idempotencyKey.trim();
  if (queue.some((q) => q.idempotencyKey === key && q.status !== 'SENT')) {
    return { queue, item: null, enqueued: false, reason: 'DUPLICATE' };
  }
  if (input.targetUrl) {
    const check = input.kind === 'WEBHOOK_EVENT'
      ? validateWebhookTargetUrl(input.targetUrl)
      : validateCbmsEndpointUrl(input.targetUrl);
    if (!check.ok) {
      return { queue, item: null, enqueued: false, reason: 'INVALID_URL' };
    }
  }
  const activeCount = queue.filter((q) => q.status !== 'SENT').length;
  if (activeCount >= OUTBOX_MAX_ITEMS) {
    return { queue, item: null, enqueued: false, reason: 'CAPACITY' };
  }

  const nowIso = input.nowIso ?? new Date().toISOString();
  const item: OutboxItem = {
    id: `obx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    idempotencyKey: key,
    workspaceId,
    kind: input.kind,
    label: input.label.trim().slice(0, 120),
    ...(input.targetUrl ? { targetUrl: input.targetUrl.trim() } : {}),
    payload: input.payload,
    status: 'PENDING',
    attempts: 0,
    maxAttempts: Math.max(1, Math.min(10, input.maxAttempts ?? OUTBOX_DEFAULT_MAX_ATTEMPTS)),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    nextRetryAtIso: nowIso,
  };
  return { queue: [...queue, item], item, enqueued: true };
}

export function markOutboxAttemptResult(
  queue: OutboxItem[],
  itemId: string,
  result: { ok: true; nowIso?: string } | { ok: false; error: string; nowIso?: string }
): OutboxItem[] {
  const nowIso = result.nowIso ?? new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    if (result.ok) {
      return {
        ...item,
        status: 'SENT' as const,
        attempts: item.attempts + 1,
        updatedAtIso: nowIso,
        lastError: undefined,
      };
    }
    const nextAttempts = item.attempts + 1;
    const dead = nextAttempts >= item.maxAttempts;
    const nextRetryAtIso = new Date(nowMs + computeOutboxBackoffMs(nextAttempts)).toISOString();
    return {
      ...item,
      status: dead ? ('DEAD_LETTER' as const) : ('FAILED' as const),
      attempts: nextAttempts,
      updatedAtIso: nowIso,
      nextRetryAtIso,
      lastError: result.error.trim().slice(0, 240) || 'Network error',
    };
  });
}

export function requeueOutboxItem(queue: OutboxItem[], itemId: string, nowIso = new Date().toISOString()): OutboxItem[] {
  return queue.map((item) =>
    item.id === itemId && item.status !== 'SENT'
      ? { ...item, status: 'PENDING' as const, nextRetryAtIso: nowIso, updatedAtIso: nowIso, lastError: undefined }
      : item
  );
}

export function discardOutboxItem(queue: OutboxItem[], itemId: string): OutboxItem[] {
  return queue.filter((item) => item.id !== itemId);
}

export function getOutboxDueItems(queue: OutboxItem[], nowIso = new Date().toISOString()): OutboxItem[] {
  const nowMs = Date.parse(nowIso) || Date.now();
  return queue.filter((item) => {
    if (item.status === 'SENT' || item.status === 'DEAD_LETTER') return false;
    const dueMs = Date.parse(item.nextRetryAtIso);
    return !Number.isFinite(dueMs) || dueMs <= nowMs;
  });
}

export function summarizeOutbox(queue: OutboxItem[]): {
  totalActive: number;
  pending: number;
  failed: number;
  deadLetter: number;
  sent: number;
} {
  let pending = 0;
  let failed = 0;
  let deadLetter = 0;
  let sent = 0;
  for (const item of queue) {
    if (item.status === 'PENDING') pending += 1;
    else if (item.status === 'FAILED') failed += 1;
    else if (item.status === 'DEAD_LETTER') deadLetter += 1;
    else if (item.status === 'SENT') sent += 1;
  }
  return {
    totalActive: pending + failed + deadLetter,
    pending,
    failed,
    deadLetter,
    sent,
  };
}

/**
 * Pure dispatcher helper that executes due outbox items sequentially using the
 * supplied transport callback so browser UI and unit tests share identical logic.
 */
export async function flushOutboxQueue(
  queue: OutboxItem[],
  transport: (item: OutboxItem) => Promise<{ ok: true } | { ok: false; error: string }>,
  options?: { nowIso?: string; onlyItemId?: string }
): Promise<{ queue: OutboxItem[]; succeeded: number; failed: number }> {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const candidates = options?.onlyItemId
    ? queue.filter((i) => i.id === options.onlyItemId && i.status !== 'SENT')
    : getOutboxDueItems(queue, nowIso);

  let nextQueue = queue;
  let succeeded = 0;
  let failed = 0;

  for (const candidate of candidates) {
    try {
      const res = await transport(candidate);
      if (res.ok) {
        succeeded += 1;
        nextQueue = markOutboxAttemptResult(nextQueue, candidate.id, { ok: true, nowIso });
      } else {
        failed += 1;
        nextQueue = markOutboxAttemptResult(nextQueue, candidate.id, { ok: false, error: res.error, nowIso });
      }
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : 'Unexpected transport failure';
      nextQueue = markOutboxAttemptResult(nextQueue, candidate.id, { ok: false, error: msg, nowIso });
    }
  }

  return { queue: nextQueue, succeeded, failed };
}
