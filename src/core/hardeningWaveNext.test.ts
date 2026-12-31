import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkOfflineOcrAssets,
  OfflineOcrUnavailableError,
  recognizeImageTextOffline,
  resolveDefaultOcrAssetPaths,
} from './ocrEngine';
import {
  checkRevisionConflict,
  computeChecksum,
  makeEnvelope,
  reconcileNextAssetSeq,
  reconcileSeqByFy,
  stableStringify,
} from '../storage/ledgerMigration';
import {
  clearWorkspaceAtRestKey,
  clearWorkspaceDekBundle,
  generateAtRestSaltBase64,
  getWorkspaceAtRestKey,
  loadWorkspaceDekBundle,
  provisionWorkspaceDekForUsers,
  removeUserDekSlot,
  sealIdbPayload,
  unlockWorkspaceAtRestKey,
  unsealIdbPayload,
  wrapActiveDekForUser,
} from '../storage/ledgerCrypto';
import { createEmptyKoshState } from './emptyLedger';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

test('multi-user DEK envelope lets Owner and Cashier unlock the exact same workspace AES-256-GCM key and revokes removed staff', async () => {
  const mem = createMemoryStorage();
  const wsId = 'ws_multi_dek_test';
  const legacySalt = generateAtRestSaltBase64();

  await provisionWorkspaceDekForUsers({
    workspaceId: wsId,
    users: [
      { userId: 'owner_primary', secret: '1234' },
      { userId: 'staff_cashier_1', secret: '5678' },
    ],
    iterations: 100_000,
    storage: mem,
  });

  const bundle = loadWorkspaceDekBundle(wsId, mem);
  assert.ok(bundle);
  assert.ok(bundle.slots['owner_primary']);
  assert.ok(bundle.slots['staff_cashier_1']);

  const ownerKey = getWorkspaceAtRestKey(wsId);
  assert.ok(ownerKey);
  const sampleLedger = { company: { legalName: 'Kosh Multi-Role Co' }, cash: 95000 };
  const sealedByOwner = await sealIdbPayload(sampleLedger, ownerKey.key, ownerKey.saltBase64);

  // Simulate locking and unlocking with Cashier PIN (different secret, same workspace DEK)
  clearWorkspaceAtRestKey(wsId);
  assert.equal(getWorkspaceAtRestKey(wsId), null);

  const cashierUnlock = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'staff_cashier_1',
    secret: '5678',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(cashierUnlock.ok, true);
  if (cashierUnlock.ok) assert.equal(cashierUnlock.mode, 'DEK_UNWRAPPED');

  const cashierKey = getWorkspaceAtRestKey(wsId);
  assert.ok(cashierKey);
  const unsealedByCashier = await unsealIdbPayload(sealedByOwner, cashierKey.key);
  assert.equal(unsealedByCashier.ok, true);
  if (unsealedByCashier.ok) {
    assert.deepEqual(unsealedByCashier.value, sampleLedger);
  }

  // Wrong PIN is rejected
  const wrongPin = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'staff_cashier_1',
    secret: '0000',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(wrongPin.ok, false);
  if (!wrongPin.ok) assert.equal(wrongPin.mode, 'WRONG_KEY');

  // Re-unlock as owner, add auditor slot, and verify auditor can unlock
  await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'owner_primary',
    secret: '1234',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  const wrappedAuditor = await wrapActiveDekForUser({
    workspaceId: wsId,
    userId: 'staff_auditor_1',
    secret: '4321',
    iterations: 100_000,
    storage: mem,
  });
  assert.equal(wrappedAuditor, true);

  // Revoke cashier slot and verify cashier can no longer unlock
  assert.equal(removeUserDekSlot(wsId, 'staff_cashier_1', mem), true);
  const revokedRes = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'staff_cashier_1',
    secret: '5678',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(revokedRes.ok, false);
  if (!revokedRes.ok) assert.equal(revokedRes.mode, 'NO_DEK_SLOT');

  // Recovery key slot can unwrap DEK and re-wrap owner_primary with a new PIN
  clearWorkspaceDekBundle(wsId, mem);
  clearWorkspaceAtRestKey(wsId);
  await provisionWorkspaceDekForUsers({
    workspaceId: wsId,
    users: [
      { userId: 'owner_primary', secret: '1234' },
      { userId: '__recovery_key__', secret: 'ABCD2345EFGH6789' },
    ],
    iterations: 100_000,
    storage: mem,
  });
  await sealIdbPayload({ balance: 999 }, getWorkspaceAtRestKey(wsId)!.key, getWorkspaceAtRestKey(wsId)!.saltBase64);
  clearWorkspaceAtRestKey(wsId);
  const recoveryUnlock = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: '__recovery_key__',
    secret: 'ABCD2345EFGH6789',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(recoveryUnlock.ok, true);
  assert.equal(
    await wrapActiveDekForUser({
      workspaceId: wsId,
      userId: 'owner_primary',
      secret: '9876',
      iterations: 100_000,
      storage: mem,
    }),
    true
  );
  clearWorkspaceAtRestKey(wsId);
  const newOwnerUnlock = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'owner_primary',
    secret: '9876',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(newOwnerUnlock.ok, true);

  // Clearing DEK bundle drops back gracefully to LEGACY_DIRECT for older vaults
  clearWorkspaceDekBundle(wsId, mem);
  assert.equal(loadWorkspaceDekBundle(wsId, mem), null);
  const legacyRes = await unlockWorkspaceAtRestKey({
    workspaceId: wsId,
    userId: 'owner_primary',
    secret: '1234',
    legacySalt,
    legacyIterations: 100_000,
    storage: mem,
  });
  assert.equal(legacyRes.ok, true);
  if (legacyRes.ok) assert.equal(legacyRes.mode, 'LEGACY_DIRECT');

  clearWorkspaceAtRestKey(wsId);
});

