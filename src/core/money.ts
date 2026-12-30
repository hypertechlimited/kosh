/**
 * Integer-paisa currency primitives (1 NPR = 100 paisa).
 * Eliminates IEEE-754 floating-point drift across multi-line tax calculations,
 * compound Excise + 13% VAT, bill discount proration, and landed-cost allocation.
 */

export type Paisa = number;
export type PaisaBranded = number & { readonly __brand: 'Paisa' };

export function assertSafePaisa(value: number, label = 'Paisa'): PaisaBranded {
  if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer paisa value (got ${String(value)}).`);
  }
  return (Object.is(value, -0) ? 0 : value) as PaisaBranded;
}

export function addPaisa(a: PaisaBranded, b: PaisaBranded): PaisaBranded {
  return assertSafePaisa(a + b, 'Paisa sum');
}

export function subPaisa(a: PaisaBranded, b: PaisaBranded): PaisaBranded {
  return assertSafePaisa(a - b, 'Paisa difference');
}

export function assertFiniteNumber(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number (got ${String(value)}).`);
  }
  return value;
}

function decimalToScaledBigInt(value: number): { digits: bigint; scale: number } {
  // Handle scientific notation (e.g., 1e-7) cleanly without losing digits
  const raw = String(value).trim();
  const neg = raw.startsWith('-');
  const unsigned = neg || raw.startsWith('+') ? raw.slice(1) : raw;
  const [rawMantissa, expPart] = unsigned.toLowerCase().split('e');
  const mantissa = rawMantissa ?? '0';
  const exp = expPart ? Number(expPart) : 0;
  const dotIdx = mantissa.indexOf('.');
  const fracLen = dotIdx === -1 ? 0 : mantissa.length - dotIdx - 1;
  const digitsStr = (dotIdx === -1 ? mantissa : mantissa.slice(0, dotIdx) + mantissa.slice(dotIdx + 1)) || '0';
  const signedBig = BigInt(digitsStr) * (neg ? -1n : 1n);
  const netScale = fracLen - exp;
  if (netScale < 0) {
    return { digits: signedBig * 10n ** BigInt(-netScale), scale: 0 };
  }
  return { digits: signedBig, scale: netScale };
}

function divRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (numerator === 0n) return 0n;
  const neg = numerator < 0n;
  const absNum = neg ? -numerator : numerator;
  const q = absNum / denominator;
  const r = absNum % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return neg ? -rounded : rounded;
}

/** Converts an NPR floating amount to exact rounded integer paisa. */
export function toPaisa(npr: number, label = 'Amount'): Paisa {
  assertFiniteNumber(npr, label);
  const { digits, scale } = decimalToScaledBigInt(npr);
  let scaled: bigint;
  if (scale <= 2) {
    scaled = digits * 10n ** BigInt(2 - scale);
  } else {
    scaled = divRoundHalfAwayFromZero(digits, 10n ** BigInt(scale - 2));
  }
  const result = Number(scaled);
  if (!Number.isSafeInteger(result)) {
    throw new Error(`${label} exceeds safe integer paisa range.`);
  }
  return Object.is(result, -0) ? 0 : result;
}

/** Converts integer paisa back to NPR (2 decimal places). */
export function fromPaisa(paisa: Paisa): number {
  assertFiniteNumber(paisa, 'Paisa');
  const clean = Math.round(paisa);
  return Object.is(clean, -0) ? 0 : clean / 100;
}

/** Rounds an NPR number to exact 2-decimal paisa precision. */
export function roundNpr(npr: number): number {
  return fromPaisa(toPaisa(npr));
}

export function mulQtyPricePaisa(qty: number, unitPriceNpr: number): Paisa {
  assertFiniteNumber(qty, 'Quantity');
  assertFiniteNumber(unitPriceNpr, 'Unit price');
  const a = decimalToScaledBigInt(qty);
  const b = decimalToScaledBigInt(unitPriceNpr);
  const prod = a.digits * b.digits;
  const totalScale = a.scale + b.scale;
  const scaled =
    totalScale <= 2
      ? prod * 10n ** BigInt(2 - totalScale)
      : divRoundHalfAwayFromZero(prod, 10n ** BigInt(totalScale - 2));
  const res = Number(scaled);
  if (!Number.isSafeInteger(res)) {
    throw new Error('Line amount exceeds safe integer paisa range.');
  }
  return Object.is(res, -0) ? 0 : res;
}

