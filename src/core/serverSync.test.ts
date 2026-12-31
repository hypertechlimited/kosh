import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialKoshState } from '../test-fixtures/seedData';
import {
  buildWorkspaceSyncUrl,
  checkSyncServerHealth,
  compareLedgerSnapshots,
  listSyncSnapshotHistory,
  pullEncryptedLedgerFromServer,
  pullSyncHistorySnapshot,
  pushEncryptedLedgerToServer,
  sanitizeWorkspaceIdForSync,
  triggerSafetyBackupDownload,
  validateSyncServerUrl,
} from './serverSync';

test('validateSyncServerUrl validates https, loopback, relative path, and optional LAN HTTP', () => {
  assert.deepEqual(validateSyncServerUrl('/api/sync', { origin: 'https://kosh.example' }), {
    ok: true,
    baseUrl: 'https://kosh.example/api/sync',
  });
  assert.equal(validateSyncServerUrl('https://vault.myshop.com.np/api/sync/').ok, true);
  assert.equal(validateSyncServerUrl('http://localhost:3000/api/sync').ok, true);
  assert.equal(validateSyncServerUrl('http://127.0.0.1:8080/api/sync').ok, true);
  assert.equal(validateSyncServerUrl('http://[::1]:8080/api/sync').ok, true);

  // Remote insecure HTTP & malformed/credential/metadata URLs must fail
  assert.equal(validateSyncServerUrl('http://remote-shop.com/api/sync').ok, false);
  assert.equal(validateSyncServerUrl('https://user:pass@vault.myshop.com/api/sync').ok, false);
  assert.equal(validateSyncServerUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateSyncServerUrl('https://0.0.0.0/api/sync').ok, false);
  assert.equal(validateSyncServerUrl('ftp://vault.myshop.com/sync').ok, false);
  assert.equal(validateSyncServerUrl('not a url').ok, false);
  assert.equal(validateSyncServerUrl('   ').ok, false);

  // Self-hosted LAN HTTP requires explicit opt-in
  assert.equal(validateSyncServerUrl('http://192.168.1.50:3000/api/sync', { allowLocalLanHttp: false }).ok, false);
  assert.equal(validateSyncServerUrl('http://192.168.1.50:3000/api/sync', { allowLocalLanHttp: true }).ok, true);
  assert.equal(validateSyncServerUrl('http://nas.local:8443/api/sync', { allowLocalLanHttp: true }).ok, true);
});

test('sanitizeWorkspaceIdForSync and buildWorkspaceSyncUrl handle safe IDs and force query', () => {
  assert.equal(sanitizeWorkspaceIdForSync('shop-main_01'), 'shop-main_01');
  assert.equal(sanitizeWorkspaceIdForSync('../evil'), 'default');
  assert.equal(
    buildWorkspaceSyncUrl('https://sync.example.com/api/sync', 'shop-1', false),
    'https://sync.example.com/api/sync/shop-1'
  );
  assert.equal(
    buildWorkspaceSyncUrl('https://sync.example.com/api/sync/shop-1', 'shop-1', true),
    'https://sync.example.com/api/sync/shop-1?force=true'
  );
});

