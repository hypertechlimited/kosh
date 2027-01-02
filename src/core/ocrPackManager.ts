/**
 * Managed Offline OCR Pack Registry & Cache Storage Orchestrator.
 * Keeps the base PWA precache ultra-lean while enabling verified,
 * zero-CDN on-demand caching of Tesseract runtime files into Cache Storage.
 */
import { resolveDefaultOcrAssetPaths, type OcrAssetPaths } from './ocrEngine';

export const OCR_CACHE_NAME = 'kosh-offline-ocr-pack';

export type OcrPackStatus = 'NOT_INSTALLED' | 'CACHED' | 'PARTIAL' | 'UNSUPPORTED';

export interface OcrPackFileEntry {
  readonly key: 'worker' | 'core' | 'lang';
  readonly label: string;
  readonly filename: string;
  readonly approxSizeKb: number;
  readonly url: string;
}

export interface OcrPackSnapshot {
  readonly status: OcrPackStatus;
  readonly cacheSupported: boolean;
  readonly files: ReadonlyArray<OcrPackFileEntry & { readonly cached: boolean; readonly bytes: number }>;
  readonly cachedBytes: number;
  readonly totalApproxKb: number;
  readonly assetPaths: OcrAssetPaths;
}

export interface OcrPackInstallResult {
  readonly ok: boolean;
  readonly cachedCount: number;
  readonly failedFiles: string[];
  readonly totalBytes: number;
  readonly message: string;
}

export function buildOcrPackManifest(baseUrl: string = '/', customPaths?: Partial<OcrAssetPaths>): OcrPackFileEntry[] {
  const defaults = resolveDefaultOcrAssetPaths(baseUrl);
  const paths: OcrAssetPaths = {
    workerPath: customPaths?.workerPath ?? defaults.workerPath,
    corePath: customPaths?.corePath ?? defaults.corePath,
    langPath: customPaths?.langPath ?? defaults.langPath,
  };
  const langBase = paths.langPath.endsWith('/') ? paths.langPath.slice(0, -1) : paths.langPath;
  return [
    {
      key: 'worker',
      label: 'Tesseract Worker Runtime',
      filename: 'worker.min.js',
      approxSizeKb: 140,
      url: paths.workerPath,
    },
    {
      key: 'core',
      label: 'WebAssembly OCR Core',
      filename: 'tesseract-core.wasm.js',
      approxSizeKb: 2200,
      url: paths.corePath,
    },
    {
      key: 'lang',
      label: 'English Trained Data',
      filename: 'eng.traineddata.gz',
      approxSizeKb: 1950,
      url: `${langBase}/eng.traineddata.gz`,
    },
  ];
}

