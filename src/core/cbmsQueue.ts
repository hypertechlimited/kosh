import type { CbmPayloadPreview } from './types';

export type CbmsDocType = 'INVOICE' | 'CREDIT_NOTE';

export interface CbmsQueueItem {
  docType: CbmsDocType;
  docNo: string;
  enqueuedAtIso: string;
  attempts: number;
  lastError?: string;
  payload: CbmPayloadPreview;
}

export type CbmsQueue = CbmsQueueItem[];

export const CBMS_QUEUE_KEY = 'kosh_cbms_queue_v1';

export const CBMS_MAX_ATTEMPTS = 5;

const DEFAULT_QUEUE_WORKSPACE_ID = 'default';

export interface CbmsQueueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Returns the storage key scoped to the given workspace so queued CBMS
 * documents from one company/branch never leak into another.
 * Keeps the legacy key for the default workspace for seamless upgrades.
 */
export function getCbmsQueueKey(workspaceId?: string): string {
  const clean = workspaceId?.trim();
  if (!clean || clean === DEFAULT_QUEUE_WORKSPACE_ID) {
    return CBMS_QUEUE_KEY;
  }
  return `${CBMS_QUEUE_KEY}:${clean}`;
}

/**
 * Maps a configured CBMS base URL to the official IRD dual endpoints
 * (`/api/bill` for sales invoices, `/api/billreturn` for credit notes).
 * If a caller already configured an explicit path (e.g. a custom proxy route),
 * that URL is returned unchanged.
 */
export function resolveCbmsEndpointUrl(configuredUrl: string, docType: CbmsDocType): string {
  const trimmed = configuredUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.endsWith('/api/bill') || trimmed.endsWith('/api/billreturn')) {
    const base = trimmed.replace(/\/api\/(bill|billreturn)$/, '');
    return `${base}${docType === 'CREDIT_NOTE' ? '/api/billreturn' : '/api/bill'}`;
  }
  try {
    const parsed = new URL(trimmed);
    const hasCustomPath = parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '/api';
    if (hasCustomPath) return trimmed;
    const basePath = parsed.pathname.replace(/\/+$/, '');
    parsed.pathname = `${basePath}${docType === 'CREDIT_NOTE' ? '/api/billreturn' : '/api/bill'}`.replace(/\/+/g, '/');
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function loadCbmsQueue(storage: CbmsQueueStorage, workspaceId?: string): CbmsQueue {
  const raw = storage.getItem(getCbmsQueueKey(workspaceId));
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CbmsQueueItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as CbmsQueueItem).docNo === 'string' &&
        ((item as CbmsQueueItem).docType === 'INVOICE' ||
          (item as CbmsQueueItem).docType === 'CREDIT_NOTE')
    );
  } catch {
    return [];
  }
}

export function saveCbmsQueue(storage: CbmsQueueStorage, queue: CbmsQueue, workspaceId?: string): void {
  const key = getCbmsQueueKey(workspaceId);
  if (queue.length === 0) {
    storage.removeItem(key);
    return;
  }
  storage.setItem(key, JSON.stringify(queue));
}

export function clearCbmsQueue(storage: CbmsQueueStorage, workspaceId?: string): void {
  storage.removeItem(getCbmsQueueKey(workspaceId));
}

export interface CbmsEnqueueResult {
  queue: CbmsQueue;
  enqueued: boolean;
  reason?: 'DUPLICATE';
}

export function enqueueCbmsDocument(
  queue: CbmsQueue,
  item: CbmsQueueItem
): CbmsEnqueueResult {
  const duplicate = queue.some(
    (existing) => existing.docType === item.docType && existing.docNo === item.docNo
  );
  if (duplicate) {
    return { queue, enqueued: false, reason: 'DUPLICATE' };
  }
  return { queue: [...queue, item], enqueued: true };
}

const PAN_PATTERN = /^\d{9}$/;
const CBMS_FY_PATTERN = /^\d{4}\.\d{3}$/;
const CBMS_DATE_PATTERN = /^\d{4}\.\d{2}\.\d{2}$/;
const BUYER_PAN_THRESHOLD_NPR = 10000;

