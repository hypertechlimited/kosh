import test from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_MODE_PRESETS } from '../customization';
import { computeTrialBalance } from '../doubleEntry';
import { verifyAuditChain } from '../irdEngine';
import { canPerformAction, EDITABLE_MATRIX_ACTIONS } from '../security';
import { createInitialKoshState } from '../../test-fixtures/seedData';
import { createConstructionProject, recordProjectCost, recordProjectMuster } from '../verticals/constructionEngine';
import { recordDailyVerticalEntry, updateDailyVerticalStatus } from '../verticals/dailyVerticalsEngine';
import { recordFuelPumpShift } from '../verticals/petrolPumpEngine';
import { advanceRestaurantOrderStatus, createRestaurantOrder } from '../verticals/restaurantEngine';
import {
  approveAndPostVoucherDraft,
  buildPendingDraftCandidates,
  dismissVoucherDraft,
  generatePendingVoucherDrafts,
} from '../verticals/voucherBridge';
import {
  buildPluginAuditProjection,
  executeEnabledAuditPlugs,
  resetPluginCircuit,
  syncPluginsForBusinessMode,
} from './harness';
import { evaluateDeclarativeRulesCore, runSandboxedRuleValidator } from './ruleSandbox';
import {
  MAX_FINDINGS_PER_PLUGIN,
  PluginCircuitBreaker,
  PluginRuleWorkerPool,
  scopeProjectionForCapabilities,
} from './sandboxRuntime';
import type { KoshPluginDefinition } from './types';

test('All 12 business mode presets exist and sync recommended plugins cleanly', () => {
  const keys = Object.keys(BUSINESS_MODE_PRESETS);
  assert.equal(keys.length, 12);
  const base = createInitialKoshState();
  const synced = syncPluginsForBusinessMode(
    base,
    'PETROL_PUMP',
    BUSINESS_MODE_PRESETS.PETROL_PUMP.recommendedPluginIds
  );
  assert.equal(synced.state.company.businessMode, 'PETROL_PUMP');
  assert.ok(synced.state.company.enabledPluginIds?.includes('plug-petrol-pump-ops'));
  assert.ok(synced.state.company.enabledPluginIds?.includes('plug-fleet-fuel-log'));
  assert.equal(verifyAuditChain(synced.state.auditLogs).valid, true);
});

test('Granular vertical RBAC enforces least privilege across roles', () => {
  assert.equal(EDITABLE_MATRIX_ACTIONS.some((a) => a.id === 'VERTICAL_POST_DRAFT'), true);
  assert.equal(canPerformAction('OWNER', 'VERTICAL_POST_DRAFT'), true);
  assert.equal(canPerformAction('ACCOUNTANT', 'VERTICAL_POST_DRAFT'), true);
  assert.equal(canPerformAction('CASHIER', 'VERTICAL_POST_DRAFT'), false);
  assert.equal(canPerformAction('CASHIER', 'VERTICAL_FUEL_OPS'), true);
  assert.equal(canPerformAction('CASHIER', 'VERTICAL_RESTAURANT_OPS'), true);
  assert.equal(canPerformAction('CASHIER', 'VERTICAL_PROJECT_OPS'), false);
  assert.equal(canPerformAction('STOREKEEPER', 'VERTICAL_BATCH_OPS'), true);
  assert.equal(canPerformAction('STOREKEEPER', 'VERTICAL_PROJECT_OPS'), true);
  assert.equal(canPerformAction('STOREKEEPER', 'VERTICAL_POST_DRAFT'), false);
  assert.equal(canPerformAction('AUDITOR', 'VERTICAL_FUEL_OPS'), false);
  assert.equal(canPerformAction('AUDITOR', 'VERTICAL_POST_DRAFT'), false);
});

test('Capability-scoped projection hides unrequested slices and stays frozen', () => {
  const state = createInitialKoshState();
  const base = buildPluginAuditProjection(state);

  const emptyScoped = scopeProjectionForCapabilities(base, ['render:print-footer']);
  assert.equal(Object.isFrozen(emptyScoped), true);
  assert.equal(emptyScoped.inventory.length, 0);
  assert.equal(emptyScoped.invoiceSummaries.length, 0);
  assert.equal(emptyScoped.creditExposure.length, 0);
  assert.equal(emptyScoped.verticalSummary, undefined);

  const ledgerOnly = scopeProjectionForCapabilities(base, ['read:ledger']);
  assert.ok(ledgerOnly.inventory.length > 0);
  assert.equal(ledgerOnly.verticalSummary, undefined);

  const auditScoped = scopeProjectionForCapabilities(base, ['verify:audit']);
  assert.ok(auditScoped.verticalSummary !== undefined);
});