test('pushEncryptedLedgerToServer and pullEncryptedLedgerFromServer round-trip zero-knowledge envelope and redact cbmsToken', async () => {
  const state = createInitialKoshState();
  state.company.cbmsToken = 'secret-cbms-bearer-token';

  const remoteStore = new Map<string, { revision: number; updatedAtIso: string; envelope: unknown }>();
  let capturedAuthHeader = '';
  let capturedIfMatch = '';
  let capturedRawBody = '';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    capturedAuthHeader = headers.get('Authorization') ?? '';

    const parsedUrl = new URL(url);
    const workspaceId = parsedUrl.pathname.split('/').pop() ?? 'default';

    if (method === 'PUT') {
      capturedIfMatch = headers.get('If-Match') ?? '';
      capturedRawBody = typeof init?.body === 'string' ? init.body : '';
      const payload = JSON.parse(capturedRawBody) as { baseRevision?: number; envelope: unknown };
      const force = parsedUrl.searchParams.get('force') === 'true';
      const existing = remoteStore.get(workspaceId);

      if (!force && existing && payload.baseRevision !== existing.revision) {
        return new Response(
          JSON.stringify({
            error: 'Revision conflict',
            serverRevision: existing.revision,
            updatedAtIso: existing.updatedAtIso,
            envelope: existing.envelope,
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const nextRev = existing ? existing.revision + 1 : 1;
      const updatedAtIso = '2026-12-21T18:00:00.000Z';
      remoteStore.set(workspaceId, { revision: nextRev, updatedAtIso, envelope: payload.envelope });
      return new Response(JSON.stringify({ serverRevision: nextRev, updatedAtIso }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (method === 'GET') {
      const existing = remoteStore.get(workspaceId);
      if (!existing) {
        return new Response(JSON.stringify({ error: 'Not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          serverRevision: existing.revision,
          updatedAtIso: existing.updatedAtIso,
          envelope: existing.envelope,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Method not allowed', { status: 405 });
  }) as typeof fetch;

  // Initial GET before push returns NOT_FOUND
  const missing = await pullEncryptedLedgerFromServer({
    workspaceId: 'ws-nepal-1',
    endpointUrl: 'https://sync.myshop.com.np/api/sync',
    passphrase: 'VaultPassword#2083',
    bearerToken: 'sync-secret-123',
    fetchImpl: mockFetch,
  });
  assert.equal(missing.status, 'NOT_FOUND');

  // Push revision 0 -> becomes revision 1
  const pushRes = await pushEncryptedLedgerToServer({
    state,
    workspaceId: 'ws-nepal-1',
    endpointUrl: 'https://sync.myshop.com.np/api/sync',
    passphrase: 'VaultPassword#2083',
    bearerToken: 'sync-secret-123',
    baseRevision: 0,
    fetchImpl: mockFetch,
  });
  assert.equal(pushRes.status, 'SYNCED');
  if (pushRes.status === 'SYNCED') {
    assert.equal(pushRes.serverRevision, 1);
  }
  assert.equal(capturedAuthHeader, 'Bearer sync-secret-123');
  assert.equal(capturedIfMatch, '"0"');
  // Plaintext secrets/tokens and ledger rows must never appear unencrypted in request body
  assert.equal(capturedRawBody.includes('secret-cbms-bearer-token'), false);
  assert.equal(capturedRawBody.includes(state.company.address), false);
  const parsedUpload = JSON.parse(capturedRawBody) as { envelope: { format: string; ciphertext: string } };
  assert.equal(parsedUpload.envelope.format, 'KOSH_ENCRYPTED_BACKUP');
  assert.ok(parsedUpload.envelope.ciphertext.length > 64);
  // Original in-memory state keeps its live cbmsToken intact
  assert.equal(state.company.cbmsToken, 'secret-cbms-bearer-token');

  // Stale baseRevision 0 collides with server revision 1 -> CONFLICT
  const conflictRes = await pushEncryptedLedgerToServer({
    state,
    workspaceId: 'ws-nepal-1',
    endpointUrl: 'https://sync.myshop.com.np/api/sync',
    passphrase: 'VaultPassword#2083',
    bearerToken: 'sync-secret-123',
    baseRevision: 0,
    fetchImpl: mockFetch,
  });
  assert.equal(conflictRes.status, 'CONFLICT');
  if (conflictRes.status === 'CONFLICT') {
    assert.equal(conflictRes.serverRevision, 1);
    assert.ok(conflictRes.remoteEnvelope);
  }

  // Force overwrite bypasses baseRevision check and advances to revision 2
  const forcedRes = await pushEncryptedLedgerToServer({
    state,
    workspaceId: 'ws-nepal-1',
    endpointUrl: 'https://sync.myshop.com.np/api/sync',
    passphrase: 'VaultPassword#2083',
    bearerToken: 'sync-secret-123',
    baseRevision: 0,
    forceOverwrite: true,
    fetchImpl: mockFetch,
  });
  assert.equal(forcedRes.status, 'SYNCED');
  if (forcedRes.status === 'SYNCED') {
    assert.equal(forcedRes.serverRevision, 2);
  }

  // Pull with wrong passphrase fails cleanly
  const badDecrypt = await pullEncryptedLedgerFromServer({
    workspaceId: 'ws-nepal-1',
    endpointUrl: 'https://sync.myshop.com.np/api/sync',
    passphrase: 'WrongPassword#2083',
    bearerToken: 'sync-secret-123',
    fetchImpl: mockFetch,
  });
  assert.equal(badDecrypt.status, 'ERROR');

  // Pull with correct passphrase succeeds, verifies audit chain + trial balance, and has no cbmsToken
  const pullOk = await pullEncryptedLedgerFromServer({
    workspaceId: 'ws-nepal-1',
    endpointUrl: 'https://sync.myshop.com.np/api/sync',
    passphrase: 'VaultPassword#2083',
    bearerToken: 'sync-secret-123',
    fetchImpl: mockFetch,
  });
  assert.equal(pullOk.status, 'OK');
  if (pullOk.status === 'OK') {
    assert.equal(pullOk.serverRevision, 2);
    assert.equal(pullOk.restore.valid, true);
    assert.equal(pullOk.restore.state?.company.panVatNo, state.company.panVatNo);
    assert.equal(pullOk.restore.state?.company.cbmsToken, undefined);
    assert.equal(pullOk.restore.summary?.panVatNo, state.company.panVatNo);
  }
});

test('checkSyncServerHealth handles 404 empty, 401 auth failure, 503 disabled, and 200 active', async () => {
  const mkFetch = (status: number, body: Record<string, unknown>) =>
    (async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

  const empty = await checkSyncServerHealth({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    bearerToken: 'tok',
    fetchImpl: mkFetch(404, { error: 'not found' }),
  });
  assert.equal(empty.ok, true);
  assert.equal(empty.hasSnapshot, false);
  assert.equal(empty.serverRevision, 0);

  const authFail = await checkSyncServerHealth({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    bearerToken: 'wrong',
    fetchImpl: mkFetch(401, { error: 'Invalid Bearer token' }),
  });
  assert.equal(authFail.ok, false);
  assert.match(authFail.message, /Bearer token/i);

  const disabled = await checkSyncServerHealth({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    fetchImpl: mkFetch(503, { error: 'Sync disabled' }),
  });
  assert.equal(disabled.ok, false);

  const healthy = await checkSyncServerHealth({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    bearerToken: 'tok',
    fetchImpl: mkFetch(200, { serverRevision: 4 }),
  });
  assert.equal(healthy.ok, true);
  assert.equal(healthy.hasSnapshot, true);
  assert.equal(healthy.serverRevision, 4);
});

test('listSyncSnapshotHistory and pullSyncHistorySnapshot retrieve and decrypt archived revisions', async () => {
  const state = createInitialKoshState();
  let storedEnvelope: unknown = null;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method === 'PUT') {
      const body = JSON.parse(String(init?.body)) as { envelope: unknown };
      storedEnvelope = body.envelope;
      return new Response(
        JSON.stringify({ serverRevision: 2, updatedAtIso: '2026-12-22T02:00:00.000Z' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/history')) {
      return new Response(
        JSON.stringify({
          workspaceId: 'shop-1',
          currentRevision: 2,
          snapshots: [
            {
              serverRevision: 2,
              updatedAtIso: '2026-12-22T02:00:00.000Z',
              byteSize: 2048,
              isCurrent: true,
              meta: { fiscalYear: state.company.fiscalYear },
            },
            {
              serverRevision: 1,
              updatedAtIso: '2026-12-21T02:00:00.000Z',
              byteSize: 1800,
              isCurrent: false,
              meta: { fiscalYear: state.company.fiscalYear },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/history/1')) {
      return new Response(
        JSON.stringify({
          serverRevision: 1,
          updatedAtIso: '2026-12-21T02:00:00.000Z',
          envelope: storedEnvelope,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;

  await pushEncryptedLedgerToServer({
    state,
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    passphrase: 'HistoryPass#2083',
    fetchImpl: mockFetch,
  });

  const hist = await listSyncSnapshotHistory({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    fetchImpl: mockFetch,
  });
  assert.equal(hist.ok, true);
  if (hist.ok) {
    assert.equal(hist.snapshots.length, 2);
    assert.equal(hist.snapshots[0]?.isCurrent, true);
    assert.equal(hist.snapshots[1]?.serverRevision, 1);
  }

  const pulled = await pullSyncHistorySnapshot({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    revision: 1,
    passphrase: 'HistoryPass#2083',
    fetchImpl: mockFetch,
  });
  assert.equal(pulled.status, 'OK');
  if (pulled.status === 'OK') {
    assert.equal(pulled.serverRevision, 1);
    assert.equal(pulled.restore.valid, true);
  }

  const badRev = await pullSyncHistorySnapshot({
    workspaceId: 'shop-1',
    endpointUrl: 'https://sync.example.com/api/sync',
    revision: 0,
    passphrase: 'HistoryPass#2083',
    fetchImpl: mockFetch,
  });
  assert.equal(badRev.status, 'ERROR');
});

test('compareLedgerSnapshots reports exact invoice and voucher deltas and safety backup filename is clean', () => {
  const local = createInitialKoshState();
  const remote = structuredClone(local);
  remote.invoices = remote.invoices.slice(0, Math.max(0, remote.invoices.length - 1));
  remote.parties = remote.parties.slice(0, Math.max(0, remote.parties.length - 1));

  const diff = compareLedgerSnapshots(local, remote);
  assert.equal(diff.hasDifferences, local.invoices.length > 0 || local.parties.length > 0);
  const invRow = diff.rows.find((r) => r.key === 'invoices');
  assert.ok(invRow);
  assert.equal(invRow.delta, remote.invoices.length - local.invoices.length);

  const sameDiff = compareLedgerSnapshots(local, local);
  assert.equal(sameDiff.hasDifferences, false);

  const filename = triggerSafetyBackupDownload(local, 'shop/../evil');
  assert.match(filename, /^kosh-safety-backup-default-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/);
});
