import { fromPaisa, roundNpr, toPaisa } from '../money';
import { runSandboxedRuleValidator } from './ruleSandbox';
import type { DeclarativeValidatorRule, PreIssueDraft, PreIssueFinding } from './types';
import type { KoshLedgerState } from '../types';

export type QrSandboxChannel = 'FONEPAY_QR' | 'ESEWA' | 'CONNECTIPS';
export type QrSandboxOutcome = 'SIMULATED_PAID' | 'SIMULATED_TIMEOUT' | 'SIMULATED_FAILED';

export interface QrSandboxSimulationResult {
  mode: 'SANDBOX_SIMULATION';
  channel: QrSandboxChannel;
  status: QrSandboxOutcome;
  referenceId: string;
  amountNpr: number;
  amountPaisa: number;
  merchantPan: string;
  digest: string;
  signatureVerified: boolean;
  payload: Record<string, string | number | boolean>;
  summary: string;
}

export interface MockCbmsPayload {
  id: string;
  label: string;
  labelNe: string;
  fiscal_year: string;
  seller_pan: string;
  buyer_pan: string;
  buyer_name: string;
  invoice_number: string;
  payment_mode: PreIssueDraft['paymentMode'];
  total_sales: number;
  taxable_sales_vat: number;
  vat: number;
  item_count: number;
  has_batch_expiry_missing?: boolean;
  isrealtime: boolean;
}

export interface WasmCheckResult {
  supported: boolean;
  code: number;
  label: string;
  ok: boolean;
}

export interface CbmsSandboxTestResult {
  wasmSupported: boolean;
  wasmCode: number;
  wasmLabel: string;
  workerExecuted: boolean;
  durationMs: number;
  findings: PreIssueFinding[];
  rejectedRules: number;
  passed: boolean;
}

export interface TerminalOplogPacket {
  id: string;
  seq: number;
  workspaceId: string;
  terminalId: string;
  action: string;
  entityType: string;
  entityRef: string;
  dateBs: string;
  timestampIso: string;
  hashPrefix: string;
  transportState: 'LOCAL_COMMITTED' | 'COMPANION_READY';
}

/**
 * Verified 99-byte zero-import WebAssembly binary exporting:
 *   check(amount_paisa: i32, vat_paisa: i32, pan_digits: i32) -> i32
 * Return codes:
 *   0 = PASS
 *   1 = AMOUNT_INVALID (amount_paisa <= 0)
 *   2 = VAT_INVALID (vat_paisa < 0 || vat_paisa > amount_paisa)
 *   3 = PAN_REQUIRED_BLOCK (vat_paisa > 0 && amount_paisa > 1000000 && pan_digits != 9)
 */
const WASM_INVOICE_CHECK_BYTES = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 8, 1, 96, 3, 127, 127, 127, 1, 127, 3, 2, 1, 0, 7, 9, 1, 5, 99,
  104, 101, 99, 107, 0, 0, 10, 64, 1, 62, 0, 32, 0, 65, 0, 76, 4, 64, 65, 1, 15, 11, 32, 1, 65, 0,
  72, 4, 64, 65, 2, 15, 11, 32, 1, 32, 0, 74, 4, 64, 65, 2, 15, 11, 32, 1, 65, 0, 74, 32, 0, 65,
  192, 132, 61, 74, 32, 2, 65, 9, 71, 113, 113, 4, 64, 65, 3, 15, 11, 65, 0, 11,
]);

let cachedWasmExports: { check: (a: number, v: number, p: number) => number } | null = null;

const WASM_LABELS: Record<number, string> = {
  0: 'PASS',
  1: 'AMOUNT_INVALID',
  2: 'VAT_INVALID',
  3: 'PAN_REQUIRED_BLOCK',
};

const CHANNEL_PREFIX: Record<QrSandboxChannel, string> = {
  FONEPAY_QR: 'FP-SBX',
  ESEWA: 'ESW-SBX',
  CONNECTIPS: 'CIPS-SBX',
};

export function toQrSandboxChannel(raw: string): QrSandboxChannel {
  if (raw === 'ESEWA' || raw === 'CONNECTIPS') return raw;
  return 'FONEPAY_QR';
}

/**
 * Deterministic pure-TS 64-bit hex digest (dual FNV-1a lanes) so sandbox
 * simulation signatures match identically across Node tests and browsers.
 */
