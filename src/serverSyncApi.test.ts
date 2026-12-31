import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const TEST_TOKEN = 'test-sync-bearer-token-9f8e7d6c';

function makeValidEnvelope(label: string) {
  return {
    format: 'KOSH_ENCRYPTED_BACKUP',
    version: 1,
    cipher: 'AES-256-GCM',
    salt: Buffer.from(`salt-${label}`).toString('base64'),
    iv: Buffer.from(`iv-${label}`).toString('base64'),
    ciphertext: Buffer.from(`cipher-payload-${label}`).toString('base64'),
    meta: { note: label, exportedBy: 'test' },
  };
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Failed to acquire free port')));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // server still booting
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for sync server at ${baseUrl}`);
}

function startSyncServer(port: number, dataDir: string, token: string): ChildProcess {
  const tsxBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'tsx');
  const child = spawn(tsxBin, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      KOSH_SYNC_DATA_DIR: dataDir,
      KOSH_SYNC_TOKEN: token,
      KOSH_ALLOWED_ORIGINS: 'https://kosh-owner.github.io',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return child;
}

test('sync server HTTP API enforces auth, revision concurrency, validation, history, and rate limits', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kosh-sync-test-'));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = startSyncServer(port, tempDir, TEST_TOKEN);
  const authHeaders = {
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
  };

  t.after(async () => {
    proc.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
        resolve();
      }, 2000);
      proc.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  await waitForHealth(baseUrl);

  // 1. Health endpoint & production security headers
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
  assert.match(healthRes.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  assert.doesNotMatch(healthRes.headers.get('content-security-policy') ?? '', /firebase|google/i);
  const health = (await healthRes.json()) as { status: string; syncEnabled: boolean; historySupported: boolean; authProvider?: string; cloudBackupSupported?: boolean };
  assert.equal(health.status, 'ok');
  assert.equal(health.syncEnabled, true);
  assert.equal(health.historySupported, true);
  assert.equal(health.authProvider, 'first-party-postgresql');

  // Strict allowlisted CORS preflight for GitHub Pages origin vs rejected unknown origin
  const corsOk = await fetch(`${baseUrl}/api/cloud/auth/login`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://kosh-owner.github.io', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(corsOk.status, 204);
  assert.equal(corsOk.headers.get('access-control-allow-origin'), 'https://kosh-owner.github.io');

  const corsDeny = await fetch(`${baseUrl}/api/cloud/auth/login`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://attacker.example', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(corsDeny.status, 403);
  assert.equal(corsDeny.headers.get('access-control-allow-origin'), null);

  // Cloud routes must fail closed (503 if Cloud SQL unset in isolated test, or 401 without session token)
  const cloudUnauth = await fetch(`${baseUrl}/api/cloud/me`);
  assert.ok(cloudUnauth.status === 401 || cloudUnauth.status === 503);

  // 2. Auth enforcement (missing & wrong token)
  const unauthRes = await fetch(`${baseUrl}/api/sync/shop_a`);
  assert.equal(unauthRes.status, 401);
  const wrongTokRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    headers: { Authorization: 'Bearer wrong-token' },
  });
  assert.equal(wrongTokRes.status, 401);

  // 3. Invalid workspace ID & path traversal attempts
  const badWsRes = await fetch(`${baseUrl}/api/sync/bad..workspace!`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });
  assert.equal(badWsRes.status, 400);

  // 4. Initial GET returns 404 before any snapshot uploaded
  const missRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });
  assert.equal(missRes.status, 404);

  // 5. Malformed JSON returns clean 400 JSON
  const badJsonRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    method: 'PUT',
    headers: authHeaders,
    body: '{not-valid-json',
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = (await badJsonRes.json()) as { error: string };
  assert.match(badJsonBody.error, /JSON/i);

  // 6. Invalid envelope (non-base64 / wrong cipher) rejected with 400
  const badEnvRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      baseRevision: 0,
      envelope: {
        ...makeValidEnvelope('bad'),
        ciphertext: '***not-base64***',
      },
    }),
  });
  assert.equal(badEnvRes.status, 400);

  // 7. PUT revision 1 succeeds with ETag
  const put1Res = await fetch(`${baseUrl}/api/sync/shop_a`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ baseRevision: 0, envelope: makeValidEnvelope('rev1') }),
  });
  assert.equal(put1Res.status, 200);
  assert.equal(put1Res.headers.get('etag'), '"1"');
  const put1 = (await put1Res.json()) as { serverRevision: number };
  assert.equal(put1.serverRevision, 1);

  // 8. GET returns stored ciphertext envelope
  const get1Res = await fetch(`${baseUrl}/api/sync/shop_a`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });
  assert.equal(get1Res.status, 200);
  assert.equal(get1Res.headers.get('etag'), '"1"');
  const get1 = (await get1Res.json()) as { serverRevision: number; envelope: { meta: { note: string } } };
  assert.equal(get1.serverRevision, 1);
  assert.equal(get1.envelope.meta.note, 'rev1');

  // 8b. Matching If-None-Match returns 304 Not Modified (zero payload transfer on mobile/3G)
  const notModRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}`, 'If-None-Match': '"1"' },
  });
  assert.equal(notModRes.status, 304);

  // 8c. Empty If-Match header must NOT be coerced to 0; falls back safely to body.baseRevision
  const emptyIfMatchRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    method: 'PUT',
    headers: { ...authHeaders, 'If-Match': '""' },
    body: JSON.stringify({ baseRevision: -5, envelope: makeValidEnvelope('bad-base') }),
  });
  assert.equal(emptyIfMatchRes.status, 409);

  // 9. Stale baseRevision triggers 409 conflict
  const conflictRes = await fetch(`${baseUrl}/api/sync/shop_a`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ baseRevision: 0, envelope: makeValidEnvelope('stale') }),
  });
  assert.equal(conflictRes.status, 409);
  const conflictBody = (await conflictRes.json()) as { serverRevision: number };
  assert.equal(conflictBody.serverRevision, 1);

  // 10. Revision 2 with matching baseRevision succeeds and archives rev 1
  const put2Res = await fetch(`${baseUrl}/api/sync/shop_a`, {
    method: 'PUT',
    headers: { ...authHeaders, 'If-Match': '"1"' },
    body: JSON.stringify({ baseRevision: 1, envelope: makeValidEnvelope('rev2') }),
  });
  assert.equal(put2Res.status, 200);
  assert.equal(put2Res.headers.get('etag'), '"2"');

  // 10b. Concurrent PUT race with same baseRevision=2: exactly 1 succeeds (rev 3), 3 return 409
  const raceResults = await Promise.all(
    [1, 2, 3, 4].map((idx) =>
      fetch(`${baseUrl}/api/sync/shop_a`, {
        method: 'PUT',
        headers: { ...authHeaders, 'If-Match': '"2"' },
        body: JSON.stringify({ baseRevision: 2, envelope: makeValidEnvelope(`race-${idx}`) }),
      }).then((r) => r.status)
    )
  );
  assert.equal(raceResults.filter((s) => s === 200).length, 1, `expected exactly one 200 in race, got ${raceResults.join(',')}`);
  assert.equal(raceResults.filter((s) => s === 409).length, 3, `expected three 409 conflicts in race, got ${raceResults.join(',')}`);

  // 11. History list contains rev 3 (current) and earlier archived revisions
  const histRes = await fetch(`${baseUrl}/api/sync/shop_a/history`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });
  assert.equal(histRes.status, 200);
  const hist = (await histRes.json()) as {
    currentRevision: number;
    snapshots: Array<{ serverRevision: number; isCurrent: boolean }>;
  };
  assert.equal(hist.currentRevision, 3);
  assert.equal(hist.snapshots.length, 3);
  assert.equal(hist.snapshots[0].serverRevision, 3);
  assert.equal(hist.snapshots[0].isCurrent, true);
  assert.equal(hist.snapshots[2].serverRevision, 1);
  assert.equal(hist.snapshots[2].isCurrent, false);

  // 12. Fetch archived revision 1 directly
  const archRes = await fetch(`${baseUrl}/api/sync/shop_a/history/1`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });
  assert.equal(archRes.status, 200);
  const arch = (await archRes.json()) as { serverRevision: number; envelope: { meta: { note: string } } };
  assert.equal(arch.serverRevision, 1);
  assert.equal(arch.envelope.meta.note, 'rev1');

  // 12b. Corrupt stored snapshot is quarantined (500) rather than silently reset to revision 0
  const corruptFile = path.join(tempDir, 'shop_corrupt.enc.json');
  fs.writeFileSync(corruptFile, '{corrupt-json-payload', 'utf8');
  const corruptPutRes = await fetch(`${baseUrl}/api/sync/shop_corrupt`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ baseRevision: 0, envelope: makeValidEnvelope('recover') }),
  });
  assert.equal(corruptPutRes.status, 500);
  const quarantineFiles = fs
    .readdirSync(tempDir)
    .filter((f) => f.startsWith('shop_corrupt.enc.json.corrupt-') && f.endsWith('.bak'));
  assert.equal(quarantineFiles.length, 1, 'expected corrupt snapshot to be quarantined to .bak');

  // 12c. Failed auth flood trips auth-fail 429 without blocking a valid bearer token
  let gotAuth429 = false;
  for (let i = 0; i < 25; i += 1) {
    const r = await fetch(`${baseUrl}/api/sync/shop_a`, {
      headers: { Authorization: 'Bearer brute-force-wrong' },
    });
    if (r.status === 429) {
      gotAuth429 = true;
      break;
    }
  }
  assert.equal(gotAuth429, true, 'expected auth-fail bucket to return 429 after repeated bad tokens');
  const validAfterFlood = await fetch(`${baseUrl}/api/sync/shop_a`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });
  assert.equal(validAfterFlood.status, 200, 'valid bearer token must remain usable despite bad-token flood');

  // 13. Sliding-window per-IP rate limit eventually returns 429 + Retry-After
  let got429 = false;
  let retryAfter = '';
  for (let i = 0; i < 65; i += 1) {
    const r = await fetch(`${baseUrl}/api/sync/shop_a`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    if (r.status === 429) {
      got429 = true;
      retryAfter = r.headers.get('retry-after') ?? '';
      break;
    }
  }
  assert.equal(got429, true, 'expected 429 rate limit response after >60 sync requests in 60s');
  assert.ok(Number(retryAfter) >= 1, 'expected Retry-After header >= 1');
});