export function validateCbmsPayload(payload: CbmPayloadPreview): string[] {
  const errors: string[] = [];

  if (!PAN_PATTERN.test(payload.seller_pan)) {
    errors.push('seller_pan must be a 9-digit PAN/VAT number.');
  }
  if (payload.buyer_pan && !PAN_PATTERN.test(payload.buyer_pan)) {
    errors.push('buyer_pan must be a 9-digit PAN/VAT number when present.');
  }
  if (!CBMS_FY_PATTERN.test(payload.fiscal_year)) {
    errors.push(`fiscal_year "${payload.fiscal_year}" must use the CBMS format 2083.084.`);
  }
  if (!CBMS_DATE_PATTERN.test(payload.invoice_date)) {
    errors.push(`invoice_date "${payload.invoice_date}" must use the CBMS BS format 2083.02.01.`);
  }
  if (!payload.invoice_number.trim()) {
    errors.push('invoice_number is required.');
  }

  const amountFields: Array<[string, number]> = [
    ['total_sales', payload.total_sales],
    ['taxable_sales_vat', payload.taxable_sales_vat],
    ['vat', payload.vat],
    ['tax_exempted_sales', payload.tax_exempted_sales],
  ];
  for (const [field, value] of amountFields) {
    if (!Number.isFinite(value)) {
      errors.push(`${field} must be a finite number.`);
    }
  }

  if (
    Number.isFinite(payload.total_sales) &&
    Number.isFinite(payload.taxable_sales_vat) &&
    Number.isFinite(payload.vat) &&
    Number.isFinite(payload.tax_exempted_sales) &&
    Math.abs(
      payload.total_sales - (payload.taxable_sales_vat + payload.vat + payload.tax_exempted_sales)
    ) > 0.01
  ) {
    errors.push('total_sales must equal taxable_sales_vat + vat + tax_exempted_sales (±0.01).');
  }

  if (
    Number.isFinite(payload.total_sales) &&
    Math.abs(payload.total_sales) > BUYER_PAN_THRESHOLD_NPR &&
    !payload.buyer_pan
  ) {
    errors.push('buyer_pan is required for bills above NPR 10,000.');
  }

  return errors;
}

export interface CbmsAck {
  docType: CbmsDocType;
  docNo: string;
  ackId: string;
  syncedAtIso: string;
}

export interface CbmsTransmitOutcome {
  ok: boolean;
  ackId?: string;
  error?: string;
}

export type CbmsTransmitter = (item: CbmsQueueItem) => Promise<CbmsTransmitOutcome>;

export interface CbmsTransmitReport {
  queue: CbmsQueue;
  acks: CbmsAck[];
  rejected: Array<{ docType: CbmsDocType; docNo: string; errors: string[] }>;
  exhausted: string[];
}

export async function transmitCbmsQueue(
  queue: CbmsQueue,
  transmit: CbmsTransmitter,
  options?: { syncedAtIso?: string; maxAttempts?: number }
): Promise<CbmsTransmitReport> {
  const nowIso = options?.syncedAtIso ?? new Date().toISOString();
  const maxAttempts = options?.maxAttempts ?? CBMS_MAX_ATTEMPTS;

  const acks: CbmsAck[] = [];
  const rejected: CbmsTransmitReport['rejected'] = [];
  const exhausted: string[] = [];
  const remaining: CbmsQueueItem[] = [];

  for (const item of queue) {
    if (item.attempts >= maxAttempts) {
      exhausted.push(`${item.docType}:${item.docNo}`);
      remaining.push(item);
      continue;
    }

    const errors = validateCbmsPayload(item.payload);
    if (errors.length > 0) {
      rejected.push({ docType: item.docType, docNo: item.docNo, errors });
      remaining.push({ ...item, lastError: errors.join(' ') });
      continue;
    }

    try {
      const outcome = await transmit(item);
      if (outcome.ok && outcome.ackId) {
        acks.push({
          docType: item.docType,
          docNo: item.docNo,
          ackId: outcome.ackId,
          syncedAtIso: nowIso,
        });
        continue;
      }
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: outcome.error ?? 'CBMS endpoint returned no acknowledgement.',
      });
    } catch (error) {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { queue: remaining, acks, rejected, exhausted };
}

export function manualFallbackSheet(queue: CbmsQueue): string {
  const lines: string[] = [
    'KOSH — CBMS MANUAL FALLBACK SHEET',
    'For entry on the IRD CBMS portal when automated transmission is unavailable.',
    `Queued documents: ${queue.length}`,
    '',
  ];
  for (const item of queue) {
    const p = item.payload;
    lines.push(`[${item.docType}] ${item.docNo}`);
    lines.push(`  seller_pan: ${p.seller_pan}`);
    lines.push(`  buyer_pan: ${p.buyer_pan || '(none)'}`);
    lines.push(`  buyer_name: ${p.buyer_name}`);
    lines.push(`  fiscal_year: ${p.fiscal_year}`);
    lines.push(`  invoice_number: ${p.invoice_number}`);
    lines.push(`  invoice_date: ${p.invoice_date}`);
    lines.push(`  total_sales: ${p.total_sales.toFixed(2)}`);
    lines.push(`  taxable_sales_vat: ${p.taxable_sales_vat.toFixed(2)}`);
    lines.push(`  vat: ${p.vat.toFixed(2)}`);
    lines.push(`  tax_exempted_sales: ${p.tax_exempted_sales.toFixed(2)}`);
    lines.push(`  queued_at: ${item.enqueuedAtIso}  attempts: ${item.attempts}`);
    if (item.lastError) {
      lines.push(`  last_error: ${item.lastError}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
