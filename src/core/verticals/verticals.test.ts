import assert from 'node:assert/strict';
import test from 'node:test';
import { computeTrialBalance } from '../doubleEntry';
import { verifyAuditChain } from '../irdEngine';
import { createInitialKoshState } from '../../test-fixtures/seedData';
import { BUSINESS_MODE_PRESETS } from '../customization';
import {
  buildPluginAuditProjection,
  executeEnabledAuditPlugs,
  runPluginConformanceSuite,
  syncPluginsForBusinessMode,
} from '../plugins/harness';
import { recordBatchTraceEvent, buildBatchLotSummaries } from './batchTraceEngine';
import {
  addProjectBoqLine,
  createConstructionProject,
  recordProjectCost,
  recordProjectMuster,
  summarizeProject,
} from './constructionEngine';
import {
  computeDairyRatePerLiter,
  recordDailyVerticalEntry,
  summarizeDailyVerticals,
  updateDailyVerticalStatus,
} from './dailyVerticalsEngine';
import {
  recordFleetFuelLog,
  recordFuelPumpShift,
  summarizePetrolAndFuel,
} from './petrolPumpEngine';
import {
  advanceRestaurantOrderStatus,
  createRestaurantOrder,
  summarizeRestaurantOrders,
} from './restaurantEngine';
import { getVerticalOps } from './storeHelpers';

test('Petrol pump shift & fleet fuel calculations enforce meter math, tank dip alerts, and km/L', () => {
  const seed = createInitialKoshState();
  const s1 = recordFuelPumpShift(seed, {
    dateAd: '2026-12-30',
    shiftLabel: 'MORNING',
    nozzleCode: 'nz-01',
    fuelType: 'PETROL',
    operatorName: 'Ram',
    openingMeter: 1000,
    closingMeter: 1210,
    testingLiters: 10,
    ratePerLiter: 170,
    cashCollected: 30000,
    digitalQrAmount: 3500,
    creditFleetAmount: 500,
    tankDipLiters: 4900,
    bookStockLiters: 5000,
    timestampIso: '2026-12-30T08:00:00.000Z',
  });
  assert.equal(s1.shift.shiftNo, 'SH-0001');
  assert.equal(s1.shift.nozzleCode, 'NZ-01');
  assert.equal(s1.shift.soldLiters, 200);
  assert.equal(s1.shift.grossAmount, 34000);
  assert.equal(s1.shift.varianceAmount, 0);
  assert.equal(s1.shift.shrinkageLiters, -100);

  assert.throws(() =>
    recordFuelPumpShift(s1.state, {
      shiftLabel: 'EVENING',
      nozzleCode: 'NZ-01',
      fuelType: 'PETROL',
      operatorName: 'Ram',
      openingMeter: 500,
      closingMeter: 400,
      ratePerLiter: 170,
      cashCollected: 0,
    })
  );

  const f1 = recordFleetFuelLog(s1.state, {
    dateAd: '2026-12-30',
    vehicleNo: 'ba 2 kha 4410',
    driverName: 'Hari',
    fuelType: 'DIESEL',
    liters: 40,
    ratePerLiter: 155,
    odometerStartKm: 10000,
    odometerEndKm: 10120,
    purpose: 'Site gravel haul',
    timestampIso: '2026-12-30T09:00:00.000Z',
  });
  assert.equal(f1.entry.distanceKm, 120);
  assert.equal(f1.entry.efficiencyKmPerL, 3);
  assert.equal(f1.entry.totalCost, 6200);

  const vOps = getVerticalOps(f1.state);
  const sum = summarizePetrolAndFuel(vOps.fuelShifts, vOps.fleetFuelLogs);
  assert.equal(sum.shrinkageAlerts, 1);
  assert.equal(sum.totalLitersSold, 200);
  assert.equal(sum.avgFleetKmPerL, 3);
});