export function mulRatePaisa(basePaisa: Paisa, ratePercent: number): Paisa {
  assertFiniteNumber(basePaisa, 'Base paisa');
  assertFiniteNumber(ratePercent, 'Rate percent');
  const baseBig = BigInt(Math.round(basePaisa));
  const rate = decimalToScaledBigInt(ratePercent);
  const prod = baseBig * rate.digits;
  const denom = 10n ** BigInt(rate.scale + 2);
  const res = Number(divRoundHalfAwayFromZero(prod, denom));
  if (!Number.isSafeInteger(res)) {
    throw new Error('Tax/rate calculation exceeds safe integer paisa range.');
  }
  return Object.is(res, -0) ? 0 : res;
}

/**
 * Largest-remainder (Hamilton) integer paisa allocation.
 * Guarantees sum(allocated) === Math.round(totalPaisa) with zero 1-paisa drift.
 */
export function allocatePaisaByWeights(totalPaisa: Paisa, weights: number[]): Paisa[] {
  if (weights.length === 0) return [];
  const target = Math.round(totalPaisa);
  const cleanWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const totalWeight = cleanWeights.reduce((acc, w) => acc + w, 0);
  if (target === 0 || totalWeight <= 0) {
    return weights.map((_, i) => (i === 0 ? target : 0));
  }

  const sign = target < 0 ? -1 : 1;
  const absTarget = Math.abs(target);

  const shares = cleanWeights.map((w, index) => {
    const exact = (absTarget * w) / totalWeight;
    const floorVal = Math.floor(exact + 1e-11);
    return {
      index,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  const floorSum = shares.reduce((acc, s) => acc + s.floorVal, 0);
  let remaining = absTarget - floorSum;

  const sortedByRem = [...shares].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-12) {
      return b.remainder - a.remainder;
    }
    return a.index - b.index;
  });

  const extra = new Array<number>(weights.length).fill(0);
  for (let i = 0; i < sortedByRem.length && remaining > 0; i++) {
    const share = sortedByRem[i];
    if (!share) break;
    extra[share.index] = (extra[share.index] ?? 0) + 1;
    remaining -= 1;
  }

  return shares.map((s) => {
    const val = sign * (s.floorVal + (extra[s.index] ?? 0));
    return Object.is(val, -0) ? 0 : val;
  });
}

export function formatPaisaDecimal(paisa: Paisa): string {
  const clean = Math.round(paisa);
  const neg = clean < 0;
  const abs = Math.abs(clean);
  const rupees = Math.floor(abs / 100);
  const sub = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${rupees}.${sub}`;
}

export interface StrictAmountResult {
  ok: boolean;
  value: number;
  error?: string;
}

/**
 * Strictly parses a user-entered NPR numeric string for financial forms.
 * Rejects blank (when required), non-finite, malformed, or out-of-range inputs
 * instead of silently coercing them with `Number(x) || 0`.
 */
export function parseStrictAmount(
  raw: string,
  options?: {
    label?: string;
    allowEmpty?: boolean;
    emptyValue?: number;
    allowNegative?: boolean;
    allowZero?: boolean;
    maxDecimals?: number;
  }
): StrictAmountResult {
  const label = options?.label ?? 'Amount';
  const normalizedDigits = raw
    .trim()
    .replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[−–]/g, '-')
    .replace(/,/g, '');
  const trimmed = normalizedDigits;
  if (trimmed === '') {
    if (options?.allowEmpty) {
      return { ok: true, value: options.emptyValue ?? 0 };
    }
    return { ok: false, value: 0, error: `${label} is required.` };
  }
  const numericPattern = options?.allowNegative ? /^-?\d+(?:\.\d+)?$/ : /^\d+(?:\.\d+)?$/;
  if (!numericPattern.test(trimmed)) {
    return { ok: false, value: 0, error: `${label} must be a valid number.` };
  }
  const maxDecimals = options?.maxDecimals ?? 2;
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx !== -1 && trimmed.length - dotIdx - 1 > maxDecimals) {
    return { ok: false, value: 0, error: `${label} supports at most ${maxDecimals} decimal places.` };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false, value: 0, error: `${label} must be a finite number.` };
  }
  if (!options?.allowNegative && parsed < 0) {
    return { ok: false, value: 0, error: `${label} cannot be negative.` };
  }
  if (options?.allowZero === false && parsed === 0) {
    return { ok: false, value: 0, error: `${label} must be greater than zero.` };
  }
  try {
    const exact = fromPaisa(toPaisa(parsed, label));
    return { ok: true, value: exact };
  } catch (err) {
    return {
      ok: false,
      value: 0,
      error: err instanceof Error ? err.message : `${label} is out of range.`,
    };
  }
}

