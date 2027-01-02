/**
 * Thin, Nepal-resident tripartite CBMS relay adapter.
 * Layers cleanly onto Kosh's idempotent offline-first outbox so offline operation
 * remains the default while enterprises crossing NPR 20 Cr annual turnover can
 * dispatch real-time sales invoices & credit notes through a Nepal-resident HTTPS relay.
 */
import { CBMS_EARLY_WARNING_NPR, CBMS_TURNOVER_THRESHOLD_NPR } from './dueToday';
import { fromPaisa, toPaisa } from './money';
import { validateSyncServerUrl } from './serverSync';
import type { CreditNote, TaxInvoice } from './types';

export type CbmsObligationTier = 'OPTIONAL_OFFLINE' | 'EARLY_WARNING_WATCH' | 'MANDATORY_REALTIME';

export interface CbmsObligationAssessment {
  readonly annualTurnoverNpr: number;
  readonly tier: CbmsObligationTier;
  readonly thresholdNpr: number;
  readonly watchThresholdNpr: number;
  readonly utilizationPercent: number;
}

/**
 * Classifies a taxpayer's FY 2082/83 real-time CBMS obligation against NPR 10 Cr / 20 Cr thresholds.
 */
export function evaluateCbmsObligation(annualTurnoverNpr: number): CbmsObligationAssessment {
  const safe = Number.isFinite(annualTurnoverNpr) && annualTurnoverNpr > 0 ? annualTurnoverNpr : 0;
  const tier: CbmsObligationTier =
    safe >= CBMS_TURNOVER_THRESHOLD_NPR
      ? 'MANDATORY_REALTIME'
      : safe >= CBMS_EARLY_WARNING_NPR
        ? 'EARLY_WARNING_WATCH'
        : 'OPTIONAL_OFFLINE';
  return {
    annualTurnoverNpr: fromPaisa(toPaisa(safe, 'Annual turnover')),
    tier,
    thresholdNpr: CBMS_TURNOVER_THRESHOLD_NPR,
    watchThresholdNpr: CBMS_EARLY_WARNING_NPR,
    utilizationPercent: Math.round((safe / CBMS_TURNOVER_THRESHOLD_NPR) * 1000) / 10,
  };
}

export interface CbmsRelayPayload {
  readonly idempotencyKey: string;
  readonly documentKind: 'SALES_INVOICE' | 'CREDIT_NOTE';
  readonly seller_pan: string;
  readonly buyer_pan: string;
  readonly buyer_name: string;
  readonly fiscal_year: string;
  readonly invoice_number: string;
  readonly invoice_date: string;
  readonly total_sales: number;
  readonly taxable_sales_vat: number;
  readonly vat: number;
  readonly excisable_amount: number;
  readonly export_sales: number;
  readonly tax_exempted_sales: number;
  readonly isrealtime: true;
  readonly ref_invoice_number?: string;
}

export function buildCbmsIdempotencyKey(
  sellerPan: string,
  fiscalYear: string,
  documentKind: 'SALES_INVOICE' | 'CREDIT_NOTE',
  documentNo: string
): string {
  const clean = (s: string) => s.trim().replace(/[^a-zA-Z0-9/_-]/g, '');
  return `cbms:${clean(sellerPan)}:${clean(fiscalYear)}:${documentKind}:${clean(documentNo)}`;
}

export function buildCbmsInvoiceRelayPayload(
  sellerPan: string,
  invoice: Pick<
    TaxInvoice,
    | 'fiscalYear'
    | 'billNo'
    | 'dateBs'
    | 'customerName'
    | 'customerPan'
    | 'taxableAmount'
    | 'nonTaxableAmount'
    | 'vatAmount'
    | 'totalAmount'
  >
): CbmsRelayPayload {
  const totalSales = fromPaisa(toPaisa(invoice.totalAmount, 'CBMS total'));
  const taxable = fromPaisa(toPaisa(invoice.taxableAmount, 'CBMS taxable'));
  const vat = fromPaisa(toPaisa(invoice.vatAmount, 'CBMS VAT'));
  const exempt = fromPaisa(toPaisa(invoice.nonTaxableAmount, 'CBMS exempt'));
  return {
    idempotencyKey: buildCbmsIdempotencyKey(sellerPan, invoice.fiscalYear, 'SALES_INVOICE', invoice.billNo),
    documentKind: 'SALES_INVOICE',
    seller_pan: sellerPan.trim(),
    buyer_pan: (invoice.customerPan ?? '').trim(),
    buyer_name: invoice.customerName.trim(),
    fiscal_year: invoice.fiscalYear.trim(),
    invoice_number: invoice.billNo.trim(),
    invoice_date: invoice.dateBs.trim(),
    total_sales: totalSales,
    taxable_sales_vat: taxable,
    vat,
    excisable_amount: 0,
    export_sales: 0,
    tax_exempted_sales: exempt,
    isrealtime: true,
  };
}