test('offline OCR probe rejects SPA HTML fallbacks and missing offline packs without remote CDN calls', async () => {
  const paths = resolveDefaultOcrAssetPaths('/kosh/');
  assert.equal(paths.workerPath, '/kosh/ocr/worker.min.js');
  assert.equal(paths.corePath, '/kosh/ocr/tesseract-core.wasm.js');
  assert.equal(paths.langPath, '/kosh/ocr');

  // SPA dev/static servers often return HTTP 200 text/html for missing paths — must NOT treat as worker script!
  const htmlFallbackRes = await checkOfflineOcrAssets({
    isOnline: true,
    fetchImpl: async () =>
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
  });
  assert.equal(htmlFallbackRes.ready, false);
  assert.equal(htmlFallbackRes.code, 'LOCAL_ASSETS_MISSING');

  // Offline without cached /ocr/ assets -> OFFLINE_NO_ASSETS
  const offlineRes = await checkOfflineOcrAssets({
    isOnline: false,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(offlineRes.ready, false);
  assert.equal(offlineRes.code, 'OFFLINE_NO_ASSETS');

  // Valid JS worker script present -> ready: true
  const readyRes = await checkOfflineOcrAssets({
    isOnline: false,
    fetchImpl: async () =>
      new Response('// worker', {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      }),
  });
  assert.equal(readyRes.ready, true);

  // recognizeImageTextOffline throws typed OfflineOcrUnavailableError cleanly before touching DOM/worker
  await assert.rejects(
    () =>
      recognizeImageTextOffline({} as HTMLCanvasElement, 'PRODUCT', undefined, {
        isOnline: false,
        fetchImpl: async () => new Response('', { status: 404 }),
      }),
    (err: unknown) =>
      err instanceof OfflineOcrUnavailableError && err.code === 'OFFLINE_NO_ASSETS'
  );
});

test('ledgerMigration sequence reconciliation, stable checksums, and revision conflict detection stay deterministic', async () => {
  const reconciled = reconcileSeqByFy({ '2082/83': 2 }, ['SI-2082/83-0007', 'SI-2083/84-0003']);
  assert.equal(reconciled['2082/83'], 8);
  assert.equal(reconciled['2083/84'], 4);

  assert.equal(reconcileNextAssetSeq(1, [{ assetCode: 'FA-0009' }, { assetCode: 'FA-0004' }]), 10);

  assert.equal(stableStringify({ b: 2, a: 1, skip: undefined }), '{"a":1,"b":2}');

  const state = createEmptyKoshState();
  const c1 = await computeChecksum(state);
  const c2 = await computeChecksum({ ...state });
  assert.equal(c1, c2);

  const env = await makeEnvelope(state, 'tab_1', '2026-01-01T00:00:00Z', 4);
  assert.equal(env.revision, 4);
  assert.equal(env.checksum, c1);

  assert.equal(checkRevisionConflict(undefined, 5), false);
  assert.equal(checkRevisionConflict(4, 4), false);
  assert.equal(checkRevisionConflict(4, 5), true);
});