export function computeSandboxDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function buildDigestInput(
  channel: QrSandboxChannel,
  referenceId: string,
  amountPaisa: number,
  merchantPan: string,
  status: QrSandboxOutcome
): string {
  return `SANDBOX_SIMULATION|${channel}|${referenceId}|${amountPaisa}|${merchantPan}|${status}`;
}

export function simulateQrPaymentIntent(input: {
  channel: QrSandboxChannel;
  amountNpr: number;
  merchantPan?: string;
  outcome?: QrSandboxOutcome;
  seed?: string;
}): QrSandboxSimulationResult {
  const safeNpr = Number.isFinite(input.amountNpr) && input.amountNpr > 0 ? input.amountNpr : 0;
  const amountPaisa = toPaisa(safeNpr, 'sandbox amount');
  const amountNpr = fromPaisa(amountPaisa);
  const merchantPan = (input.merchantPan || '300000000').replace(/\D/g, '').slice(0, 9) || '300000000';
  const status: QrSandboxOutcome = input.outcome ?? 'SIMULATED_PAID';
  const rawSeed = input.seed?.trim() || `${Date.now().toString(36).toUpperCase()}-${amountPaisa}`;
  const token = computeSandboxDigest(`${input.channel}:${rawSeed}:${merchantPan}`).slice(0, 8).toUpperCase();
  const referenceId = `${CHANNEL_PREFIX[input.channel]}-${token}`;
  const digest = computeSandboxDigest(
    buildDigestInput(input.channel, referenceId, amountPaisa, merchantPan, status)
  );

  let payload: Record<string, string | number | boolean>;
  if (input.channel === 'ESEWA') {
    payload = {
      mode: 'SANDBOX_SIMULATION',
      product_code: 'EPAYTEST',
      total_amount: amountNpr.toFixed(2),
      transaction_uuid: referenceId,
      signed_field_names: 'total_amount,transaction_uuid,product_code',
      signature: digest,
      status,
    };
  } else if (input.channel === 'CONNECTIPS') {
    payload = {
      mode: 'SANDBOX_SIMULATION',
      merchantId: merchantPan,
      appId: 'KOSH-SANDBOX',
      referenceId,
      txnAmtPaisa: amountPaisa,
      txnCurrency: 'NPR',
      token: digest,
      status,
    };
  } else {
    payload = {
      mode: 'SANDBOX_SIMULATION',
      network: 'FONEPAY_DYNAMIC_QR',
      merchantPan,
      prn: referenceId,
      amountPaisa,
      currency: 'NPR',
      purpose: 'POS_SANDBOX_CHECK',
      checksum: digest,
      status,
    };
  }

  const draftResult: QrSandboxSimulationResult = {
    mode: 'SANDBOX_SIMULATION',
    channel: input.channel,
    status,
    referenceId,
    amountNpr,
    amountPaisa,
    merchantPan,
    digest,
    signatureVerified: false,
    payload,
    summary:
      status === 'SIMULATED_PAID'
        ? `Sandbox ${input.channel} paid NPR ${amountNpr.toFixed(2)} (${referenceId}). No real money moved.`
        : `Sandbox ${input.channel} returned ${status} for ${referenceId}.`,
  };

  draftResult.signatureVerified = verifySimulatedQrCallback(draftResult);
  return draftResult;
}

export function verifySimulatedQrCallback(result: QrSandboxSimulationResult): boolean {
  if (!result || result.mode !== 'SANDBOX_SIMULATION') return false;
  if (!result.referenceId || !result.referenceId.trim()) return false;
  if (!Number.isInteger(result.amountPaisa) || result.amountPaisa <= 0) return false;
  if (!/^[0-9a-f]{16}$/i.test(result.digest)) return false;
  const expected = computeSandboxDigest(
    buildDigestInput(result.channel, result.referenceId, result.amountPaisa, result.merchantPan, result.status)
  );
  return expected === result.digest;
}