test('Circuit breaker trips after threshold, recovers via HALF_OPEN probe, and resets cleanly', () => {
  const cb = new PluginCircuitBreaker({ failureThreshold: 3, cooldownMs: 500 });
  assert.equal(cb.canExecute('p1', 100), true);
  cb.recordFailure('p1', new Error('boom 1'), 2, { nowMs: 100 });
  cb.recordFailure('p1', new Error('boom 2'), 2, { nowMs: 110 });
  assert.equal(cb.canExecute('p1', 120), true);
  cb.recordFailure('p1', new Error('boom 3'), 2, { nowMs: 130, isTimeout: true });

  assert.equal(cb.getSnapshot('p1').state, 'OPEN');
  assert.equal(cb.getSnapshot('p1').totalTimeouts, 1);
  assert.equal(cb.canExecute('p1', 200), false);

  // Cooldown elapsed -> HALF_OPEN probe allowed
  assert.equal(cb.canExecute('p1', 700), true);
  assert.equal(cb.getSnapshot('p1').state, 'HALF_OPEN');

  // Probe success closes circuit
  cb.recordSuccess('p1', 1);
  assert.equal(cb.getSnapshot('p1').state, 'CLOSED');
  assert.equal(cb.getSnapshot('p1').consecutiveFailures, 0);

  // Manual reset clears history
  cb.recordFailure('p1', new Error('again'), 1, { nowMs: 800 });
  cb.reset('p1');
  assert.equal(cb.getSnapshot('p1').totalFailures, 0);
});

test('Harness trips circuit breaker on repeated plugin faults and caps output count', () => {
  resetPluginCircuit();
  const base = createInitialKoshState();
  const noisy: KoshPluginDefinition = {
    manifest: {
      id: 'plug-noisy-audit-test',
      name: 'Noisy Audit',
      nameNe: 'परीक्षण',
      version: '1.0.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['verify:audit'],
      description: 'Emits >50 findings',
      descriptionNe: 'परीक्षण',
      sandboxed: true,
    },
    runAuditCheck: () =>
      Array.from({ length: 80 }, (_, idx) => ({
        code: `NOISE-${idx}`,
        severity: 'PASS' as const,
        title: `Finding ${idx}`,
        detail: 'Synthetic cap test',
      })),
  };

  const crashing: KoshPluginDefinition = {
    manifest: {
      id: 'plug-crash-audit-test',
      name: 'Crashing Audit',
      nameNe: 'त्रुटि',
      version: '1.0.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['verify:audit'],
      description: 'Always throws',
      descriptionNe: 'त्रुटि',
      sandboxed: true,
    },
    runAuditCheck: () => {
      throw new Error('forced fault');
    },
  };

  base.company.enabledPluginIds = ['plug-noisy-audit-test', 'plug-crash-audit-test'];
  const firstRun = executeEnabledAuditPlugs(base, [noisy, crashing]);
  const noisyFindings = firstRun.filter((f) => f.pluginId === 'plug-noisy-audit-test');
  assert.equal(noisyFindings.length, MAX_FINDINGS_PER_PLUGIN);

  executeEnabledAuditPlugs(base, [noisy, crashing]);
  executeEnabledAuditPlugs(base, [noisy, crashing]);
  const fourthRun = executeEnabledAuditPlugs(base, [noisy, crashing]);
  assert.ok(
    fourthRun.some((f) => f.pluginId === 'plug-crash-audit-test' && f.code === 'PLUG-CIRCUIT-OPEN')
  );
  resetPluginCircuit();
});

test('Pooled rule worker falls back cleanly in Node and evaluates rules deterministically', async () => {
  const pool = new PluginRuleWorkerPool(evaluateDeclarativeRulesCore, 2);
  const res = await pool.run(
    [
      {
        kind: 'CASH_LIMIT',
        code: 'RULE-CASH-CAP',
        thresholdNpr: 10000,
        severity: 'BLOCK',
        title: 'Cash cap exceeded',
      },
    ],
    {
      fiscalYear: '2083/84',
      paymentMode: 'CASH',
      taxableAmount: 15000,
      vatAmount: 1950,
      totalAmount: 16950,
      buyerPan: '',
      itemCount: 1,
    },
    'test-pack'
  );
  assert.equal(res.findings.length, 1);
  assert.equal(res.findings[0].severity, 'BLOCK');
  pool.dispose();

  const wrapped = await runSandboxedRuleValidator(
    [
      {
        kind: 'MIN_ITEM_COUNT',
        code: 'RULE-MIN',
        minCount: 2,
        severity: 'WARN',
        title: 'Need at least 2 items',
      },
    ],
    {
      fiscalYear: '2083/84',
      paymentMode: 'BANK_QR',
      taxableAmount: 500,
      vatAmount: 65,
      totalAmount: 565,
      buyerPan: '',
      itemCount: 1,
    },
    'test-pack-2'
  );
  assert.equal(wrapped.findings.length, 1);
  resetPluginCircuit();
});

