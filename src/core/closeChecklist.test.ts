import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMonthEndCloseChecklist } from './closeChecklist';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('buildMonthEndCloseChecklist computes deterministic readiness items matching ledger state', () => {
  const state = createInitialKoshState();
  const summary = buildMonthEndCloseChecklist(state, '2026-12-17');

  assert.equal(summary.items.length, 11);
  assert.equal(
    summary.readyCount + summary.attentionCount + summary.blockerCount,
    summary.items.length
  );

  const tbItem = summary.items.find((i) => i.id === 'trial-balance');
  const auditItem = summary.items.find((i) => i.id === 'audit-chain');
  const preFilingItem = summary.items.find((i) => i.id === 'annex-prefiling');
  assert.equal(tbItem?.status, 'ready', 'initial demo ledger trial balance must be balanced');
  assert.equal(auditItem?.status, 'ready', 'initial demo audit chain must be valid');
  assert.ok(preFilingItem, 'annex-prefiling checklist row must be present');
  assert.notEqual(preFilingItem?.status, 'blocker', 'initial demo ledger must have no pre-filing blockers');

  // Corrupting audit log entryHash must flag audit-chain as a blocker
  const tampered = {
    ...state,
    auditLogs: state.auditLogs.map((l, idx) => (idx === 0 ? { ...l, entryHash: 'deadbeef' } : l)),
  };
  const tamperedSummary = buildMonthEndCloseChecklist(tampered, '2026-12-17');
  assert.equal(tamperedSummary.items.find((i) => i.id === 'audit-chain')?.status, 'blocker');
  assert.ok(tamperedSummary.blockerCount >= 1);
});