export function buildCbmsCreditNoteRelayPayload(
  sellerPan: string,
  note: Pick<
    CreditNote,
    | 'fiscalYear'
    | 'creditNoteNo'
    | 'originalBillNo'
    | 'dateBs'
    | 'customerName'
    | 'customerPan'
    | 'taxableAmount'
    | 'nonTaxableAmount'
    | 'vatAmount'
    | 'totalAmount'
  >
): CbmsRelayPayload {
  return {
    idempotencyKey: buildCbmsIdempotencyKey(
      sellerPan,
      note.fiscalYear,
      'CREDIT_NOTE',
      note.creditNoteNo
    ),
    documentKind: 'CREDIT_NOTE',
    seller_pan: sellerPan.trim(),
    buyer_pan: (note.customerPan ?? '').trim(),
    buyer_name: note.customerName.trim(),
    fiscal_year: note.fiscalYear.trim(),
    invoice_number: note.creditNoteNo.trim(),
    ref_invoice_number: note.originalBillNo.trim(),
    invoice_date: note.dateBs.trim(),
    total_sales: fromPaisa(toPaisa(note.totalAmount, 'CBMS CN total')),
    taxable_sales_vat: fromPaisa(toPaisa(note.taxableAmount, 'CBMS CN taxable')),
    vat: fromPaisa(toPaisa(note.vatAmount, 'CBMS CN VAT')),
    excisable_amount: 0,
    export_sales: 0,
    tax_exempted_sales: fromPaisa(toPaisa(note.nonTaxableAmount, 'CBMS CN exempt')),
    isrealtime: true,
  };
}

export type CbmsRelayOutcome =
  | { readonly status: 'SYNCED'; readonly httpStatus: number; readonly relayReceiptId?: string }
  | { readonly status: 'DUPLICATE_ACCEPTED'; readonly httpStatus: number; readonly message: string }
  | { readonly status: 'RETRYABLE_ERROR'; readonly httpStatus: number; readonly message: string }
  | { readonly status: 'FATAL_VALIDATION_ERROR'; readonly httpStatus: number; readonly message: string };

export function classifyCbmsRelayResponse(httpStatus: number, rawBody: string): CbmsRelayOutcome {
  const body = rawBody.trim();
  const isDuplicate = /already exists|duplicate|101/i.test(body);
  if (httpStatus === 200 || httpStatus === 201) {
    if (isDuplicate) {
      return { status: 'DUPLICATE_ACCEPTED', httpStatus, message: body || 'Bill already accepted by CBMS.' };
    }
    return { status: 'SYNCED', httpStatus };
  }
  if (httpStatus === 409 && isDuplicate) {
    return { status: 'DUPLICATE_ACCEPTED', httpStatus, message: body || 'Duplicate idempotency key acknowledged.' };
  }
  if (httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) {
    return {
      status: 'RETRYABLE_ERROR',
      httpStatus,
      message: body || `CBMS relay temporarily unavailable (HTTP ${httpStatus}).`,
    };
  }
  return {
    status: 'FATAL_VALIDATION_ERROR',
    httpStatus,
    message: body || `CBMS relay rejected document (HTTP ${httpStatus}).`,
  };
}

export async function submitCbmsRelayEnvelope(params: {
  relayUrl: string;
  payload: CbmsRelayPayload;
  bearerToken?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<CbmsRelayOutcome> {
  const urlCheck = validateSyncServerUrl(params.relayUrl);
  if (!urlCheck.ok) {
    return { status: 'FATAL_VALIDATION_ERROR', httpStatus: 0, message: urlCheck.error };
  }
  const timeoutMs = params.timeoutMs ?? 12_000;
  const controller = typeof AbortController !== 'undefined' && timeoutMs > 0 ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': params.payload.idempotencyKey,
    };
    if (params.bearerToken?.trim()) {
      headers.Authorization = `Bearer ${params.bearerToken.trim()}`;
    }
    const resp = await (params.fetchImpl ?? fetch)(urlCheck.baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(params.payload),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const text = await resp.text();
    return classifyCbmsRelayResponse(resp.status, text);
  } catch (err) {
    return {
      status: 'RETRYABLE_ERROR',
      httpStatus: 0,
      message: err instanceof Error ? err.message : 'Network error contacting CBMS relay.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