test('Construction project tracking computes budget burn, BOQ, and labor muster rolls accurately', () => {
  const seed = createInitialKoshState();
  const p = createConstructionProject(seed, {
    dateAd: '2026-12-30',
    name: 'Ring Road Culvert',
    clientName: 'Ward 9 Office',
    location: 'Lalitpur',
    contractValue: 1500000,
    budgetAmount: 100000,
    timestampIso: '2026-12-30T08:00:00.000Z',
  });
  const b = addProjectBoqLine(p.state, {
    projectId: p.project.id,
    code: 'BOQ-01',
    description: 'Concrete M25',
    unit: 'Cu.m',
    plannedQty: 10,
    unitRate: 12000,
  });
  const c = recordProjectCost(b.state, {
    projectId: p.project.id,
    dateAd: '2026-12-30',
    category: 'MATERIAL',
    description: 'OPC Cement',
    quantity: 100,
    unit: 'Bags',
    unitRate: 780,
    batchNo: 'cem-01',
  });
  const m = recordProjectMuster(c.state, {
    projectId: p.project.id,
    dateAd: '2026-12-30',
    crewLabel: 'Mason Crew',
    workerCount: 10,
    dailyWageRate: 1100,
    overtimeAmount: 500,
    paidStatus: 'PAYABLE',
  });

  const vOps = getVerticalOps(m.state);
  const sum = summarizeProject(vOps.projects[0]!, vOps.projectCosts, vOps.projectMusters);
  assert.equal(sum.directCostTotal, 78000);
  assert.equal(sum.laborMusterTotal, 11500);
  assert.equal(sum.totalSpent, 89500);
  assert.equal(sum.remainingBudget, 10500);
  assert.equal(sum.isNearBudget, true);
  assert.equal(sum.isOverBudget, false);
  assert.equal(sum.boqPlannedTotal, 120000);
});

test('Restaurant orders calculate service charge + 13% VAT and enforce KOT state transitions', () => {
  const seed = createInitialKoshState();
  const o = createRestaurantOrder(seed, {
    dateAd: '2026-12-30',
    channel: 'DINE_IN',
    tableLabel: 'Table 4',
    applyServiceCharge: true,
    applyVat: true,
    items: [
      { name: 'Buff Momo', qty: 2, unitPrice: 200 },
      { name: 'Veg Thukpa', qty: 1, unitPrice: 200 },
    ],
  });
  assert.equal(o.order.subtotal, 600);
  assert.equal(o.order.serviceCharge, 60);
  assert.equal(o.order.vatAmount, 85.8);
  assert.equal(o.order.totalAmount, 745.8);

  const prep = advanceRestaurantOrderStatus(o.state, { orderId: o.order.id, nextStatus: 'PREPARING' });
  const billed = advanceRestaurantOrderStatus(prep.state, {
    orderId: o.order.id,
    nextStatus: 'BILLED',
    paymentMode: 'BANK_QR',
  });
  assert.equal(billed.order.status, 'BILLED');
  assert.throws(() =>
    advanceRestaurantOrderStatus(billed.state, { orderId: o.order.id, nextStatus: 'OPEN' })
  );

  const sum = summarizeRestaurantOrders(getVerticalOps(billed.state).restaurantOrders);
  assert.equal(sum.billedOrders, 1);
  assert.equal(sum.totalRevenue, 745.8);
  assert.equal(sum.avgTicketValue, 745.8);
});

test('Batch traceability computes FEFO expiry buckets, balances, and recall affected parties', () => {
  const seed = createInitialKoshState();
  const e1 = recordBatchTraceEvent(seed, {
    dateAd: '2026-12-01',
    batchNo: 'lot-exp',
    sku: 'MED-01',
    itemName: 'Amoxicillin 500mg',
    eventType: 'PROCURED',
    qty: 100,
    unit: 'Box',
    expiryDateAd: '2026-12-15',
    sourceOrParty: 'Himal Pharma',
  });
  const e2 = recordBatchTraceEvent(e1.state, {
    dateAd: '2026-12-05',
    batchNo: 'lot-exp',
    sku: 'MED-01',
    itemName: 'Amoxicillin 500mg',
    eventType: 'SOLD',
    qty: 35,
    unit: 'Box',
    sourceOrParty: 'Everest Clinic',
  });
  const e3 = recordBatchTraceEvent(e2.state, {
    dateAd: '2026-12-10',
    batchNo: 'lot-30d',
    sku: 'MED-02',
    itemName: 'Paracetamol Syrup',
    eventType: 'PROCURED',
    qty: 50,
    unit: 'Bottle',
    expiryDateAd: '2027-01-10',
    sourceOrParty: 'Nepal Drugs',
  });
  const lots = buildBatchLotSummaries(getVerticalOps(e3.state).batchTraces, '2026-12-30');
  const expLot = lots.find((l) => l.batchNo === 'LOT-EXP');
  const critLot = lots.find((l) => l.batchNo === 'LOT-30D');
  assert.ok(expLot);
  assert.equal(expLot.balanceQty, 65);
  assert.equal(expLot.expiryBucket, 'EXPIRED');
  assert.deepEqual(expLot.affectedParties, ['Himal Pharma', 'Everest Clinic']);
  assert.ok(critLot);
  assert.equal(critLot.expiryBucket, 'CRITICAL_30D');
});

