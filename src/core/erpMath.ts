import { assertFiniteAmount, roundPaisa } from './doubleEntry';
import { fromPaisa, toPaisa } from './money';
import type { InventoryItem } from './types';

export type LandedCostBasis = 'VALUE' | 'QUANTITY' | 'WEIGHT';

export interface LandedCostLineInput {
  id: string;
  label: string;
  baseValueNpr: number;
  qty: number;
  weightKg?: number;
}

export interface LandedCostAllocationLine {
  id: string;
  label: string;
  baseValueNpr: number;
  allocatedChargeNpr: number;
  totalLandedCostNpr: number;
  landedUnitCostNpr: number;
}

export interface LandedCostAllocationResult {
  basis: LandedCostBasis;
  totalChargesNpr: number;
  totalBaseValueNpr: number;
  totalLandedNpr: number;
  lines: LandedCostAllocationLine[];
}

/**
 * Allocates freight, customs, insurance, and clearing charges across purchase/GRN lines
 * using integer-paisa math with residual rounding assigned to the largest-weight line
 * so sum(allocatedChargeNpr) === totalChargesNpr to the exact paisa.
 */
export function allocateLandedCost(
  lines: readonly LandedCostLineInput[],
  totalChargesNpr: number,
  basis: LandedCostBasis = 'VALUE'
): LandedCostAllocationResult {
  if (lines.length === 0) {
    throw new Error('Add at least one line to allocate landed cost.');
  }
  const safeTotalCharge = assertFiniteAmount(totalChargesNpr, 'Total landed charges');
  if (safeTotalCharge < 0) {
    throw new Error('Landed charges cannot be negative.');
  }
  const chargePaisa = toPaisa(safeTotalCharge, 'Total landed charges');

  const weights = lines.map((line, idx) => {
    const baseVal = assertFiniteAmount(line.baseValueNpr, `Base value (line ${idx + 1})`);
    const qty = assertFiniteAmount(line.qty, `Quantity (line ${idx + 1})`);
    if (baseVal < 0) throw new Error(`Base value cannot be negative (line ${idx + 1}).`);
    if (qty <= 0) throw new Error(`Quantity must be positive (line ${idx + 1}).`);

    if (basis === 'QUANTITY') return qty;
    if (basis === 'WEIGHT') {
      const w = assertFiniteAmount(line.weightKg ?? 0, `Weight (line ${idx + 1})`);
      if (w < 0) throw new Error(`Weight cannot be negative (line ${idx + 1}).`);
      return w;
    }
    return baseVal;
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) {
    throw new Error(`Allocation basis "${basis}" totals zero; cannot divide landed charges.`);
  }

  let largestIdx = 0;
  for (let i = 1; i < weights.length; i++) {
    if (weights[i] > weights[largestIdx]) largestIdx = i;
  }

  const allocatedPaisa = weights.map((w) => Math.floor((chargePaisa * w) / totalWeight));
  const usedPaisa = allocatedPaisa.reduce((sum, p) => sum + p, 0);
  allocatedPaisa[largestIdx] += chargePaisa - usedPaisa;

  let totalBasePaisa = 0;
  const allocatedLines: LandedCostAllocationLine[] = lines.map((line, idx) => {
    const basePaisa = toPaisa(line.baseValueNpr, `Base value (${line.label})`);
    totalBasePaisa += basePaisa;
    const lineChargePaisa = allocatedPaisa[idx];
    const lineTotalPaisa = basePaisa + lineChargePaisa;
    const unitCost = roundPaisa(fromPaisa(lineTotalPaisa) / line.qty);
    return {
      id: line.id,
      label: line.label,
      baseValueNpr: fromPaisa(basePaisa),
      allocatedChargeNpr: fromPaisa(lineChargePaisa),
      totalLandedCostNpr: fromPaisa(lineTotalPaisa),
      landedUnitCostNpr: unitCost,
    };
  });

  return {
    basis,
    totalChargesNpr: fromPaisa(chargePaisa),
    totalBaseValueNpr: fromPaisa(totalBasePaisa),
    totalLandedNpr: fromPaisa(totalBasePaisa + chargePaisa),
    lines: allocatedLines,
  };
}

/** Pegged NPR exchange rate reference for Indian Rupee (Nepal Rastra Bank). */
export const NRB_INR_PEGGED_RATE = 1.6;

export interface FxConversionResult {
  currencyCode: string;
  foreignAmount: number;
  exchangeRateToNpr: number;
  nprAmount: number;
}

/**
 * Multiplies two finite non-negative decimal numbers to exact integer paisa (×100)
 * using BigInt decimal scaling (half away from zero) — zero IEEE-754 float drift.
 */
function parseDecimalToBigInt(value: number): { int: bigint; scale: number } {
  const s = String(value);
  const expMatch = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(s);
  if (expMatch) {
    const intPart = expMatch[1];
    const fracPart = expMatch[2] ?? '';
    const exp = Number(expMatch[3]);
    const digits = BigInt(intPart + fracPart);
    const netScale = fracPart.length - exp;
    if (netScale >= 0) return { int: digits, scale: netScale };
    return { int: digits * 10n ** BigInt(-netScale), scale: 0 };
  }
  const [intPart, fracPart = ''] = s.split('.');
  return { int: BigInt(intPart + fracPart), scale: fracPart.length };
}

function mulNonNegativeDecimalToPaisa(a: number, b: number): number {
  const da = parseDecimalToBigInt(a);
  const db = parseDecimalToBigInt(b);
  const numerator = da.int * db.int * 100n;
  const totalScale = da.scale + db.scale;
  if (totalScale === 0) {
    const asNum = Number(numerator);
    if (!Number.isSafeInteger(asNum)) {
      throw new Error('Converted NPR amount exceeds safe integer paisa range.');
    }
    return asNum;
  }
  const denom = 10n ** BigInt(totalScale);
  const half = denom / 2n;
  const rounded = (numerator + half) / denom;
  const asNum = Number(rounded);
  if (!Number.isSafeInteger(asNum)) {
    throw new Error('Converted NPR amount exceeds safe integer paisa range.');
  }
  return asNum;
}

/**
 * Offline integer-paisa foreign-currency to NPR converter using an operator-supplied rate.
 * Uses exact BigInt decimal scaling to eliminate IEEE-754 rounding drift.
 */
export function convertForeignToNpr(
  foreignAmount: number,
  exchangeRateToNpr: number,
  currencyCode: string
): FxConversionResult {
  const safeForeign = assertFiniteAmount(foreignAmount, 'Foreign currency amount');
  const safeRate = assertFiniteAmount(exchangeRateToNpr, 'Exchange rate');
  if (safeForeign < 0) throw new Error('Foreign currency amount cannot be negative.');
  if (safeRate <= 0) throw new Error('Exchange rate must be greater than zero.');
  const code = currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    throw new Error(`Invalid ISO currency code "${currencyCode}".`);
  }
  const nprPaisa = mulNonNegativeDecimalToPaisa(safeForeign, safeRate);
  return {
    currencyCode: code,
    foreignAmount: roundPaisa(safeForeign),
    exchangeRateToNpr: safeRate,
    nprAmount: fromPaisa(nprPaisa),
  };
}

