import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  appendEncryptedOp,
  createPairedDevice,
  loadPairedDevices,
  readEncryptedOps,
  revokePairedDevice,
  verifyPairedDeviceBearer,
} from '../serverOps';

test('serverOps pairs scoped device tokens (hashed only), verifies, and revokes immediately', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kosh-ops-'));
  try {
    const { device, rawToken, pairingPayload } = await createPairedDevice(dir, 'ws_shop1', 'Counter B');
    assert.ok(rawToken.startsWith('ksh_'));
    assert.ok(device.tokenHash !== rawToken);
    const parsedPairing = JSON.parse(pairingPayload) as { ws: string; dev: string; tok: string };
    assert.equal(parsedPairing.ws, 'ws_shop1');
    assert.equal(parsedPairing.tok, rawToken);

    // Raw token never stored on disk
    const storedRaw = await fs.readFile(path.join(dir, 'devices', 'ws_shop1.json'), 'utf8');
    assert.equal(storedRaw.includes(rawToken), false);

    // Valid token authenticates
    const matched = await verifyPairedDeviceBearer(dir, 'ws_shop1', `Bearer ${rawToken}`);
    assert.equal(matched?.deviceId, device.deviceId);

    // Cross-workspace token rejected
    const wrongWs = await verifyPairedDeviceBearer(dir, 'ws_other', `Bearer ${rawToken}`);
    assert.equal(wrongWs, null);

    // Revoke kills bearer immediately
    assert.equal(await revokePairedDevice(dir, 'ws_shop1', device.deviceId), true);
    assert.equal(await verifyPairedDeviceBearer(dir, 'ws_shop1', `Bearer ${rawToken}`), null);
    assert.ok((await loadPairedDevices(dir, 'ws_shop1'))[0]?.revokedAtIso);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('serverOps appends idempotent encrypted delta ops with monotonic serverSeq', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kosh-oplog-'));
  try {
    const payload = {
      clientOpId: 'op_001',
      deviceId: 'dev_a',
      iv: Buffer.alloc(12, 1).toString('base64'),
      salt: Buffer.alloc(16, 2).toString('base64'),
      ciphertext: Buffer.from('opaque-cipher').toString('base64'),
    };
    const first = await appendEncryptedOp(dir, 'ws_shop1', payload);
    assert.equal(first.duplicate, false);
    assert.equal(first.op.serverSeq, 1);

    // Duplicate clientOpId is idempotent
    const dup = await appendEncryptedOp(dir, 'ws_shop1', payload);
    assert.equal(dup.duplicate, true);
    assert.equal(dup.op.serverSeq, 1);

    const second = await appendEncryptedOp(dir, 'ws_shop1', { ...payload, clientOpId: 'op_002' });
    assert.equal(second.op.serverSeq, 2);

    const delta = await readEncryptedOps(dir, 'ws_shop1', 1);
    assert.equal(delta.length, 1);
    assert.equal(delta[0]?.clientOpId, 'op_002');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
