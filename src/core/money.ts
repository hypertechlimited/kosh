/**
 * Integer-paisa currency primitives (1 NPR = 100 paisa).
 * Eliminates IEEE-754 floating-point drift across multi-line tax calculations,
 * compound Excise + 13% VAT, bill discount proration, and landed-cost allocation.
 */

export type Paisa = number;

export function assertFiniteNumber(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number (got ${String(value)}).`);
  }
  return value;
}

/** Converts an NPR floating amount to rounded integer paisa. */
export function toPaisa(npr: number, label = 'Amount'): Paisa {
  assertFiniteNumber(npr, label);
  const sign = npr < 0 ? -1 : 1;
  const absScaled = Math.abs(npr) * 100;
  // Add tiny tolerance against binary float boundary (e.g. 1.005 * 100 = 100.49999999999999)
  const rounded = Math.round(absScaled + 1e-9);
  const result = sign * rounded;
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
  const scaled = qty * unitPriceNpr * 100;
  const sign = scaled < 0 ? -1 : 1;
  const res = sign * Math.round(Math.abs(scaled) + 1e-9);
  if (!Number.isSafeInteger(res)) {
    throw new Error('Line amount exceeds safe integer paisa range.');
  }
  return Object.is(res, -0) ? 0 : res;
}

export function mulRatePaisa(basePaisa: Paisa, ratePercent: number): Paisa {
  assertFiniteNumber(basePaisa, 'Base paisa');
  assertFiniteNumber(ratePercent, 'Rate percent');
  const raw = (basePaisa * ratePercent) / 100;
  const sign = raw < 0 ? -1 : 1;
  const res = sign * Math.round(Math.abs(raw) + 1e-9);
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
    extra[sortedByRem[i].index] += 1;
    remaining -= 1;
  }

  return shares.map((s) => {
    const val = sign * (s.floorVal + extra[s.index]);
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