test('Daily vertical services calculate dairy Fat/SNF rate and track workflow statuses', () => {
  const seed = createInitialKoshState();
  const rate = computeDairyRatePerLiter(4.5, 8.5);
  assert.equal(rate, 71.5);

  const d = recordDailyVerticalEntry(seed, {
    kind: 'DAIRY_COLLECTION',
    dateAd: '2026-12-30',
    partyOrCustomer: 'Sita Devi',
    subject: 'Buffalo Morning',
    quantity: 10,
    unitRate: 0,
    metricA: 4.5,
    metricB: 8.5,
  });
  assert.equal(d.record.unitRate, 71.5);
  assert.equal(d.record.amount, 715);

  const next = updateDailyVerticalStatus(d.state, { recordId: d.record.id, status: 'SETTLED' });
  const sum = summarizeDailyVerticals(getVerticalOps(next).dailyRecords);
  assert.equal(sum.totalCount, 1);
  assert.equal(sum.openCount, 0);
  assert.equal(sum.totalAmount, 715);
});

test('Vertical ops never mutate sealed GL Trial Balance or invoice sequence, and plugins audit cleanly', () => {
  const seed = createInitialKoshState();
  const tbBefore = computeTrialBalance(seed.accounts, seed.journalEntries);
  const seqBefore = JSON.stringify(seed.nextInvoiceSeqByFy);

  let s = recordFuelPumpShift(seed, {
    dateAd: '2026-12-30',
    shiftLabel: 'MORNING',
    nozzleCode: 'NZ-02',
    fuelType: 'DIESEL',
    operatorName: 'Suman',
    openingMeter: 100,
    closingMeter: 200,
    ratePerLiter: 155,
    cashCollected: 15500,
    tankDipLiters: 900,
    bookStockLiters: 1000,
  }).state;
  s = recordFleetFuelLog(s, {
    dateAd: '2026-12-30',
    vehicleNo: 'BA 1 PA 9999',
    driverName: 'Kiran',
    fuelType: 'DIESEL',
    liters: 50,
    ratePerLiter: 155,
    odometerStartKm: 1000,
    odometerEndKm: 1100,
    purpose: 'Delivery',
  }).state;
  s = recordBatchTraceEvent(s, {
    dateAd: '2026-12-30',
    batchNo: 'LOT-NEG',
    sku: 'SKU-X',
    itemName: 'Test Item',
    eventType: 'SOLD',
    qty: 5,
    unit: 'Pcs',
  }).state;

  const tbAfter = computeTrialBalance(s.accounts, s.journalEntries);
  assert.equal(tbAfter.isBalanced, true);
  assert.equal(tbAfter.totalDebit, tbBefore.totalDebit);
  assert.equal(tbAfter.totalCredit, tbBefore.totalCredit);
  assert.equal(JSON.stringify(s.nextInvoiceSeqByFy), seqBefore);
  assert.equal(verifyAuditChain(s.auditLogs).valid, true);

  const proj = buildPluginAuditProjection(s);
  assert.equal(Object.isFrozen(proj.verticalSummary), true);
  assert.equal(proj.verticalSummary?.fuelShrinkageAlerts, 1);
  assert.equal(proj.verticalSummary?.negativeBatchLots, 1);

  const findings = executeEnabledAuditPlugs(s);
  assert.ok(findings.some((f) => f.code === 'FUEL-DIP-WARN' && f.severity === 'WARN'));
  assert.ok(findings.some((f) => f.code === 'FLEET-EFF-WARN' && f.severity === 'WARN'));
  assert.ok(findings.some((f) => f.code === 'BATCH-NEG-BAL' && f.severity === 'FAIL'));

  const synced = syncPluginsForBusinessMode(
    s,
    'PETROL_PUMP',
    BUSINESS_MODE_PRESETS.PETROL_PUMP.recommendedPluginIds
  );
  assert.ok(synced.state.company.enabledPluginIds?.includes('plug-petrol-pump-ops'));
  assert.ok(synced.state.company.enabledPluginIds?.includes('plug-fleet-fuel-log'));
  assert.equal(runPluginConformanceSuite(seed).passed, true);
});
