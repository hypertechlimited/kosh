import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyKoshState, isLedgerUnregistered } from './emptyLedger';
import { createFreshBusinessLedger, verifyAuditChain } from './irdEngine';
import {
  attachRecoveryKey,
  changeOwnPin,
  countOwners,
  createPinLockConfig,
  generateRecoveryKey,
  getStaffRoleSummary,
  getStaffUsers,
  pinStorageKey,
  removeStaffPinUser,
  updateStaffPinUser,
  upsertStaffPinUser,
  verifyPinAttempt,
  verifyRecoveryKeyAndResetOwnerPin,
} from './security';

test('createEmptyKoshState starts completely blank with zero demo data', () => {
  const empty = createEmptyKoshState('2026-12-26');
  assert.equal(isLedgerUnregistered(empty), true);
  assert.equal(empty.company.legalName, '');
  assert.equal(empty.company.panVatNo, '');
  assert.equal(empty.company.operatorName, '');
  assert.equal(empty.invoices.length, 0);
  assert.equal(empty.purchases.length, 0);
  assert.equal(empty.parties.length, 0);
  assert.equal(empty.inventory.length, 0);
  assert.equal(empty.journalEntries.length, 0);
  assert.equal(empty.auditLogs.length, 0);
  assert.ok(empty.accounts.length > 0, 'standard Nepal Chart of Accounts must be ready');
});

test('createFreshBusinessLedger persists VAT mode, business mode, balanced opening journal, and marks registered', () => {
  const fresh = createFreshBusinessLedger({
    legalName: 'Pokhara Test Traders Pvt. Ltd.',
    tradeName: 'Pokhara Test',
    panVatNo: '609112233',
    address: 'Pokhara, Kaski',
    phone: '+977-9800000000',
    operatorName: 'Saroj Poudel',
    activeDateAd: '2026-12-26',
    openingCash: 50000,
    openingBank: 25000,
    taxSlabScheme: 'FY_2083_84_UNIFIED',
    isVatRegistered: false,
    businessMode: 'KIRANA_RETAIL',
  });
  assert.equal(isLedgerUnregistered(fresh), false);
  assert.equal(fresh.company.isVatRegistered, false);
  assert.equal(fresh.company.businessMode, 'KIRANA_RETAIL');
  assert.equal(fresh.company.operatorName, 'Saroj Poudel');
  assert.equal(fresh.invoices.length, 0);
  assert.equal(fresh.parties.length, 1);
  assert.equal(fresh.parties[0].id, 'p_walkin');
  assert.equal(fresh.journalEntries.length, 1);
  const openingLines = fresh.journalEntries[0].lines;
  const totalDr = openingLines.reduce((s, l) => s + l.debit, 0);
  const totalCr = openingLines.reduce((s, l) => s + l.credit, 0);
  assert.equal(totalDr, 75000);
  assert.equal(totalCr, 75000);
  assert.equal(verifyAuditChain(fresh.auditLogs).valid, true);
});

test('staff role lifecycle: edit name/role, reset PIN, prevent last owner demotion/removal, and enforce unique PINs', async () => {
  let cfg = await createPinLockConfig('1234', 10, 'Saroj Poudel', true);
  cfg = await upsertStaffPinUser(cfg, { name: 'Sita Rai', role: 'CASHIER', pin: '5678' });
  assert.equal(getStaffUsers(cfg).length, 2);
  assert.equal(countOwners(cfg), 1);

  const sita = getStaffUsers(cfg).find((u) => u.name === 'Sita Rai')!;
  assert.ok(sita);

  // Edit name and promote role without changing PIN
  cfg = await updateStaffPinUser(cfg, {
    id: sita.id,
    name: 'Sita Kumari Rai',
    role: 'ACCOUNTANT',
  });
  const updatedSita = getStaffUsers(cfg).find((u) => u.id === sita.id)!;
  assert.equal(updatedSita.name, 'Sita Kumari Rai');
  assert.equal(updatedSita.role, 'ACCOUNTANT');

  // Existing PIN still works
  const checkOldPin = await verifyPinAttempt(cfg, '5678', Date.now(), { expectedUserId: sita.id });
  assert.equal(checkOldPin.ok, true);
  assert.equal(checkOldPin.matchedUser?.role, 'ACCOUNTANT');

  // Reset PIN rejects duplicate of owner PIN
  await assert.rejects(
    () =>
      updateStaffPinUser(cfg, {
        id: sita.id,
        name: 'Sita Kumari Rai',
        role: 'ACCOUNTANT',
        newPin: '1234',
      }),
    /already assigned/i
  );

  // Reset PIN succeeds with unique PIN
  cfg = await updateStaffPinUser(cfg, {
    id: sita.id,
    name: 'Sita Kumari Rai',
    role: 'AUDITOR',
    newPin: '9988',
  });
  const oldAfterReset = await verifyPinAttempt(cfg, '5678', Date.now(), { expectedUserId: sita.id });
  assert.equal(oldAfterReset.ok, false);
  const newAfterReset = await verifyPinAttempt(cfg, '9988', Date.now(), { expectedUserId: sita.id });
  assert.equal(newAfterReset.ok, true);
  assert.equal(newAfterReset.matchedUser?.role, 'AUDITOR');

  // Cannot demote or remove the last Owner
  await assert.rejects(
    () =>
      updateStaffPinUser(cfg, {
        id: 'owner_primary',
        name: 'Saroj Poudel',
        role: 'ACCOUNTANT',
      }),
    /at least one owner/i
  );
  assert.throws(() => removeStaffPinUser(cfg, 'owner_primary'), /at least one owner/i);

  // Adding a second owner allows demoting/removing one
  cfg = await upsertStaffPinUser(cfg, { name: 'Ramesh Owner', role: 'OWNER', pin: '4321' });
  assert.equal(countOwners(cfg), 2);
  cfg = removeStaffPinUser(cfg, sita.id);
  assert.equal(getStaffUsers(cfg).length, 2);
});

