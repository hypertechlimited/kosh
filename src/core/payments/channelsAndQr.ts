import { assertFiniteAmount, roundPaisa } from '../doubleEntry';
import { validateBrandingImageDataUrl } from '../shareTemplates';
import type {
  Account,
  MerchantQrChannel,
  PaymentChannel,
  PaymentVerificationStatus,
} from '../types';

export interface PaymentChannelMeta {
  code: PaymentChannel;
  labelEn: string;
  labelNe: string;
  settlementAccountCode: '1010' | '1020' | '1150';
  supportsQr: boolean;
  supportsReference: boolean;
  referencePlaceholder: string;
}

export const PAYMENT_CHANNELS: readonly PaymentChannelMeta[] = [
  {
    code: 'FONEPAY_QR',
    labelEn: 'Fonepay QR',
    labelNe: 'फोनपे QR',
    settlementAccountCode: '1020',
    supportsQr: true,
    supportsReference: true,
    referencePlaceholder: 'PRN / Trace ID',
  },
  {
    code: 'ESEWA',
    labelEn: 'eSewa',
    labelNe: 'इसेवा',
    settlementAccountCode: '1020',
    supportsQr: true,
    supportsReference: true,
    referencePlaceholder: 'eSewa Txn ID',
  },
  {
    code: 'KHALTI',
    labelEn: 'Khalti',
    labelNe: 'खल्ती',
    settlementAccountCode: '1020',
    supportsQr: true,
    supportsReference: true,
    referencePlaceholder: 'Khalti pidx / Ref',
  },
  {
    code: 'IME_PAY',
    labelEn: 'IME Pay',
    labelNe: 'आइएमई पे',
    settlementAccountCode: '1020',
    supportsQr: true,
    supportsReference: true,
    referencePlaceholder: 'IME Ref ID',
  },
  {
    code: 'CONNECTIPS',
    labelEn: 'connectIPS',
    labelNe: 'कनेक्ट आईपीएस',
    settlementAccountCode: '1020',
    supportsQr: true,
    supportsReference: true,
    referencePlaceholder: 'cIPS Txn ID',
  },
  {
    code: 'CARD_POS',
    labelEn: 'Card / POS Terminal',
    labelNe: 'कार्ड / POS',
    settlementAccountCode: '1020',
    supportsQr: false,
    supportsReference: true,
    referencePlaceholder: 'Approval / Last-4',
  },
  {
    code: 'BANK_TRANSFER',
    labelEn: 'Bank Transfer / IPS',
    labelNe: 'बैंक ट्रान्सफर',
    settlementAccountCode: '1020',
    supportsQr: true,
    supportsReference: true,
    referencePlaceholder: 'UTR / Voucher No',
  },
  {
    code: 'CASH',
    labelEn: 'Cash',
    labelNe: 'नगद',
    settlementAccountCode: '1010',
    supportsQr: false,
    supportsReference: false,
    referencePlaceholder: '',
  },
  {
    code: 'CHEQUE',
    labelEn: 'Cheque / PDC',
    labelNe: 'चेक / PDC',
    settlementAccountCode: '1150',
    supportsQr: false,
    supportsReference: true,
    referencePlaceholder: 'Cheque No',
  },
];

export const MERCHANT_QR_CHANNELS: readonly MerchantQrChannel[] = [
  'FONEPAY_QR',
  'ESEWA',
  'KHALTI',
  'IME_PAY',
  'CONNECTIPS',
  'BANK_TRANSFER',
];

export function getPaymentChannelMeta(code: PaymentChannel): PaymentChannelMeta {
  return PAYMENT_CHANNELS.find((c) => c.code === code) ?? PAYMENT_CHANNELS[0];
}

export function isDigitalWalletQrChannel(code?: PaymentChannel): boolean {
  return (
    code === 'FONEPAY_QR' ||
    code === 'ESEWA' ||
    code === 'KHALTI' ||
    code === 'IME_PAY' ||
    code === 'CONNECTIPS' ||
    code === 'CARD_POS'
  );
}