export const MOCK_CBMS_PAYLOADS: readonly MockCbmsPayload[] = [
  {
    id: 'valid-b2b-vat',
    label: 'Valid B2B VAT Invoice',
    labelNe: 'मान्य B2B भ्याट बीजक',
    fiscal_year: '2082/83',
    seller_pan: '301234567',
    buyer_pan: '601234567',
    buyer_name: 'Himalaya Traders Pvt. Ltd.',
    invoice_number: 'SI-2082-0042',
    payment_mode: 'BANK_QR',
    total_sales: 113000,
    taxable_sales_vat: 100000,
    vat: 13000,
    item_count: 3,
    isrealtime: true,
  },
  {
    id: 'missing-pan-over-10k',
    label: 'Missing Buyer PAN (> NPR 10k VAT)',
    labelNe: 'PAN नभएको बीजक (> रू १०,०००)',
    fiscal_year: '2082/83',
    seller_pan: '301234567',
    buyer_pan: '',
    buyer_name: 'Walk-in Buyer',
    invoice_number: 'SI-2082-0043',
    payment_mode: 'BANK_QR',
    total_sales: 15000,
    taxable_sales_vat: 13274.34,
    vat: 1725.66,
    item_count: 2,
    isrealtime: true,
  },
  {
    id: 'high-cash-100k',
    label: 'High-Value Cash Invoice (NPR 100k+)',
    labelNe: 'उच्च नगद बीजक (रू १ लाख+)',
    fiscal_year: '2082/83',
    seller_pan: '301234567',
    buyer_pan: '609876543',
    buyer_name: 'Everest Mart',
    invoice_number: 'SI-2082-0044',
    payment_mode: 'CASH',
    total_sales: 124300,
    taxable_sales_vat: 110000,
    vat: 14300,
    item_count: 4,
    isrealtime: true,
  },
  {
    id: 'invalid-negative-amount',
    label: 'Invalid Negative Amount Payload',
    labelNe: 'अमान्य ऋणात्मक रकम पेलोड',
    fiscal_year: '2082/83',
    seller_pan: '301234567',
    buyer_pan: '601234567',
    buyer_name: 'Test Fault Corp',
    invoice_number: 'SI-2082-0045',
    payment_mode: 'CASH',
    total_sales: -500,
    taxable_sales_vat: -442.48,
    vat: -57.52,
    item_count: 1,
    isrealtime: false,
  },
];

export function validatePaisaAndPanWasm(
  amountPaisa: number,
  vatPaisa: number,
  panDigits: number
): WasmCheckResult {
  const safeAmt = Math.trunc(Number.isFinite(amountPaisa) ? amountPaisa : 0);
  const safeVat = Math.trunc(Number.isFinite(vatPaisa) ? vatPaisa : 0);
  const safePan = Math.trunc(Number.isFinite(panDigits) ? panDigits : 0);

  try {
    if (typeof WebAssembly !== 'undefined' && typeof WebAssembly.Module === 'function') {
      if (!cachedWasmExports) {
        const mod = new WebAssembly.Module(WASM_INVOICE_CHECK_BYTES);
        const inst = new WebAssembly.Instance(mod, {});
        cachedWasmExports = inst.exports as { check: (a: number, v: number, p: number) => number };
      }
      const code = cachedWasmExports.check(safeAmt, safeVat, safePan);
      return {
        supported: true,
        code,
        label: WASM_LABELS[code] ?? 'UNKNOWN',
        ok: code === 0,
      };
    }
  } catch {
    // Fall through to honest unsupported marker when runtime blocks Wasm compilation (e.g. strict CSP)
  }

  return { supported: false, code: -1, label: 'WASM_UNAVAILABLE', ok: false };
}