test('changeOwnPin verifies current PIN and rejects duplicates across staff', async () => {
  let cfg = await createPinLockConfig('1234', 10, 'Owner One', false);
  cfg = await upsertStaffPinUser(cfg, { name: 'Cashier One', role: 'CASHIER', pin: '5555' });
  const cashier = getStaffUsers(cfg).find((u) => u.role === 'CASHIER')!;

  await assert.rejects(() => changeOwnPin(cfg, cashier.id, '0000', '7777'), /incorrect/i);
  await assert.rejects(() => changeOwnPin(cfg, cashier.id, '5555', '1234'), /already assigned/i);

  cfg = await changeOwnPin(cfg, cashier.id, '5555', '7777');
  const resOld = await verifyPinAttempt(cfg, '5555', Date.now(), { expectedUserId: cashier.id });
  assert.equal(resOld.ok, false);
  const resNew = await verifyPinAttempt(cfg, '7777', Date.now(), { expectedUserId: cashier.id });
  assert.equal(resNew.ok, true);
  assert.equal(resNew.matchedUser?.id, cashier.id);
});

test('verifyPinAttempt scopes check strictly to expectedUserId when selected', async () => {
  let cfg = await createPinLockConfig('1234', 10, 'Saroj', false);
  cfg = await upsertStaffPinUser(cfg, { name: 'Sita', role: 'CASHIER', pin: '5678' });
  const sita = getStaffUsers(cfg).find((u) => u.name === 'Sita')!;

  // Owner's valid PIN must NOT unlock Sita's selected account
  const crossAttempt = await verifyPinAttempt(cfg, '1234', Date.now(), { expectedUserId: sita.id });
  assert.equal(crossAttempt.ok, false);

  // Any PIN mode (no expectedUserId) still accepts either unique PIN
  const anyAttempt = await verifyPinAttempt(cfg, '5678', Date.now());
  assert.equal(anyAttempt.ok, true);
  assert.equal(anyAttempt.matchedUser?.name, 'Sita');

  // Role summaries exist in both English and Nepali
  for (const role of ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR'] as const) {
    assert.ok(getStaffRoleSummary(role, 'en').length > 10);
    assert.ok(getStaffRoleSummary(role, 'ne').length > 10);
  }
});

test('Owner Recovery Key resets forgotten Owner PIN, clears lockout, and scopes keys per workspace', async () => {
  const key = generateRecoveryKey();
  assert.match(key, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  let cfg = await createPinLockConfig('1234', 10, 'Saroj', true);
  cfg = await attachRecoveryKey(cfg, key);
  cfg = { ...cfg, failedAttempts: 5, lockedUntilMs: Date.now() + 60_000 };

  await assert.rejects(
    () => verifyRecoveryKeyAndResetOwnerPin(cfg, 'AAAA-BBBB-CCCC-DDDD', '4321'),
    /incorrect/i
  );

  // Hyphens/lowercase should normalize cleanly
  const reset = await verifyRecoveryKeyAndResetOwnerPin(cfg, key.toLowerCase().replace(/-/g, ''), '4321');
  assert.equal(reset.failedAttempts, 0);
  assert.equal(reset.lockedUntilMs, 0);

  const oldCheck = await verifyPinAttempt(reset, '1234', Date.now());
  assert.equal(oldCheck.ok, false);
  const newCheck = await verifyPinAttempt(reset, '4321', Date.now());
  assert.equal(newCheck.ok, true);
  assert.equal(newCheck.matchedUser?.role, 'OWNER');

  // Per-workspace storage key scoping keeps default backward compatible
  assert.equal(pinStorageKey(), 'kosh_pin_lock_v1');
  assert.equal(pinStorageKey('default'), 'kosh_pin_lock_v1');
  assert.equal(pinStorageKey('ws_pokhara'), 'kosh_pin_lock_v1::ws_pokhara');
});
