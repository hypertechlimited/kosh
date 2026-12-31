import assert from 'node:assert/strict';
import test from 'node:test';
import {
  biometricDekSlotId,
  detectBiometricCapabilities,
  isValidBiometricRecord,
  loadBiometricCredentials,
  removeBiometricCredential,
  touchBiometricCredential,
  upsertBiometricCredential,
  type BiometricCredentialRecord,
} from './biometricVault';
import {
  clearWorkspaceAtRestKey,
  clearWorkspaceDekBundle,
  generateAtRestSaltBase64,
  provisionWorkspaceDekForUsers,
  removeUserDekSlot,
  unlockWorkspaceAtRestKey,
  wrapActiveDekForUser,
} from '../storage/ledgerCrypto';

function makeMemoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

test('biometricVault registry validates, isolates users, and revokes cleanly', () => {
  const mem = makeMemoryStorage();
  const wsId = 'ws_bio_test';

  const ownerRec: BiometricCredentialRecord = {
    credentialIdBase64: 'AQIDBA==',
    userId: 'owner_primary',
    label: 'Owner Phone',
    rpId: 'kosh.local',
    prfSaltBase64: 'BQYHCA==',
    prfEnabled: true,
    createdAtIso: '2026-12-31T00:00:00.000Z',
  };
  assert.equal(isValidBiometricRecord(ownerRec), true);
  assert.equal(isValidBiometricRecord({ userId: 'bad' }), false);

  upsertBiometricCredential(wsId, ownerRec, mem);
  assert.equal(loadBiometricCredentials(wsId, mem).length, 1);
  assert.equal(biometricDekSlotId('owner_primary'), 'bio_owner_primary');

  touchBiometricCredential(wsId, 'owner_primary', '2026-12-31T02:00:00.000Z', mem);
  assert.equal(
    loadBiometricCredentials(wsId, mem)[0]?.lastUsedAtIso,
    '2026-12-31T02:00:00.000Z'
  );

  // Corrupted storage degrades safely to empty array
  mem.setItem(`kosh_bio_creds_v1_${wsId}_corrupt`, '{not-json');
  assert.deepEqual(loadBiometricCredentials(`${wsId}_corrupt`, mem), []);

  // Revoke removes only the target user
  const cashierRec: BiometricCredentialRecord = { ...ownerRec, userId: 'staff_1', label: 'Counter Tab' };
  upsertBiometricCredential(wsId, cashierRec, mem);
  assert.equal(loadBiometricCredentials(wsId, mem).length, 2);
  removeBiometricCredential(wsId, 'owner_primary', mem);
  const remaining = loadBiometricCredentials(wsId, mem);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0]?.userId, 'staff_1');
});

test('biometric PRF secret wraps and unwraps workspace DEK slot without touching PIN slot', async () => {
  const mem = makeMemoryStorage();
  const wsId = 'ws_bio_dek';
  const legacySalt = generateAtRestSaltBase64();
  const prfSecret = Buffer.alloc(32, 0x5a).toString('base64');
  const bioSlot = biometricDekSlotId('owner_primary');

  await provisionWorkspaceDekForUsers({
    workspaceId: wsId,
    users: [{ userId: 'owner_primary', secret: '2580' }],
    iterations: 100_000,
    storage: mem,
  });

  const wrapped = await wrapActiveDekForUser({
    workspaceId: wsId,
    userId: bioSlot,
    secret: prfSecret,
    iterations: 100_000,
    storage: mem,
  });
  assert.equal(wrapped, true);

  clearWorkspaceAtRestKey(wsId);

  // Wrong PRF secret fails cleanly
  const bad = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: bioSlot,
    secret: Buffer.alloc(32, 0x01).toString('base64'),
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(bad.ok, false);

  // Matching PRF secret unlocks DEK
  const good = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: bioSlot,
    secret: prfSecret,
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(good.ok, true);
  if (good.ok) assert.equal(good.mode, 'DEK_UNWRAPPED');

  // Revoking bio slot leaves PIN slot intact
  assert.equal(removeUserDekSlot(wsId, bioSlot, mem), true);
  clearWorkspaceAtRestKey(wsId);
  const pinStillWorks = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'owner_primary',
    secret: '2580',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(pinStillWorks.ok, true);

  clearWorkspaceDekBundle(wsId, mem);
  clearWorkspaceAtRestKey(wsId);
});

test('detectBiometricCapabilities degrades honestly in non-browser Node runtime', async () => {
  const caps = await detectBiometricCapabilities();
  assert.equal(caps.supported, false);
  assert.equal(caps.reason, 'NO_WEBAUTHN');
});