export function getVerificationStatusLabel(
  status: PaymentVerificationStatus | undefined,
  lang: 'en' | 'ne'
): string {
  if (status === 'VERIFIED_BRIDGE') {
    return lang === 'ne' ? 'ब्रिज प्रमाणित' : 'Bridge Verified';
  }
  if (status === 'STATEMENT_MATCHED') {
    return lang === 'ne' ? 'स्टेटमेन्ट मिलान' : 'Statement Matched';
  }
  return lang === 'ne' ? 'स्थानीय दर्ता (मिलान बाँकी)' : 'Captured (Pending Match)';
}

/**
 * Validates an uploaded static merchant QR image using the same strict
 * PNG/JPEG/WebP + 250 KB raster firewall as branding logos.
 */
export function validateMerchantQrDataUrl(dataUrl: string): { ok: boolean; error?: string } {
  return validateBrandingImageDataUrl(dataUrl);
}

/**
 * Optional companion bridge adapter interface (Layer B).
 * Strictly empty/unconfigured in zero-server builds — no secrets live in browser JS.
 */
export interface PaymentVerificationRequest {
  channel: PaymentChannel;
  referenceId: string;
  expectedAmountNpr: number;
  billNo: string;
}

export interface PaymentVerificationResult {
  verified: boolean;
  providerTxnId?: string;
  verifiedAtIso?: string;
  message?: string;
}

export interface PaymentVerificationAdapter {
  readonly id: string;
  verifyPayment(req: PaymentVerificationRequest): Promise<PaymentVerificationResult>;
}

// ---------------------------------------------------------------------------
// Offline EMVCo Merchant-Presented QR Inspector (CRC16-CCITT)
// ---------------------------------------------------------------------------

export interface EmvCoQrInspection {
  validFormat: boolean;
  crcValid: boolean;
  currencyCode?: string;
  isNpr: boolean;
  countryCode?: string;
  merchantName?: string;
  merchantCity?: string;
  amount?: string;
  referenceLabel?: string;
  error?: string;
}

function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseTlvMap(raw: string): Map<string, string> {
  const tags = new Map<string, string>();
  let pos = 0;
  while (pos + 4 <= raw.length) {
    const tag = raw.slice(pos, pos + 2);
    const lenStr = raw.slice(pos + 2, pos + 4);
    const len = Number(lenStr);
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || len < 0 || pos + 4 + len > raw.length) {
      break;
    }
    const val = raw.slice(pos + 4, pos + 4 + len);
    tags.set(tag, val);
    pos += 4 + len;
  }
  return tags;
}

export function inspectEmvCoQr(rawInput: string): EmvCoQrInspection {
  const raw = rawInput.trim();
  if (!raw || raw.length < 16 || !raw.startsWith('0002')) {
    return { validFormat: false, crcValid: false, isNpr: false, error: 'Not an EMVCo QR payload.' };
  }
  const crcIdx = raw.lastIndexOf('6304');
  let crcValid = false;
  if (crcIdx !== -1 && crcIdx + 8 === raw.length) {
    const provided = raw.slice(crcIdx + 4).toUpperCase();
    const expected = crc16Ccitt(raw.slice(0, crcIdx + 4));
    crcValid = provided === expected;
  }
  const tags = parseTlvMap(raw);
  const currencyCode = tags.get('53');
  const additional = tags.get('62') ? parseTlvMap(tags.get('62')!) : undefined;
  return {
    validFormat: tags.has('00') && tags.has('53') && tags.has('58'),
    crcValid,
    currencyCode,
    isNpr: currencyCode === '524',
    countryCode: tags.get('58'),
    merchantName: tags.get('59'),
    merchantCity: tags.get('60'),
    amount: tags.get('54'),
    referenceLabel: additional?.get('05') ?? additional?.get('01'),
  };
}