export async function inspectOcrPackCache(options?: {
  baseUrl?: string;
  customPaths?: Partial<OcrAssetPaths>;
  cachesApi?: CacheStorage | null;
}): Promise<OcrPackSnapshot> {
  const baseUrl =
    options?.baseUrl ??
    (typeof import.meta !== 'undefined' && typeof import.meta.env?.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/');
  const assetPaths = {
    ...resolveDefaultOcrAssetPaths(baseUrl),
    ...options?.customPaths,
  };
  const manifest = buildOcrPackManifest(baseUrl, options?.customPaths);
  const totalApproxKb = manifest.reduce((acc, item) => acc + item.approxSizeKb, 0);
  const cacheStorage =
    options?.cachesApi !== undefined
      ? options.cachesApi
      : typeof caches !== 'undefined'
        ? caches
        : null;

  if (!cacheStorage) {
    return {
      status: 'UNSUPPORTED',
      cacheSupported: false,
      files: manifest.map((f) => ({ ...f, cached: false, bytes: 0 })),
      cachedBytes: 0,
      totalApproxKb,
      assetPaths,
    };
  }

  let cache: Cache;
  try {
    cache = await cacheStorage.open(OCR_CACHE_NAME);
  } catch {
    return {
      status: 'UNSUPPORTED',
      cacheSupported: false,
      files: manifest.map((f) => ({ ...f, cached: false, bytes: 0 })),
      cachedBytes: 0,
      totalApproxKb,
      assetPaths,
    };
  }

  let cachedCount = 0;
  let cachedBytes = 0;
  const files: Array<OcrPackFileEntry & { cached: boolean; bytes: number }> = [];

  for (const entry of manifest) {
    const matched = await cache.match(entry.url);
    if (matched) {
      cachedCount += 1;
      let bytes = 0;
      const contentLen = matched.headers.get('content-length');
      if (contentLen && /^\d+$/.test(contentLen)) {
        bytes = Number(contentLen);
      } else {
        try {
          const buf = await matched.clone().arrayBuffer();
          bytes = buf.byteLength;
        } catch {
          bytes = 0;
        }
      }
      cachedBytes += bytes;
      files.push({ ...entry, cached: true, bytes });
    } else {
      files.push({ ...entry, cached: false, bytes: 0 });
    }
  }

  const status: OcrPackStatus =
    cachedCount === manifest.length
      ? 'CACHED'
      : cachedCount > 0
        ? 'PARTIAL'
        : 'NOT_INSTALLED';

  return {
    status,
    cacheSupported: true,
    files,
    cachedBytes,
    totalApproxKb,
    assetPaths,
  };
}

/**
 * Downloads and stores OCR runtime assets strictly from same-origin `/ocr/` (never external CDN).
 * Rejects HTML SPA fallback responses so corrupted placeholders are never cached.
 */
export async function installOcrPackToCache(options?: {
  baseUrl?: string;
  customPaths?: Partial<OcrAssetPaths>;
  cachesApi?: CacheStorage | null;
  fetchImpl?: typeof fetch;
  onProgress?: (label: string, completed: number, total: number) => void;
}): Promise<OcrPackInstallResult> {
  const baseUrl =
    options?.baseUrl ??
    (typeof import.meta !== 'undefined' && typeof import.meta.env?.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/');
  const manifest = buildOcrPackManifest(baseUrl, options?.customPaths);
  const cacheStorage =
    options?.cachesApi !== undefined
      ? options.cachesApi
      : typeof caches !== 'undefined'
        ? caches
        : null;
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (!cacheStorage || !fetchFn) {
    return {
      ok: false,
      cachedCount: 0,
      failedFiles: manifest.map((m) => m.filename),
      totalBytes: 0,
      message: 'Cache Storage or Fetch API is unavailable in this browser.',
    };
  }

  const cache = await cacheStorage.open(OCR_CACHE_NAME);
  let cachedCount = 0;
  let totalBytes = 0;
  const failedFiles: string[] = [];

  for (let i = 0; i < manifest.length; i += 1) {
    const entry = manifest[i];
    if (!entry) continue;
    options?.onProgress?.(entry.label, i, manifest.length);
    try {
      const res = await fetchFn(entry.url, { method: 'GET' });
      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!res.ok || contentType.includes('text/html')) {
        failedFiles.push(entry.filename);
        continue;
      }
      const bytesBuf = await res.clone().arrayBuffer();
      if (bytesBuf.byteLength === 0) {
        failedFiles.push(entry.filename);
        continue;
      }
      await cache.put(entry.url, res);
      cachedCount += 1;
      totalBytes += bytesBuf.byteLength;
    } catch {
      failedFiles.push(entry.filename);
    }
  }

  options?.onProgress?.('Done', manifest.length, manifest.length);

  if (failedFiles.length > 0) {
    return {
      ok: false,
      cachedCount,
      failedFiles,
      totalBytes,
      message: `Missing self-hosted OCR files on this server: ${failedFiles.join(', ')}. Place verified assets under /ocr/ or enter scanned values manually.`,
    };
  }

  return {
    ok: true,
    cachedCount,
    failedFiles: [],
    totalBytes,
    message: `Offline OCR pack verified and cached (${(totalBytes / 1024).toFixed(0)} KB).`,
  };
}

export async function purgeOcrPackCache(cachesApi?: CacheStorage | null): Promise<boolean> {
  const cacheStorage =
    cachesApi !== undefined ? cachesApi : typeof caches !== 'undefined' ? caches : null;
  if (!cacheStorage) return false;
  try {
    return await cacheStorage.delete(OCR_CACHE_NAME);
  } catch {
    return false;
  }
}

export async function computeBufferSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (!subtle) {
    throw new Error('Web Crypto SHA-256 is unavailable in this environment.');
  }
  const digest = await subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
