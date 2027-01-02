import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOcrPackManifest,
  computeBufferSha256Hex,
  inspectOcrPackCache,
  installOcrPackToCache,
  purgeOcrPackCache,
} from './ocrPackManager';

function createMemoryCacheStorage(): CacheStorage {
  const buckets = new Map<string, Map<string, Response>>();
  return {
    async open(name: string) {
      let bucket = buckets.get(name);
      if (!bucket) {
        bucket = new Map();
        buckets.set(name, bucket);
      }
      return {
        async match(req: RequestInfo | URL) {
          const key = typeof req === 'string' ? req : req.toString();
          return bucket!.get(key)?.clone();
        },
        async put(req: RequestInfo | URL, res: Response) {
          const key = typeof req === 'string' ? req : req.toString();
          bucket!.set(key, res.clone());
        },
      } as unknown as Cache;
    },
    async delete(name: string) {
      return buckets.delete(name);
    },
    async has(name: string) {
      return buckets.has(name);
    },
    async keys() {
      return [...buckets.keys()];
    },
    async match() {
      return undefined;
    },
  } as unknown as CacheStorage;
}

test('buildOcrPackManifest builds same-origin /ocr/ entries with expected filenames', () => {
  const manifest = buildOcrPackManifest('/kosh/');
  assert.equal(manifest.length, 3);
  assert.equal(manifest[0]?.url, '/kosh/ocr/worker.min.js');
  assert.equal(manifest[1]?.url, '/kosh/ocr/tesseract-core.wasm.js');
  assert.equal(manifest[2]?.url, '/kosh/ocr/eng.traineddata.gz');
});

test('installOcrPackToCache rejects SPA HTML fallbacks and caches valid binaries', async () => {
  const cachesApi = createMemoryCacheStorage();

  const htmlFallback = await installOcrPackToCache({
    baseUrl: '/',
    cachesApi,
    fetchImpl: async () =>
      new Response('<html><body>Not Found</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
  });
  assert.equal(htmlFallback.ok, false);
  assert.equal(htmlFallback.cachedCount, 0);
  assert.equal(htmlFallback.failedFiles.length, 3);

  const validInstall = await installOcrPackToCache({
    baseUrl: '/',
    cachesApi,
    fetchImpl: async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'application/octet-stream', 'content-length': '4' },
      }),
  });
  assert.equal(validInstall.ok, true);
  assert.equal(validInstall.cachedCount, 3);
  assert.equal(validInstall.totalBytes, 12);

  const snap = await inspectOcrPackCache({ baseUrl: '/', cachesApi });
  assert.equal(snap.status, 'CACHED');
  assert.equal(snap.cachedBytes, 12);

  const purged = await purgeOcrPackCache(cachesApi);
  assert.equal(purged, true);
  const afterPurge = await inspectOcrPackCache({ baseUrl: '/', cachesApi });
  assert.equal(afterPurge.status, 'NOT_INSTALLED');
});

test('computeBufferSha256Hex returns deterministic 64-char hex digest', async () => {
  const buf = new TextEncoder().encode('kosh-ocr').buffer;
  const hash = await computeBufferSha256Hex(buf);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, await computeBufferSha256Hex(buf));
});
