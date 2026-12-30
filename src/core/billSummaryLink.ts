/**
 * Pure-TypeScript, offline cryptographic bill summary link generator & verifier.
 *
 * Produces tamper-evident URL payloads (`#bill=<base64url>` / `?bill=<base64url>`)
 * that customers or auditors can open offline in any browser running Kosh to
 * verify seller PAN, invoice totals, tax breakdown, and top item lines.
 */

import { sha256Hex } from './hash';
import type { CompanyProfile, TaxInvoice } from './types';

export interface BillSummaryLineSnapshot {
  n: string; // description
  q: number; // quantity
  u: string; // unit
  r: number; // unitPrice
  t: number; // lineTotal
}

export interface BillSummaryPayload {
  v: 1;
  billNo: string;
  dateAd: string;
  dateBs: string;
  sellerName: string;
  sellerPan: string;
  sellerPhone?: string;
  customerName: string;
  customerPan?: string;
  taxable: number;
  vat: number;
  exempt: number;
  total: number;
  paymentMode: TaxInvoice['paymentMode'];
  lines: BillSummaryLineSnapshot[];
  moreLinesCount?: number;
  digest: string;
}

function encodeBase64Url(utf8Text: string): string {
  const bytes = new TextEncoder().encode(utf8Text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i] ?? 0);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(token: string): string | null {
  try {
    const padLen = (4 - (token.length % 4)) % 4;
    const b64 = `${token.replace(/-/g, '+').replace(/_/g, '/')}${'='.repeat(padLen)}`;
    let bytes: Uint8Array;
    if (typeof atob === 'function') {
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
    } else {
      bytes = new Uint8Array(Buffer.from(b64, 'base64'));
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function computeBillSummaryDigest(input: {
  billNo: string;
  dateAd: string;
  sellerPan: string;
  customerName: string;
  taxable: number;
  vat: number;
  exempt: number;
  total: number;
  paymentMode: string;
}): string {
  const canonical = [
    'KOSH-BILL-V1',
    input.billNo.trim(),
    input.dateAd.trim(),
    input.sellerPan.trim(),
    input.customerName.trim(),
    input.taxable.toFixed(2),
    input.vat.toFixed(2),
    input.exempt.toFixed(2),
    input.total.toFixed(2),
    input.paymentMode,
  ].join('|');
  return sha256Hex(canonical).slice(0, 12).toUpperCase();
}

export function encodeSignedBillSummaryToken(
  company: Pick<CompanyProfile, 'legalName' | 'tradeName' | 'panVatNo' | 'phone'>,
  invoice: TaxInvoice
): string {
  const sellerName = (company.tradeName || company.legalName || 'Kosh Business').trim();
  const sellerPan = (company.panVatNo || '').trim();
  const maxLines = 10;
  const lineSnapshots: BillSummaryLineSnapshot[] = invoice.lines.slice(0, maxLines).map((l) => ({
    n: l.description.slice(0, 48),
    q: l.quantity,
    u: l.unit.slice(0, 12),
    r: Number(l.unitPrice.toFixed(2)),
    t: Number(l.lineTotal.toFixed(2)),
  }));
  const moreLinesCount = Math.max(0, invoice.lines.length - maxLines);

  const digest = computeBillSummaryDigest({
    billNo: invoice.billNo,
    dateAd: invoice.dateAd,
    sellerPan,
    customerName: invoice.customerName,
    taxable: invoice.taxableAmount,
    vat: invoice.vatAmount,
    exempt: invoice.nonTaxableAmount,
    total: invoice.totalAmount,
    paymentMode: invoice.paymentMode,
  });

  const payload: BillSummaryPayload = {
    v: 1,
    billNo: invoice.billNo,
    dateAd: invoice.dateAd,
    dateBs: invoice.dateBs,
    sellerName,
    sellerPan,
    ...(company.phone?.trim() ? { sellerPhone: company.phone.trim() } : {}),
    customerName: invoice.customerName,
    ...(invoice.customerPan?.trim() ? { customerPan: invoice.customerPan.trim() } : {}),
    taxable: Number(invoice.taxableAmount.toFixed(2)),
    vat: Number(invoice.vatAmount.toFixed(2)),
    exempt: Number(invoice.nonTaxableAmount.toFixed(2)),
    total: Number(invoice.totalAmount.toFixed(2)),
    paymentMode: invoice.paymentMode,
    lines: lineSnapshots,
    ...(moreLinesCount > 0 ? { moreLinesCount } : {}),
    digest,
  };

  return encodeBase64Url(JSON.stringify(payload));
}

export function buildSignedBillSummaryUrl(
  company: Pick<CompanyProfile, 'legalName' | 'tradeName' | 'panVatNo' | 'phone'>,
  invoice: TaxInvoice,
  baseUrl?: string
): string {
  const token = encodeSignedBillSummaryToken(company, invoice);
  const originBase =
    baseUrl?.replace(/#.*$/, '').replace(/\?.*$/, '') ||
    (typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://kosh.local/');
  return `${originBase}#bill=${token}`;
}

export interface BillSummaryVerificationResult {
  valid: boolean;
  digestValid: boolean;
  payload?: BillSummaryPayload;
  error?: string;
}

export function decodeAndVerifyBillSummaryToken(rawTokenOrUrl: string): BillSummaryVerificationResult {
  let token = rawTokenOrUrl.trim();
  const hashIdx = token.indexOf('#bill=');
  if (hashIdx !== -1) {
    token = token.slice(hashIdx + 6);
  } else {
    const qIdx = token.indexOf('bill=');
    if (qIdx !== -1) {
      token = token.slice(qIdx + 5).split('&')[0] ?? '';
    }
  }
  if (!token) {
    return { valid: false, digestValid: false, error: 'Missing bill summary token.' };
  }

  const jsonStr = decodeBase64Url(token);
  if (!jsonStr) {
    return { valid: false, digestValid: false, error: 'Corrupted or unreadable bill summary encoding.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return { valid: false, digestValid: false, error: 'Malformed bill summary JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, digestValid: false, error: 'Invalid bill summary structure.' };
  }

  const p = parsed as Partial<BillSummaryPayload>;
  if (
    p.v !== 1 ||
    typeof p.billNo !== 'string' ||
    typeof p.dateAd !== 'string' ||
    typeof p.sellerPan !== 'string' ||
    typeof p.customerName !== 'string' ||
    typeof p.taxable !== 'number' ||
    typeof p.vat !== 'number' ||
    typeof p.exempt !== 'number' ||
    typeof p.total !== 'number' ||
    typeof p.digest !== 'string' ||
    !Array.isArray(p.lines)
  ) {
    return { valid: false, digestValid: false, error: 'Incomplete bill summary fields.' };
  }

  const expectedDigest = computeBillSummaryDigest({
    billNo: p.billNo,
    dateAd: p.dateAd,
    sellerPan: p.sellerPan,
    customerName: p.customerName,
    taxable: p.taxable,
    vat: p.vat,
    exempt: p.exempt,
    total: p.total,
    paymentMode: String(p.paymentMode ?? ''),
  });

  const digestValid = expectedDigest === p.digest.trim().toUpperCase();
  const payload = p as BillSummaryPayload;
  return {
    valid: digestValid,
    digestValid,
    payload,
    ...(!digestValid
      ? { error: `Tamper warning: integrity digest mismatch for ${payload.billNo}.` }
      : {}),
  };
}

export function extractBillSummaryTokenFromLocation(hash: string, search: string): string | null {
  if (hash.startsWith('#bill=')) {
    const val = hash.slice(6).trim();
    return val || null;
  }
  const params = new URLSearchParams(search);
  const qVal = params.get('bill')?.trim();
  return qVal || null;
}
