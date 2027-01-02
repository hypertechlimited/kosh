import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateLandedCost,
  computeBomRequirement,
  computeFxGainLoss,
  convertForeignToNpr,
  NRB_INR_PEGGED_RATE,
} from './erpMath';
import { toPaisa } from './money';
import type { InventoryItem } from './types';

test('allocateLandedCost preserves exact paisa total across VALUE, QUANTITY, and WEIGHT', () => {
  const lines = [
    { id: 'a', label: 'Steel Rod', baseValueNpr: 1000, qty: 10, weightKg: 100 },
    { id: 'b', label: 'Cement', baseValueNpr: 1000, qty: 20, weightKg: 50 },
    { id: 'c', label: 'Pipe', baseValueNpr: 1000, qty: 10, weightKg: 50 },
  ];
  // 100.00 split equally 3 ways produces repeating 33.333... -> residual +0.01 goes to largest line
  const byVal = allocateLandedCost(lines, 100, 'VALUE');
  const sumPaisa = byVal.lines.reduce((s, l) => s + toPaisa(l.allocatedChargeNpr), 0);
  assert.equal(sumPaisa, 10_000);
  assert.equal(byVal.totalLandedNpr, 3100);
  assert.equal(byVal.lines[0].allocatedChargeNpr, 33.34);
  assert.equal(byVal.lines[1].allocatedChargeNpr, 33.33);
  assert.equal(byVal.lines[2].allocatedChargeNpr, 33.33);

  const byWeight = allocateLandedCost(lines, 200, 'WEIGHT');
  assert.equal(byWeight.lines[0].allocatedChargeNpr, 100);
  assert.equal(byWeight.lines[1].allocatedChargeNpr, 50);
  assert.equal(byWeight.lines[2].allocatedChargeNpr, 50);

  const byQty = allocateLandedCost(lines, 400, 'QUANTITY');
  assert.equal(byQty.lines[1].allocatedChargeNpr, 200);
  assert.equal(byQty.lines[1].landedUnitCostNpr, 60);
});

test('allocateLandedCost rejects empty lines, negative charges, NaN, and zero basis', () => {
  assert.throws(() => allocateLandedCost([], 100, 'VALUE'));
  assert.throws(() => allocateLandedCost([{ id: '1', label: 'X', baseValueNpr: 100, qty: 1 }], -5, 'VALUE'));
  assert.throws(() => allocateLandedCost([{ id: '1', label: 'X', baseValueNpr: 100, qty: 1 }], Number.NaN, 'VALUE'));
  assert.throws(() => allocateLandedCost([{ id: '1', label: 'X', baseValueNpr: 0, qty: 1 }], 50, 'VALUE'));
  assert.throws(() => allocateLandedCost([{ id: '1', label: 'X', baseValueNpr: 100, qty: 1, weightKg: 0 }], 50, 'WEIGHT'));
});

test('convertForeignToNpr and computeFxGainLoss handle INR peg and directional variance', () => {
  const inr = convertForeignToNpr(1000, NRB_INR_PEGGED_RATE, 'inr');
  assert.equal(inr.currencyCode, 'INR');
  assert.equal(inr.nprAmount, 1600);

  // USD receivable booked at 134, settled at 136 -> GAIN of 200 NPR
  const arGain = computeFxGainLoss({
    currencyCode: 'USD',
    foreignAmount: 100,
    bookingRateToNpr: 134,
    settlementRateToNpr: 136,
    direction: 'RECEIVABLE',
  });
  assert.equal(arGain.kind, 'GAIN');
  assert.equal(arGain.gainOrLossNpr, 200);

  // USD payable booked at 134, settled at 136 -> LOSS of -200 NPR
  const apLoss = computeFxGainLoss({
    currencyCode: 'USD',
    foreignAmount: 100,
    bookingRateToNpr: 134,
    settlementRateToNpr: 136,
    direction: 'PAYABLE',
  });
  assert.equal(apLoss.kind, 'LOSS');
  assert.equal(apLoss.gainOrLossNpr, -200);

  assert.throws(() => convertForeignToNpr(100, 134, 'US'));
  assert.throws(() => convertForeignToNpr(100, 0, 'USD'));
});

test('computeBomRequirement computes material costs and flags exact stock shortages', () => {
  const inv: InventoryItem[] = [
    {
      id: 'rm_flour',
      sku: 'FLR-01',
      name: 'Maida Flour',
      unit: 'Kg',
      stockQty: 10,
      reorderLevel: 5,
      weightedAvgCost: 80,
      sellingPrice: 100,
      isVatExempt: false,
    },
    {
      id: 'rm_oil',
      sku: 'OIL-01',
      name: 'Sunflower Oil',
      unit: 'Ltr',
      stockQty: 2,
      reorderLevel: 3,
      weightedAvgCost: 250,
      sellingPrice: 300,
      isVatExempt: false,
    },
  ];

  const ok = computeBomRequirement(
    inv,
    [
      { itemId: 'rm_flour', qtyPerUnit: 2 },
      { itemId: 'rm_oil', qtyPerUnit: 0.5 },
    ],
    4
  );
  assert.equal(ok.canBuild, true);
  assert.equal(ok.shortages.length, 0);
  assert.equal(ok.totalMaterialCostNpr, 1140);
  assert.equal(ok.unitMaterialCostNpr, 285);

  const short = computeBomRequirement(
    inv,
    [
      { itemId: 'rm_flour', qtyPerUnit: 2 },
      { itemId: 'rm_oil', qtyPerUnit: 0.5 },
    ],
    6
  );
  assert.equal(short.canBuild, false);
  assert.equal(short.shortages.length, 2);
  assert.equal(short.shortages[0].shortageQty, 2);
  assert.equal(short.shortages[1].shortageQty, 1);

  // Classic binary float drift case: 3 * 0.1 = 0.30000000000000004; 1.005 * 10 = 10.05
  const preciseInv: InventoryItem[] = [
    {
      id: 'rm_chem',
      sku: 'CHM-01',
      name: 'Precision Additive',
      unit: 'Kg',
      stockQty: 100,
      reorderLevel: 5,
      weightedAvgCost: 1.005,
      sellingPrice: 2,
      isVatExempt: false,
    },
  ];
  const exactBom = computeBomRequirement(preciseInv, [{ itemId: 'rm_chem', qtyPerUnit: 0.1 }], 3);
  assert.equal(exactBom.totalMaterialCostNpr, 0.3);
  const exactFx = convertForeignToNpr(19.99, 134.125, 'USD');
  assert.equal(exactFx.nprAmount, 2681.16);
});
