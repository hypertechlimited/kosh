import { sha256Hex } from './hash';

export interface KoshQrItemHint {
  name: string;
  sku?: string;
  qty: number;
  unit?: string;
  rate: number;
  isVatExempt?: boolean;
}

export interface KoshQrPayload {
  v: 1 | 2;
  pan: string;
  seller: string;
  buyerPan?: string;
  bill: string;
  dateAd: string;
  dateBs?: string;
  docType?: 'INV' | 'CN' | 'DC' | 'GP';
  taxable: number;
  vat: number;
  total: number;
  exempt?: number;
  lineCount?: number;
  challanRef?: string;
  vehicleNo?: string;
  digest?: string;
  item?: KoshQrItemHint;
}

const PREFIX_V1 = 'KOSH-QR-V1';
const PREFIX_V2 = 'KOSH-QR-V2';
const DATE_AD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function enc(value: string): string {
  return encodeURIComponent(value);
}

function dec(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Deterministic 8-hex-character integrity digest over core invoice fields.
 * Detects accidental truncation or tampering of amounts, PAN, bill number, or date.
 */
export function computeKoshQrDigest(input: {
  pan: string;
  buyerPan?: string;
  bill: string;
  dateAd: string;
  taxable: number;
  vat: number;
  total: number;
  exempt?: number;
  docType?: string;
}): string {
  const canonical = [
    input.docType ?? 'INV',
    input.pan.trim(),
    (input.buyerPan ?? '').trim(),
    input.bill.trim(),
    input.dateAd.trim(),
    input.taxable.toFixed(2),
    input.vat.toFixed(2),
    (input.exempt ?? 0).toFixed(2),
    input.total.toFixed(2),
  ].join('|');
  return sha256Hex(canonical).slice(0, 8).toUpperCase();
}

export function buildKoshQrPayload(input: KoshQrPayload): string {
  const isV2 = input.v === 2;
  const parts = [
    isV2 ? PREFIX_V2 : PREFIX_V1,
    `P=${enc(input.pan)}`,
    `S=${enc(input.seller)}`,
    `B=${enc(input.bill)}`,
    `D=${input.dateAd}`,
    `T=${input.taxable.toFixed(2)}`,
    `V=${input.vat.toFixed(2)}`,
    `G=${input.total.toFixed(2)}`,
  ];

  if (isV2) {
    if (input.docType && input.docType !== 'INV') {
      parts.push(`K=${input.docType}`);
    }
    if (input.buyerPan?.trim()) {
      parts.push(`BP=${enc(input.buyerPan.trim())}`);
    }
    if (input.dateBs?.trim()) {
      parts.push(`BS=${enc(input.dateBs.trim())}`);
    }
    if (typeof input.lineCount === 'number' && input.lineCount > 0) {
      parts.push(`LC=${Math.floor(input.lineCount)}`);
    }
    if (input.challanRef?.trim()) {
      parts.push(`DC=${enc(input.challanRef.trim())}`);
    }
    if (input.vehicleNo?.trim()) {
      parts.push(`VH=${enc(input.vehicleNo.trim())}`);
    }
  }

  if (input.item) {
    parts.push(
      `I=${enc(input.item.name)}|${enc(input.item.sku ?? '')}|${input.item.qty}|${enc(
        input.item.unit ?? ''
      )}|${input.item.rate.toFixed(2)}|${input.item.isVatExempt ? 'E' : 'T'}`
    );
  }
  if (input.exempt !== undefined && input.exempt > 0.0001) {
    parts.push(`E=${input.exempt.toFixed(2)}`);
  }

  if (isV2) {
    const digest =
      input.digest?.trim().toUpperCase() ||
      computeKoshQrDigest({
        pan: input.pan,
        buyerPan: input.buyerPan,
        bill: input.bill,
        dateAd: input.dateAd,
        taxable: input.taxable,
        vat: input.vat,
        total: input.total,
        exempt: input.exempt,
        docType: input.docType,
      });
    parts.push(`H=${digest}`);
  }

  return parts.join(';');
}

export interface KoshQrVerificationResult {
  payload: KoshQrPayload;
  arithmeticOk: boolean;
  digestOk: boolean | null; // null for V1 payloads without digest
  summaryMessage: string;
}

export function verifyKoshQrPayload(raw: string): KoshQrVerificationResult | null {
  const payload = parseKoshQrPayload(raw);
  if (!payload) return null;

  const isDispatchDoc = payload.docType === 'DC' || payload.docType === 'GP';
  const expectedSum = payload.taxable + payload.vat + (payload.exempt ?? 0);
  const arithmeticOk = isDispatchDoc || Math.abs(expectedSum - payload.total) <= 0.01;

  if (payload.v === 2 && payload.digest) {
    const expectedDigest = computeKoshQrDigest({
      pan: payload.pan,
      buyerPan: payload.buyerPan,
      bill: payload.bill,
      dateAd: payload.dateAd,
      taxable: payload.taxable,
      vat: payload.vat,
      total: payload.total,
      exempt: payload.exempt,
      docType: payload.docType,
    });
    const digestOk = expectedDigest === payload.digest.toUpperCase();
    return {
      payload,
      arithmeticOk,
      digestOk,
      summaryMessage:
        arithmeticOk && digestOk
          ? `Verified Kosh QR (${payload.bill}) — integrity hash & amounts match.`
          : !digestOk
            ? `Integrity mismatch on ${payload.bill}: QR contents may be altered or truncated.`
            : `Amount mismatch on ${payload.bill}.`,
    };
  }

  return {
    payload,
    arithmeticOk,
    digestOk: null,
    summaryMessage: arithmeticOk
      ? `Valid Kosh QR v1 (${payload.bill}) — amounts verified.`
      : `Amount mismatch on ${payload.bill}.`,
  };
}

export function parseKoshQrPayload(raw: string): KoshQrPayload | null {
  if (!raw) return null;
  const isV1 = raw.startsWith(`${PREFIX_V1};`);
  const isV2 = raw.startsWith(`${PREFIX_V2};`);
  if (!isV1 && !isV2) return null;

  let pan = '';
  let seller = '';
  let buyerPan = '';
  let bill = '';
  let dateAd = '';
  let dateBs = '';
  let docType: KoshQrPayload['docType'] = 'INV';
  let taxable = NaN;
  let vat = NaN;
  let total = NaN;
  let exempt = NaN;
  let lineCount = NaN;
  let challanRef = '';
  let vehicleNo = '';
  let digest = '';
  let item: KoshQrItemHint | undefined;

  for (const field of raw.split(';').slice(1)) {
    const eq = field.indexOf('=');
    if (eq < 0) continue;
    const key = field.slice(0, eq);
    const value = field.slice(eq + 1);
    switch (key) {
      case 'P':
        pan = dec(value);
        break;
      case 'BP':
        buyerPan = dec(value);
        break;
      case 'S':
        seller = dec(value);
        break;
      case 'B':
        bill = dec(value);
        break;
      case 'D':
        dateAd = value;
        break;
      case 'BS':
        dateBs = dec(value);
        break;
      case 'K':
        if (value === 'INV' || value === 'CN' || value === 'DC' || value === 'GP') {
          docType = value;
        }
        break;
      case 'T':
        taxable = Number(value);
        break;
      case 'V':
        vat = Number(value);
        break;
      case 'G':
        total = Number(value);
        break;
      case 'E':
        exempt = Number(value);
        break;
      case 'LC':
        lineCount = Number(value);
        break;
      case 'DC':
        challanRef = dec(value);
        break;
      case 'VH':
        vehicleNo = dec(value);
        break;
      case 'H':
        digest = value.trim().toUpperCase();
        break;
      case 'I': {
        const seg = value.split('|');
        const qty = Number(seg[2]);
        const rate = Number(seg[4]);
        if (seg.length >= 6 && Number.isFinite(qty) && qty > 0 && Number.isFinite(rate)) {
          item = {
            name: dec(seg[0]),
            sku: dec(seg[1]) || undefined,
            qty,
            unit: dec(seg[3]) || undefined,
            rate,
            isVatExempt: seg[5] === 'E',
          };
        }
        break;
      }
    }
  }

  const isDispatchDoc = isV2 && (docType === 'DC' || docType === 'GP');
  if (
    !bill.trim() ||
    !DATE_AD_PATTERN.test(dateAd) ||
    !Number.isFinite(total) ||
    (isDispatchDoc ? total < 0 : total <= 0) ||
    (!Number.isNaN(taxable) && !Number.isFinite(taxable)) ||
    (!Number.isNaN(vat) && !Number.isFinite(vat)) ||
    (!Number.isNaN(exempt) && !Number.isFinite(exempt))
  ) {
    return null;
  }

  const safeTaxable = Number.isFinite(taxable) ? taxable : 0;
  const safeVat = Number.isFinite(vat) ? vat : 0;
  const safeExempt = Number.isFinite(exempt) ? exempt : 0;

  if (!isDispatchDoc && (Number.isFinite(taxable) || Number.isFinite(vat))) {
    const components = safeTaxable + safeVat + safeExempt;
    if (Math.abs(components - total) > 0.01) {
      return null;
    }
  }

  return {
    v: isV2 ? 2 : 1,
    pan,
    seller,
    ...(buyerPan ? { buyerPan } : {}),
    bill,
    dateAd,
    ...(dateBs ? { dateBs } : {}),
    ...(isV2 ? { docType } : {}),
    taxable: safeTaxable,
    vat: safeVat,
    total,
    exempt: Number.isFinite(exempt) ? exempt : undefined,
    ...(Number.isFinite(lineCount) && lineCount > 0 ? { lineCount: Math.floor(lineCount) } : {}),
    ...(challanRef ? { challanRef } : {}),
    ...(vehicleNo ? { vehicleNo } : {}),
    ...(digest ? { digest } : {}),
    item,
  };
}
