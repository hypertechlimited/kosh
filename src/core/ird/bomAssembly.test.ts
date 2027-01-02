import assert from 'node:assert/strict';
import test from 'node:test';
import { computeTrialBalance } from '../doubleEntry';
import { createEmptyKoshState } from '../emptyLedger';
import { computeInventoryValuation } from '../inventoryEngine';
import { addInventorySku } from './inventoryOps';
import { postBomAssembly } from './bomAssembly';

function makeStarterState() {
  let state = createEmptyKoshState('2026-12-17');
  state.company.legalName = 'Patan Craft Workshop';
  state.company.panVatNo = '600123456';
  const rawA = addInventorySku(state, {
    sku: 'RAW-WOOD',
    name: 'Sal Wood Plank',
    unit: 'Ft',
    reorderLevel: 5,
    sellingPrice: 300,
    isVatExempt: false,
    initialQty: 20,
    initialCost: 150,
    timestampIso: '2026-12-17T06:00:00.000Z',
  });
  state = rawA.state;
  const rawB = addInventorySku(state, {
    sku: 'RAW-SCREW',
    name: 'Brass Screw Pack',
    unit: 'Pkt',
    reorderLevel: 2,
    sellingPrice: 100,
    isVatExempt: false,
    initialQty: 10,
    initialCost: 40,
    timestampIso: '2026-12-17T06:01:00.000Z',
  });
  state = rawB.state;
  const finished = addInventorySku(state, {
    sku: 'FG-CHAIR',
    name: 'Wooden Chair',
    unit: 'Pcs',
    reorderLevel: 1,
    sellingPrice: 1800,
    isVatExempt: false,
    timestampIso: '2026-12-17T06:02:00.000Z',
  });
  return { state: finished.state, rawA: rawA.item, rawB: rawB.item, finished: finished.item };
}

test('postBomAssembly deducts raw materials, capitalizes overhead, and preserves GL 1300 & TB parity', () => {
  const { state, rawA, rawB, finished } = makeStarterState();
  const res = postBomAssembly(state, {
    finishedItemId: finished.id,
    buildQty: 2,
    components: [
      { itemId: rawA.id, qtyPerUnit: 4 },
      { itemId: rawB.id, qtyPerUnit: 1 },
    ],
    overheadCostNpr: 320,
    overheadCreditAccount: '5050',
    dateAd: '2026-12-17',
    note: 'Morning batch',
    timestampIso: '2026-12-17T08:00:00.000Z',
  });

  // 2 * (4*150 + 1*40) = 2 * 640 = 1280 material + 320 overhead = 1600 total -> 800/unit
  assert.equal(res.materialCostNpr, 1280);
  assert.equal(res.overheadCostNpr, 320);
  assert.equal(res.finishedTotalCostNpr, 1600);
  assert.equal(res.finishedUnitCostNpr, 800);

  const afterWood = res.state.inventory.find((i) => i.id === rawA.id)!;
  const afterScrew = res.state.inventory.find((i) => i.id === rawB.id)!;
  const afterChair = res.state.inventory.find((i) => i.id === finished.id)!;
  assert.equal(afterWood.stockQty, 12);
  assert.equal(afterScrew.stockQty, 8);
  assert.equal(afterChair.stockQty, 2);
  assert.equal(afterChair.weightedAvgCost, 800);

  const tb = computeTrialBalance(res.state.accounts, res.state.journalEntries);
  assert.equal(tb.isBalanced, true);
  const invGl = tb.rows.find((r) => r.accountCode === '1300')!;
  const valuation = computeInventoryValuation(res.state.inventory, '2026-12-17');
  assert.equal(valuation.totalAssetValue, invGl.netDebit);
});

test('postBomAssembly rejects shortages and circular self-consumption cleanly', () => {
  const { state, rawA, finished } = makeStarterState();
  assert.throws(
    () =>
      postBomAssembly(state, {
        finishedItemId: finished.id,
        buildQty: 10,
        components: [{ itemId: rawA.id, qtyPerUnit: 5 }],
        dateAd: '2026-12-17',
      }),
    /Insufficient stock/i
  );
  assert.throws(
    () =>
      postBomAssembly(state, {
        finishedItemId: finished.id,
        buildQty: 1,
        components: [{ itemId: finished.id, qtyPerUnit: 1 }],
        dateAd: '2026-12-17',
      }),
    /cannot consume itself/i
  );
});
