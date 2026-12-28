import { toPaisa } from './money';
import { IMPORT_LIMITS, safeJsonParse } from './security';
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
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const hasCustomPath = parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '/api';
    if (hasCustomPath) return parsed.toString().replace(/\/+$/, '');
    const basePath = parsed.pathname.replace(/\/+$/, '');
    parsed.pathname = `${basePath}${docType === 'CREDIT_NOTE' ? '/api/billreturn' : '/api/bill'}`.replace(/\/+/g, '/');
    return parsed.toString();
  } catch {
    return '';
  }
}

export function loadCbmsQueue(storage: CbmsQueueStorage, workspaceId?: string): CbmsQueue {
  const raw = storage.getItem(getCbmsQueueKey(workspaceId));
  if (!raw) return [];
  try {
    const parsed = safeJsonParse<unknown>(raw, IMPORT_LIMITS.MAX_BACKUP_BYTES);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is CbmsQueueItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as CbmsQueueItem).docNo === 'string' &&
        (item as CbmsQueueItem).docNo.trim().length > 0 &&
        ((item as CbmsQueueItem).docType === 'INVOICE' ||
          (item as CbmsQueueItem).docType === 'CREDIT_NOTE') &&
        typeof (item as CbmsQueueItem).attempts === 'number' &&
        Number.isFinite((item as CbmsQueueItem).attempts) &&
        (item as CbmsQueueItem).attempts >= 0 &&
        typeof (item as CbmsQueueItem).payload === 'object' &&
        (item as CbmsQueueItem).payload !== null
    );
    const seen = new Set<string>();
    const deduped: CbmsQueue = [];
    for (const item of valid) {
      const key = `${item.docType}:${item.docNo}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(
        typeof item.lastError === 'string' && item.lastError.length > 500
          ? { ...item, lastError: item.lastError.slice(0, 500) }
          : item
      );
    }
    return deduped;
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
const CBMS_FY_DOT_PATTERN = /^\d{4}\.\d{3}$/;
const CBMS_FY_SLASH_PATTERN = /^\d{4}\/\d{3}$/;
const CBMS_DATE_PATTERN = /^\d{4}\.\d{2}\.\d{2}$/;
const BUYER_PAN_THRESHOLD_NPR = 10000;

export interface ValidateCbmsOptions {
  /** IRD CBMS wire format for fiscal_year: 'dot' (`2083.084`, default) or 'slash' (`2083/084`). */
  fiscalYearFormat?: 'dot' | 'slash';
  /** Include `excise` in total_sales bucket reconciliation when IRD endpoint expects excise inside gross sales. */
  includeExciseInTotal?: boolean;
}

export function validateCbmsPayload(
  payload: CbmPayloadPreview,
  options?: ValidateCbmsOptions
): string[] {
  const errors: string[] = [];
  const fyFormat = options?.fiscalYearFormat ?? 'dot';
  const fyPattern = fyFormat === 'slash' ? CBMS_FY_SLASH_PATTERN : CBMS_FY_DOT_PATTERN;
  const fyExample = fyFormat === 'slash' ? '2083/084' : '2083.084';

  if (!payload || typeof payload !== 'object') {
    return ['CBMS payload must be a non-null object.'];
  }
  if (typeof payload.seller_pan !== 'string' || !PAN_PATTERN.test(payload.seller_pan)) {
    errors.push('seller_pan must be a 9-digit PAN/VAT number.');
  }
  if (payload.buyer_pan && (typeof payload.buyer_pan !== 'string' || !PAN_PATTERN.test(payload.buyer_pan))) {
    errors.push('buyer_pan must be a 9-digit PAN/VAT number when present.');
  }
  if (typeof payload.fiscal_year !== 'string' || !fyPattern.test(payload.fiscal_year)) {
    errors.push(`fiscal_year "${String(payload.fiscal_year ?? '')}" must use the CBMS format ${fyExample}.`);
  }
  if (typeof payload.invoice_date !== 'string' || !CBMS_DATE_PATTERN.test(payload.invoice_date)) {
    errors.push(`invoice_date "${String(payload.invoice_date ?? '')}" must use the CBMS BS format 2083.02.01.`);
  }
  if (typeof payload.invoice_number !== 'string' || !payload.invoice_number.trim()) {
    errors.push('invoice_number is required.');
  }

  const amountFields: Array<[string, number]> = [
    ['total_sales', payload.total_sales],
    ['taxable_sales_vat', payload.taxable_sales_vat],
    ['vat', payload.vat],
    ['excisable_amount', payload.excisable_amount],
    ['excise', payload.excise],
    ['taxable_sales_hst', payload.taxable_sales_hst],
    ['hst', payload.hst],
    ['amount_for_esf', payload.amount_for_esf],
    ['esf', payload.esf],
    ['export_sales', payload.export_sales],
    ['tax_exempted_sales', payload.tax_exempted_sales],
  ];
  let allFinite = true;
  for (const [field, value] of amountFields) {
    if (!Number.isFinite(value)) {
      allFinite = false;
      errors.push(`${field} must be a finite number.`);
    }
  }

  if (allFinite) {
    const includeExcise = options?.includeExciseInTotal ?? false;
    const totalPaisa = toPaisa(payload.total_sales, 'total_sales');
    const bucketPaisa =
      toPaisa(payload.taxable_sales_vat, 'taxable_sales_vat') +
      toPaisa(payload.vat, 'vat') +
      toPaisa(payload.taxable_sales_hst, 'taxable_sales_hst') +
      toPaisa(payload.hst, 'hst') +
      toPaisa(payload.amount_for_esf, 'amount_for_esf') +
      toPaisa(payload.esf, 'esf') +
      toPaisa(payload.export_sales, 'export_sales') +
      toPaisa(payload.tax_exempted_sales, 'tax_exempted_sales') +
      (includeExcise ? toPaisa(payload.excise, 'excise') : 0);

    // Allow ±2 paisa tolerance only for rounding across split tax lines.
    if (Math.abs(totalPaisa - bucketPaisa) > 2) {
      errors.push(
        includeExcise
          ? 'total_sales must equal taxable_sales_vat + vat + taxable_sales_hst + hst + amount_for_esf + esf + export_sales + tax_exempted_sales + excise (±0.02).'
          : 'total_sales must equal taxable_sales_vat + vat + taxable_sales_hst + hst + amount_for_esf + esf + export_sales + tax_exempted_sales (±0.02).'
      );
    }

    if (payload.excise !== 0 && payload.excisable_amount === 0) {
      errors.push('excisable_amount must be non-zero when excise is charged.');
    }
    if (Math.abs(payload.total_sales) > BUYER_PAN_THRESHOLD_NPR && !payload.buyer_pan) {
      errors.push('buyer_pan is required for bills above NPR 10,000.');
    }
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
  options?: {
    syncedAtIso?: string;
    maxAttempts?: number;
    validateOptions?: ValidateCbmsOptions;
  }
): Promise<CbmsTransmitReport> {
  const nowIso = options?.syncedAtIso ?? new Date().toISOString();
  const maxAttempts = options?.maxAttempts ?? CBMS_MAX_ATTEMPTS;
  const validateOptions = options?.validateOptions;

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

    const errors = validateCbmsPayload(item.payload, validateOptions);
    if (errors.length > 0) {
      rejected.push({ docType: item.docType, docNo: item.docNo, errors });
      remaining.push({ ...item, lastError: errors.join(' ').slice(0, 500) });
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
        lastError: (outcome.error ?? 'CBMS endpoint returned no acknowledgement.').slice(0, 500),
      });
    } catch (error) {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: (error instanceof Error ? error.message : String(error)).slice(0, 500),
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