test('Voucher bridge proposes balanced Dr=Cr drafts across verticals, posts to GL, and prevents duplicates', () => {
  let state = createInitialKoshState();
  const baseJournals = state.journalEntries.length;

  // 1. Fuel pump shift with small cash shortage
  state = recordFuelPumpShift(state, {
    shiftLabel: 'MORNING',
    nozzleCode: 'N-1',
    fuelType: 'PETROL',
    operatorName: 'Sita',
    openingMeter: 1000,
    closingMeter: 1100,
    testingLiters: 0,
    ratePerLiter: 160,
    creditFleetAmount: 3000,
    digitalQrAmount: 5000,
    cashCollected: 7900, // 100 shortage -> Dr 5060
  }).state;

  // 2. Restaurant order billed with VAT
  const ord = createRestaurantOrder(state, {
    channel: 'DINE_IN',
    tableLabel: 'T-2',
    applyServiceCharge: false,
    applyVat: true,
    items: [{ name: 'Momo', category: 'Food', qty: 2, unitPrice: 200 }],
  });
  state = advanceRestaurantOrderStatus(ord.state, {
    orderId: ord.order.id,
    nextStatus: 'BILLED',
    paymentMode: 'BANK_QR',
  }).state;

  // 3. Construction project cost & muster
  const proj = createConstructionProject(state, {
    name: 'Ringroad Drain',
    clientName: 'Metro Office',
    location: 'Kathmandu',
    contractValue: 500000,
    budgetAmount: 350000,
  });
  state = recordProjectCost(proj.state, {
    projectId: proj.project.id,
    category: 'MATERIAL',
    description: 'Cement 50 bags',
    quantity: 50,
    unit: 'bag',
    unitRate: 700,
  }).state;
  state = recordProjectMuster(state, {
    projectId: proj.project.id,
    crewLabel: 'Mason Team',
    workerCount: 4,
    dailyWageRate: 1200,
    paidStatus: 'PAYABLE',
  }).state;

  // 4. Daily services (Dairy procurement + Salon settled revenue)
  const dairy = recordDailyVerticalEntry(state, {
    kind: 'DAIRY_COLLECTION',
    partyOrCustomer: 'Ram Farmer',
    subject: 'Cow milk 20L',
    quantity: 20,
    unit: 'L',
    unitRate: 65,
  });
  state = updateDailyVerticalStatus(dairy.state, {
    recordId: dairy.record.id,
    status: 'SETTLED',
  });
  const salon = recordDailyVerticalEntry(state, {
    kind: 'SALON_BOOKING',
    partyOrCustomer: 'Walk-in',
    subject: 'Haircut',
    quantity: 1,
    unit: 'visit',
    unitRate: 400,
  });
  state = updateDailyVerticalStatus(salon.state, {
    recordId: salon.record.id,
    status: 'SETTLED',
  });

  // Propose drafts
  assert.equal(buildPendingDraftCandidates(state).length, 6);
  const proposed = generatePendingVoucherDrafts(state, { actor: 'Owner' });
  state = proposed.state;
  assert.equal(proposed.created.length, 6);

  // Re-scanning is idempotent
  const secondScan = generatePendingVoucherDrafts(state, { actor: 'Owner' });
  assert.equal(secondScan.created.length, 0);

  // Every draft is balanced
  for (const d of proposed.created) {
    const dr = d.lines.reduce((s, l) => s + l.debit, 0);
    const cr = d.lines.reduce((s, l) => s + l.credit, 0);
    assert.equal(Math.round(dr * 100), Math.round(cr * 100));
  }

  // Approve & post the fuel shift draft
  const fuelDraft = proposed.created.find((d) => d.sourceEntityType === 'FUEL_SHIFT');
  assert.ok(fuelDraft);
  const posted = approveAndPostVoucherDraft(state, fuelDraft.id, { actor: 'Accountant' });
  state = posted.state;
  assert.match(posted.voucherNo, /^JV-/);
  assert.equal(state.journalEntries.length, baseJournals + 1);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);

  // Double-post must throw
  assert.throws(() => approveAndPostVoucherDraft(state, fuelDraft.id, { actor: 'Accountant' }));

  // Dismiss the salon draft
  const salonDraft = proposed.created.find(
    (d) => d.sourceEntityType === 'DAILY_SERVICE' && d.sourcePluginId === 'plug-salon-appointment-ops'
  );
  assert.ok(salonDraft);
  const dismissed = dismissVoucherDraft(state, salonDraft.id, {
    reason: 'Duplicate counter bill',
    actor: 'Owner',
  });
  state = dismissed.state;
  assert.equal(dismissed.draft.status, 'DISMISSED');
  assert.equal(buildPendingDraftCandidates(state).length, 0);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});