function encodeTlv(tag: string, value: string): string {
  return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

export interface DynamicEmvCoQrResult {
  ok: boolean;
  payload?: string;
  inspection?: EmvCoQrInspection;
  error?: string;
}

export function buildDynamicEmvCoQr(
  baseEmvCoInput: string,
  options: { amountNpr: number; referenceLabel?: string }
): DynamicEmvCoQrResult {
  const raw = baseEmvCoInput.trim();
  const baseCheck = inspectEmvCoQr(raw);
  if (!baseCheck.validFormat) {
    return { ok: false, error: baseCheck.error ?? 'Base EMVCo payload is invalid.' };
  }
  if (!baseCheck.crcValid) {
    return { ok: false, error: 'Base EMVCo payload failed CRC16 checksum verification.' };
  }
  if (!baseCheck.isNpr) {
    return { ok: false, error: `Expected NPR currency code 524, found ${baseCheck.currencyCode ?? 'none'}.` };
  }

  let amountNpr: number;
  try {
    amountNpr = roundPaisa(assertFiniteAmount(options.amountNpr, 'QR amount'));
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid QR amount.' };
  }
  if (amountNpr <= 0) {
    return { ok: false, error: 'QR amount must be greater than NPR 0.00.' };
  }

  const crcIdx = raw.lastIndexOf('6304');
  const bodyWithoutCrc = crcIdx !== -1 ? raw.slice(0, crcIdx) : raw;
  const tags = parseTlvMap(bodyWithoutCrc);

  tags.set('01', '12');
  tags.set('54', amountNpr.toFixed(2));

  const cleanRef = options.referenceLabel
    ?.trim()
    .replace(/[^A-Za-z0-9\-_/]/g, '')
    .slice(0, 25);
  if (cleanRef) {
    const existing62 = tags.get('62');
    const subTags = existing62 ? parseTlvMap(existing62) : new Map<string, string>();
    subTags.set('05', cleanRef);
    const ordered62 = Array.from(subTags.keys())
      .sort()
      .map((k) => encodeTlv(k, subTags.get(k)!))
      .join('');
    tags.set('62', ordered62);
  }

  const rebuiltBody = Array.from(tags.keys())
    .sort()
    .map((k) => encodeTlv(k, tags.get(k)!))
    .join('');
  const withCrcPrefix = `${rebuiltBody}6304`;
  const crc = crc16Ccitt(withCrcPrefix);
  const payload = `${withCrcPrefix}${crc}`;
  const inspection = inspectEmvCoQr(payload);

  if (!inspection.validFormat || !inspection.crcValid) {
    return { ok: false, error: 'Failed to construct a CRC-valid dynamic EMVCo QR payload.' };
  }
  return { ok: true, payload, inspection };
}

// ---------------------------------------------------------------------------
// Chart of Accounts helper for PDC & Advance Deposits
// ---------------------------------------------------------------------------

const PAYMENT_SYSTEM_ACCOUNTS: readonly Account[] = [
  {
    code: '1025',
    name: 'Digital Wallet / QR Clearing',
    nameNe: 'डिजिटल वालेट / क्यूआर क्लियरिङ',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    isSystem: true,
  },
  {
    code: '1150',
    name: 'Cheques in Hand / PDC Receivable',
    nameNe: 'प्राप्त चेक / PDC',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    isSystem: true,
  },
  {
    code: '1160',
    name: 'Supplier Advance Deposits',
    nameNe: 'आपूर्तिकर्ता पेस्की',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    isSystem: true,
  },
  {
    code: '2150',
    name: 'Customer Advance Deposits',
    nameNe: 'ग्राहक पेस्की दायित्व',
    type: 'LIABILITY',
    normalBalance: 'CREDIT',
    isSystem: true,
  },
  {
    code: '2160',
    name: 'PDC Cheques Payable',
    nameNe: 'जारी चेक / PDC भुक्तानी',
    type: 'LIABILITY',
    normalBalance: 'CREDIT',
    isSystem: true,
  },
];

export function ensurePaymentAccounts(accounts: Account[]): Account[] {
  const existing = new Set(accounts.map((a) => a.code));
  const missing = PAYMENT_SYSTEM_ACCOUNTS.filter((a) => !existing.has(a.code));
  return missing.length === 0 ? accounts : [...accounts, ...missing];
}