export async function runCbmsPluginSandboxTest(
  payload: MockCbmsPayload,
  rules: readonly DeclarativeValidatorRule[],
  pluginId = 'studio-sandbox'
): Promise<CbmsSandboxTestResult> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const finiteOrReport = (val: unknown, label: string): number => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) {
      throw new Error(`Invalid non-finite ${label} in CBMS sandbox payload.`);
    }
    return n;
  };
  let totalSales = 0;
  let taxableSales = 0;
  let vatSales = 0;
  let itemCount = 0;
  let inputError: string | null = null;
  try {
    totalSales = finiteOrReport(payload.total_sales, 'total_sales');
    taxableSales = finiteOrReport(payload.taxable_sales_vat, 'taxable_sales_vat');
    vatSales = finiteOrReport(payload.vat, 'vat');
    const rawCount = finiteOrReport(payload.item_count, 'item_count');
    itemCount = Math.max(0, Math.trunc(rawCount));
  } catch (err) {
    inputError = err instanceof Error ? err.message : 'Invalid numeric field in payload.';
  }

  const amountPaisa = inputError ? 0 : toPaisa(totalSales, 'total_sales');
  const vatPaisa = inputError ? 0 : toPaisa(vatSales, 'vat');
  const panDigits = String(payload.buyer_pan || '').replace(/\D/g, '').length;

  const wasm = validatePaisaAndPanWasm(amountPaisa, vatPaisa, panDigits);
  const draft: PreIssueDraft = {
    fiscalYear: String(payload.fiscal_year || '2082/83'),
    paymentMode: payload.payment_mode || 'BANK_QR',
    taxableAmount: taxableSales,
    vatAmount: vatSales,
    totalAmount: totalSales,
    buyerPan: String(payload.buyer_pan || '').trim(),
    itemCount,
    hasBatchExpiryMissing: Boolean(payload.has_batch_expiry_missing),
  };

  const workerRes = await runSandboxedRuleValidator(rules, draft, pluginId);
  const findings: PreIssueFinding[] = [...workerRes.findings];

  if (inputError) {
    findings.unshift({
      pluginId: 'cbms-sandbox-input',
      code: 'SANDBOX-NUMERIC-INVALID',
      severity: 'BLOCK',
      title: 'Invalid numeric payload field',
      detail: inputError,
    });
  }

  if (wasm.supported && !wasm.ok) {
    findings.unshift({
      pluginId: 'wasm-kernel',
      code: `WASM-${wasm.code}`,
      severity: 'BLOCK',
      title: `Wasm guard: ${wasm.label}`,
      detail: `amountPaisa=${amountPaisa}, vatPaisa=${vatPaisa}, buyerPanDigits=${panDigits}`,
    });
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const hasBlock = findings.some((f) => f.severity === 'BLOCK');

  return {
    wasmSupported: wasm.supported,
    wasmCode: wasm.code,
    wasmLabel: wasm.label,
    workerExecuted: workerRes.executedInWorker,
    durationMs: Math.max(0, roundNpr(endedAt - startedAt)),
    findings,
    rejectedRules: workerRes.rejectedRules,
    passed: !hasBlock && (!wasm.supported || wasm.ok),
  };
}

export function buildTerminalOplogPackets(
  state: KoshLedgerState,
  workspaceId: string,
  serverConfigured: boolean,
  limit = 16
): TerminalOplogPacket[] {
  const safeLimit = Math.max(1, Math.min(limit, 100));
  const terminalId = state.company.terminalId?.trim() || 'T1';
  const transportState: TerminalOplogPacket['transportState'] = serverConfigured
    ? 'COMPANION_READY'
    : 'LOCAL_COMMITTED';

  return [...state.auditLogs]
    .sort((a, b) => b.seq - a.seq)
    .slice(0, safeLimit)
    .map((entry) => ({
      id: entry.id,
      seq: entry.seq,
      workspaceId,
      terminalId,
      action: entry.action,
      entityType: entry.entityType,
      entityRef: entry.entityRef || '—',
      dateBs: entry.dateBs,
      timestampIso: entry.timestampIso,
      hashPrefix: entry.entryHash ? entry.entryHash.slice(0, 10) : '—',
      transportState,
    }));
}

export function buildOpenBankingCsvConnectorSpec(input: {
  id: string;
  bankName: string;
  delimiter?: ',' | ';';
  dateColumn?: string;
  referenceColumn?: string;
  descriptionColumn?: string;
  creditColumn?: string;
  debitColumn?: string;
}) {
  return {
    id: input.id.trim().toLowerCase(),
    name: input.bankName.trim(),
    version: '1.0.0',
    slot: 'BANK_PARSER' as const,
    capabilities: ['parse:bank-statement' as const],
    delimiter: input.delimiter ?? (',' as const),
    dateColumn: input.dateColumn ?? 'Date',
    referenceColumn: input.referenceColumn ?? 'Ref',
    descriptionColumn: input.descriptionColumn ?? 'Description',
    creditColumn: input.creditColumn ?? 'Credit',
    debitColumn: input.debitColumn ?? 'Debit',
    defaultChannel: 'BANK_TRANSFER' as const,
  };
}