export interface FxSettlementVariance {
  currencyCode: string;
  foreignAmount: number;
  bookedNpr: number;
  settledNpr: number;
  /** Positive = FX gain on receivable / loss on payable depending on direction. */
  gainOrLossNpr: number;
  kind: 'GAIN' | 'LOSS' | 'NONE';
}

/**
 * Computes realized/unrealized FX gain or loss in NPR paisa between booking rate and settlement rate.
 */
export function computeFxGainLoss(params: {
  currencyCode: string;
  foreignAmount: number;
  bookingRateToNpr: number;
  settlementRateToNpr: number;
  direction: 'RECEIVABLE' | 'PAYABLE';
}): FxSettlementVariance {
  const booked = convertForeignToNpr(params.foreignAmount, params.bookingRateToNpr, params.currencyCode);
  const settled = convertForeignToNpr(params.foreignAmount, params.settlementRateToNpr, params.currencyCode);
  const bookedPaisa = toPaisa(booked.nprAmount);
  const settledPaisa = toPaisa(settled.nprAmount);
  const deltaPaisa =
    params.direction === 'RECEIVABLE' ? settledPaisa - bookedPaisa : bookedPaisa - settledPaisa;
  return {
    currencyCode: booked.currencyCode,
    foreignAmount: booked.foreignAmount,
    bookedNpr: booked.nprAmount,
    settledNpr: settled.nprAmount,
    gainOrLossNpr: fromPaisa(deltaPaisa),
    kind: deltaPaisa > 0 ? 'GAIN' : deltaPaisa < 0 ? 'LOSS' : 'NONE',
  };
}

export interface BomComponentInput {
  itemId: string;
  qtyPerUnit: number;
}

export interface BomComponentRequirement {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  requiredQty: number;
  onHandQty: number;
  shortageQty: number;
  unitCostNpr: number;
  extendedCostNpr: number;
}

export interface BomRequirementResult {
  buildQty: number;
  canBuild: boolean;
  totalMaterialCostNpr: number;
  unitMaterialCostNpr: number;
  components: BomComponentRequirement[];
  shortages: BomComponentRequirement[];
}

/**
 * Bill-of-Materials explosion against live inventory weighted-average costs.
 * Detects exact raw-material shortages before starting assembly/production.
 */
export function computeBomRequirement(
  inventory: readonly InventoryItem[],
  components: readonly BomComponentInput[],
  buildQty: number
): BomRequirementResult {
  const safeBuildQty = assertFiniteAmount(buildQty, 'Build quantity');
  if (safeBuildQty <= 0) throw new Error('Build quantity must be greater than zero.');
  if (components.length === 0) throw new Error('Add at least one BOM component.');

  let totalCostPaisa = 0;
  const rows: BomComponentRequirement[] = components.map((comp, idx) => {
    const qtyPerUnit = assertFiniteAmount(comp.qtyPerUnit, `BOM qty per unit (line ${idx + 1})`);
    if (qtyPerUnit <= 0) throw new Error(`BOM component quantity must be positive (line ${idx + 1}).`);
    const item = inventory.find((i) => i.id === comp.itemId);
    if (!item) throw new Error(`BOM component SKU "${comp.itemId}" not found in inventory.`);

    const requiredQty = roundPaisa(qtyPerUnit * safeBuildQty);
    const shortageQty = roundPaisa(Math.max(0, requiredQty - item.stockQty));
    const unitCost = roundPaisa(Math.max(0, item.weightedAvgCost));
    const extendedPaisa = toPaisa(requiredQty * unitCost, `BOM cost (${item.sku})`);
    totalCostPaisa += extendedPaisa;

    return {
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      requiredQty,
      onHandQty: item.stockQty,
      shortageQty,
      unitCostNpr: unitCost,
      extendedCostNpr: fromPaisa(extendedPaisa),
    };
  });

  const shortages = rows.filter((r) => r.shortageQty > 0);
  const totalMaterialCostNpr = fromPaisa(totalCostPaisa);
  return {
    buildQty: safeBuildQty,
    canBuild: shortages.length === 0,
    totalMaterialCostNpr,
    unitMaterialCostNpr: roundPaisa(totalMaterialCostNpr / safeBuildQty),
    components: rows,
    shortages,
  };
}
