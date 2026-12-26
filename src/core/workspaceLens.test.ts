import assert from 'node:assert/strict';
import test from 'node:test';
import type { NavSection } from './navigation';
import {
  canSwitchLensFreely,
  getLensMobilePrimaryIds,
  partitionNavByLens,
  resolveEffectiveLens,
} from './workspaceLens';

const ALL_NAV: Array<{ id: NavSection }> = [
  { id: 'overview' },
  { id: 'pos' },
  { id: 'invoices' },
  { id: 'udharo' },
  { id: 'purchases' },
  { id: 'reports' },
  { id: 'compliance' },
  { id: 'advisor' },
];

test('resolveEffectiveLens enforces strict lock for Cashier and Auditor roles', () => {
  assert.equal(resolveEffectiveLens('OWNER', 'CASHIER'), 'SHOP');
  assert.equal(resolveEffectiveLens('ACCOUNTANT', 'CASHIER'), 'SHOP');
  assert.equal(resolveEffectiveLens('SHOP', 'AUDITOR'), 'AUDITOR');
  assert.equal(resolveEffectiveLens('AUTO', 'ACCOUNTANT'), 'ACCOUNTANT');
  assert.equal(resolveEffectiveLens('AUTO', null), 'OWNER');
  assert.equal(resolveEffectiveLens('SHOP', 'OWNER'), 'SHOP');
  assert.equal(canSwitchLensFreely('CASHIER'), false);
  assert.equal(canSwitchLensFreely('AUDITOR'), false);
  assert.equal(canSwitchLensFreely('OWNER'), true);
});

test('partitionNavByLens prioritizes active lens without losing accessible routes', () => {
  const owner = partitionNavByLens(ALL_NAV, 'OWNER', 'OWNER');
  assert.equal(owner.primary[0]?.id, 'overview');
  assert.equal(owner.primary.length + owner.secondary.length, ALL_NAV.length);

  const shop = partitionNavByLens(ALL_NAV, 'SHOP', null);
  assert.equal(shop.primary[0]?.id, 'pos');
  assert.ok(shop.secondary.some((i) => i.id === 'reports'));
  assert.equal(shop.primary.length + shop.secondary.length, ALL_NAV.length);

  const cashier = partitionNavByLens(ALL_NAV, 'SHOP', 'CASHIER');
  assert.deepEqual(
    cashier.primary.map((i) => i.id),
    ['pos', 'invoices']
  );
  assert.equal(cashier.secondary.length, 0);
});

test('getLensMobilePrimaryIds adapts mobile bottom bar strictly within permissions', () => {
  assert.deepEqual(getLensMobilePrimaryIds('SHOP', 'CASHIER'), ['pos', 'invoices']);
  assert.deepEqual(getLensMobilePrimaryIds('ACCOUNTANT', 'ACCOUNTANT'), [
    'overview',
    'invoices',
    'purchases',
    'reports',
  ]);
  assert.deepEqual(getLensMobilePrimaryIds('AUDITOR', 'AUDITOR'), [
    'overview',
    'reports',
    'invoices',
    'compliance',
  ]);
});
