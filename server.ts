import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rawPort = process.env.PORT ? Number(process.env.PORT) : 3000;
const PORT = Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 3000;
const isProduction = process.env.NODE_ENV === 'production';

const WORKSPACE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const REVISION_NUM_RE = /^\d{1,9}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;
const MAX_HISTORY_REVISIONS = 10;
const MAX_META_JSON_BYTES = 16 * 1024;
const SYNC_RATE_LIMIT_WINDOW_MS = 60_000;
const SYNC_RATE_LIMIT_MAX_REQ = 60;
const AUTH_FAIL_LIMIT_MAX_REQ = 20;
const MAX_RATE_BUCKETS = 2_000;
const rawMaxWorkspaces = process.env.KOSH_MAX_SYNC_WORKSPACES
  ? Number(process.env.KOSH_MAX_SYNC_WORKSPACES)
  : 200;
const MAX_SYNC_WORKSPACES =
  Number.isInteger(rawMaxWorkspaces) && rawMaxWorkspaces >= 1 ? rawMaxWorkspaces : 200;
const TRUST_PROXY_ENABLED = process.env.KOSH_TRUST_PROXY === 'true' || process.env.KOSH_TRUST_PROXY === '1';
const SYNC_DATA_DIR = path.resolve(
  process.env.KOSH_SYNC_DATA_DIR?.trim() || path.join(__dirname, '.kosh-sync-data')
);
const SYNC_HISTORY_DIR = path.resolve(SYNC_DATA_DIR, 'history');

// Per-workspace in-process async mutex so read-check-archive-write PUTs never race
const workspaceLocks = new Map<string, Promise<void>>();
async function withWorkspaceSyncLock<T>(workspaceId: string, fn: () => Promise<T> | T): Promise<T> {
  const prev = workspaceLocks.get(workspaceId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  workspaceLocks.set(workspaceId, prev.then(() => gate));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (workspaceLocks.get(workspaceId) === gate) {
      workspaceLocks.delete(workspaceId);
    }
  }
}

function quarantineCorruptSyncFile(filePath: string): string | null {
  try {
    const dest = `${filePath}.corrupt-${Date.now()}.bak`;
    fs.renameSync(filePath, dest);
    return path.basename(dest);
  } catch {
    return null;
  }
}

function countStoredWorkspaces(): number {
  if (!fs.existsSync(SYNC_DATA_DIR)) return 0;
  try {
    return fs.readdirSync(SYNC_DATA_DIR).filter((name) => name.endsWith('.enc.json')).length;
  } catch {
    return 0;
  }
}

function timingSafeBearerMatch(headerValue: string | undefined, expectedSecret: string): boolean {
  if (!headerValue || !expectedSecret) return false;
  const prefix = 'Bearer ';
  if (!headerValue.startsWith(prefix)) return false;
  const provided = headerValue.slice(prefix.length).trim();
  // Hash both sides to fixed 32-byte digests so secret length cannot leak via timing
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expectedSecret, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function resolveWorkspaceSyncFile(workspaceId: string): string | null {
  if (!WORKSPACE_ID_RE.test(workspaceId)) return null;
  const resolved = path.resolve(SYNC_DATA_DIR, `${workspaceId}.enc.json`);
  if (!resolved.startsWith(SYNC_DATA_DIR + path.sep)) return null;
  return resolved;
}

function resolveWorkspaceHistoryDir(workspaceId: string): string | null {
  if (!WORKSPACE_ID_RE.test(workspaceId)) return null;
  const resolved = path.resolve(SYNC_HISTORY_DIR, workspaceId);
  if (!resolved.startsWith(SYNC_HISTORY_DIR + path.sep)) return null;
  return resolved;
}

function archivePreviousSnapshot(workspaceId: string, existingRecord: {
  serverRevision: number;
  updatedAtIso: string;
  envelope: unknown;
}): void {
  const histDir = resolveWorkspaceHistoryDir(workspaceId);
  if (!histDir || !Number.isInteger(existingRecord.serverRevision) || existingRecord.serverRevision <= 0) {
    return;
  }
  fs.mkdirSync(histDir, {recursive: true});
  const snapFile = path.resolve(histDir, `rev-${existingRecord.serverRevision}.enc.json`);
  if (!snapFile.startsWith(histDir + path.sep)) return;
  if (!fs.existsSync(snapFile)) {
    const tmpSnap = `${snapFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmpSnap, JSON.stringify(existingRecord), 'utf8');
      fs.renameSync(tmpSnap, snapFile);
    } catch {
      try {
        if (fs.existsSync(tmpSnap)) fs.unlinkSync(tmpSnap);
      } catch {
        // ignore cleanup failure
      }
    }
  }
  // Retain only the newest MAX_HISTORY_REVISIONS archived snapshots
  const entries = fs
    .readdirSync(histDir)
    .map((name) => {
      const m = /^rev-(\d+)\.enc\.json$/.exec(name);
      return m ? {name, rev: Number(m[1])} : null;
    })
    .filter((item): item is {name: string; rev: number} => item !== null)
    .sort((a, b) => b.rev - a.rev);

  for (const stale of entries.slice(MAX_HISTORY_REVISIONS)) {
    try {
      fs.unlinkSync(path.resolve(histDir, stale.name));
    } catch {
      // ignore cleanup failures
    }
  }
}

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_HISTORY_SCAN = 200;

function hasForbiddenObjectKey(value: unknown, depth = 0): boolean {
  if (depth > 8 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenObjectKey(item, depth + 1));
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) return true;
    if (hasForbiddenObjectKey(obj[key], depth + 1)) return true;
  }
  return false;
}

function isValidEncryptedEnvelope(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (hasForbiddenObjectKey(value)) return false;
  const env = value as Record<string, unknown>;
  if (
    env.format !== 'KOSH_ENCRYPTED_BACKUP' ||
    env.version !== 1 ||
    env.cipher !== 'AES-256-GCM' ||
    typeof env.salt !== 'string' ||
    env.salt.length === 0 ||
    env.salt.length > 512 ||
    !BASE64_RE.test(env.salt) ||
    typeof env.iv !== 'string' ||
    env.iv.length === 0 ||
    env.iv.length > 256 ||
    !BASE64_RE.test(env.iv) ||
    typeof env.ciphertext !== 'string' ||
    env.ciphertext.length === 0 ||
    !BASE64_RE.test(env.ciphertext)
  ) {
    return false;
  }
  if (env.meta !== undefined) {
    if (!env.meta || typeof env.meta !== 'object' || Array.isArray(env.meta)) return false;
    try {
      if (Buffer.byteLength(JSON.stringify(env.meta), 'utf8') > MAX_META_JSON_BYTES) return false;
    } catch {
      return false;
    }
  }
  return true;
}

const syncRateBuckets = new Map<string, {count: number; resetAtMs: number}>();
const authFailBuckets = new Map<string, {count: number; resetAtMs: number}>();
const snapshotMetaCache = new Map<
  string,
  {serverRevision: number; updatedAtIso: string; byteSize: number; meta?: Record<string, unknown>}
>();

function checkRateBucket(
  buckets: Map<string, {count: number; resetAtMs: number}>,
  clientKey: string,
  maxReq: number,
  nowMs = Date.now()
): {allowed: boolean; retryAfterSec: number} {
  if (buckets.size > MAX_RATE_BUCKETS) {
    for (const [k, bucket] of buckets) {
      if (bucket.resetAtMs <= nowMs) buckets.delete(k);
    }
    if (buckets.size > MAX_RATE_BUCKETS) buckets.clear();
  }
  const existing = buckets.get(clientKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    buckets.set(clientKey, {count: 1, resetAtMs: nowMs + SYNC_RATE_LIMIT_WINDOW_MS});
    return {allowed: true, retryAfterSec: 0};
  }
  if (existing.count >= maxReq) {
    return {allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000))};
  }
  existing.count += 1;
  return {allowed: true, retryAfterSec: 0};
}

function checkSyncRateLimit(clientKey: string, nowMs = Date.now()): {allowed: boolean; retryAfterSec: number} {
  return checkRateBucket(syncRateBuckets, clientKey, SYNC_RATE_LIMIT_MAX_REQ, nowMs);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 5_000;
  httpServer.headersTimeout = 15_000;
  httpServer.requestTimeout = 30_000;

  if (TRUST_PROXY_ENABLED) {
    app.set('trust proxy', 1);
  }
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    if (isProduction) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      const proto = req.headers['x-forwarded-proto'];
      if (req.secure || proto === 'https') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      }
    }
    const cspDirectives = [
      "default-src 'self'",
      isProduction ? "script-src 'self'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data: blob:",
      "connect-src 'self' https:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ];
    if (isProduction) {
      cspDirectives.push("frame-ancestors 'none'");
    }
    res.setHeader('Content-Security-Policy', cspDirectives.join('; '));
    next();
  });

  app.get('/api/health', (_req, res) => {
    const syncConfigured = Boolean(process.env.KOSH_SYNC_TOKEN?.trim());
    res.json({
      status: 'ok',
      service: 'kosh-accounting',
      mode: 'offline-first',
      syncEnabled: syncConfigured,
      historySupported: true,
    });
  });

  const requireSyncAuth: express.RequestHandler = (req, res, next) => {
    const clientKey = TRUST_PROXY_ENABLED
      ? req.ip || req.socket.remoteAddress || 'unknown'
      : req.socket.remoteAddress || req.ip || 'unknown';
    const token = process.env.KOSH_SYNC_TOKEN?.trim();
    if (!token) {
      res.status(503).json({
        error: 'Self-hosted sync is not enabled on this server (set KOSH_SYNC_TOKEN in .env).',
      });
      return;
    }
    if (!timingSafeBearerMatch(req.headers.authorization, token)) {
      const authRate = checkRateBucket(authFailBuckets, clientKey, AUTH_FAIL_LIMIT_MAX_REQ);
      if (!authRate.allowed) {
        res.setHeader('Retry-After', String(authRate.retryAfterSec));
        res.status(429).json({error: 'Too many failed auth attempts. Please wait before retrying.'});
        return;
      }
      res.status(401).json({error: 'Invalid or missing sync Bearer token.'});
      return;
    }
    const rate = checkSyncRateLimit(clientKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({error: 'Too many sync requests. Please wait before retrying.'});
      return;
    }
    next();
  };

  app.get('/api/sync/:workspaceId/history', requireSyncAuth, (req, res) => {
    const workspaceId = req.params.workspaceId ?? '';
    const filePath = resolveWorkspaceSyncFile(workspaceId);
    const histDir = resolveWorkspaceHistoryDir(workspaceId);
    if (!filePath || !histDir) {
      res.status(400).json({error: 'Invalid workspace identifier.'});
      return;
    }

    const snapshots: Array<{
      serverRevision: number;
      updatedAtIso: string;
      byteSize: number;
      isCurrent: boolean;
      meta?: Record<string, unknown>;
    }> = [];

    let currentRevision = 0;
    const addRecordMeta = (recordPath: string, isCurrent: boolean) => {
      try {
        const stat = fs.statSync(recordPath);
        const cacheKey = `${recordPath}|${stat.size}|${stat.mtimeMs}`;
        let cached = snapshotMetaCache.get(cacheKey);
        if (!cached) {
          const raw = fs.readFileSync(recordPath, 'utf8');
          const parsed = JSON.parse(raw) as {
            serverRevision: number;
            updatedAtIso: string;
            envelope?: {meta?: Record<string, unknown>};
          };
          if (typeof parsed.serverRevision === 'number') {
            cached = {
              serverRevision: parsed.serverRevision,
              updatedAtIso: parsed.updatedAtIso,
              byteSize: stat.size,
              meta: parsed.envelope?.meta,
            };
            if (snapshotMetaCache.size > 512) snapshotMetaCache.clear();
            snapshotMetaCache.set(cacheKey, cached);
          }
        }
        if (cached) {
          if (isCurrent) currentRevision = cached.serverRevision;
          snapshots.push({
            serverRevision: cached.serverRevision,
            updatedAtIso: cached.updatedAtIso,
            byteSize: cached.byteSize,
            isCurrent,
            meta: cached.meta,
          });
        }
      } catch {
        // skip unreadable snapshots
      }
    };

    if (fs.existsSync(filePath)) {
      addRecordMeta(filePath, true);
    }
    if (fs.existsSync(histDir)) {
      const names = fs.readdirSync(histDir).slice(0, MAX_HISTORY_SCAN);
      for (const name of names) {
        if (/^rev-\d+\.enc\.json$/.test(name)) {
          addRecordMeta(path.resolve(histDir, name), false);
        }
      }
    }

    snapshots.sort((a, b) => b.serverRevision - a.serverRevision);
    res.json({
      workspaceId: req.params.workspaceId,
      currentRevision,
      snapshots,
    });
  });

  app.get('/api/sync/:workspaceId/history/:revision', requireSyncAuth, (req, res) => {
    const workspaceId = req.params.workspaceId ?? '';
    const revisionParam = req.params.revision ?? '';
    const filePath = resolveWorkspaceSyncFile(workspaceId);
    const histDir = resolveWorkspaceHistoryDir(workspaceId);
    if (!filePath || !histDir || !REVISION_NUM_RE.test(revisionParam)) {
      res.status(400).json({error: 'Invalid workspace identifier or revision number.'});
      return;
    }
    const targetRev = Number(revisionParam);

    // Check current file first in case user selects latest revision
    if (fs.existsSync(filePath)) {
      try {
        const current = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
          serverRevision: number;
          updatedAtIso: string;
          envelope: unknown;
        };
        if (current.serverRevision === targetRev) {
          const etag = `"${current.serverRevision}"`;
          res.setHeader('ETag', etag);
          if (req.headers['if-none-match'] === etag) {
            res.status(304).end();
            return;
          }
          res.json(current);
          return;
        }
      } catch {
        // fall through to history lookup
      }
    }

    const snapFile = path.resolve(histDir, `rev-${targetRev}.enc.json`);
    if (!snapFile.startsWith(histDir + path.sep) || !fs.existsSync(snapFile)) {
      res.status(404).json({error: `Snapshot revision ${targetRev} not found.`});
      return;
    }

    try {
      const stored = JSON.parse(fs.readFileSync(snapFile, 'utf8')) as {
        serverRevision: number;
        updatedAtIso: string;
        envelope: unknown;
      };
      const etag = `"${stored.serverRevision}"`;
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.json(stored);
    } catch {
      res.status(500).json({error: 'Unable to read archived snapshot.'});
    }
  });

  app.get('/api/sync/:workspaceId', requireSyncAuth, (req, res) => {
    const workspaceId = req.params.workspaceId ?? '';
    const filePath = resolveWorkspaceSyncFile(workspaceId);
    if (!filePath) {
      res.status(400).json({error: 'Invalid workspace identifier.'});
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({error: 'No encrypted snapshot found for this workspace.'});
      return;
    }
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const stored = JSON.parse(raw) as {
        serverRevision: number;
        updatedAtIso: string;
        envelope: unknown;
      };
      const etag = `"${stored.serverRevision}"`;
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.json(stored);
    } catch {
      res.status(500).json({error: 'Unable to read stored encrypted snapshot.'});
    }
  });

  app.put(
    '/api/sync/:workspaceId',
    requireSyncAuth,
    express.json({limit: '10mb'}),
    async (req, res) => {
      const workspaceId = req.params.workspaceId ?? '';
      const filePath = resolveWorkspaceSyncFile(workspaceId);
      if (!filePath) {
        res.status(400).json({error: 'Invalid workspace identifier.'});
        return;
      }
      const body = req.body as {baseRevision?: unknown; envelope?: unknown} | undefined;
      if (!body || !isValidEncryptedEnvelope(body.envelope)) {
        res.status(400).json({
          error: 'Payload must contain a valid KOSH_ENCRYPTED_BACKUP (AES-256-GCM) envelope.',
        });
        return;
      }

      await withWorkspaceSyncLock(workspaceId, () => {
        fs.mkdirSync(SYNC_DATA_DIR, {recursive: true});

        const fileExists = fs.existsSync(filePath);
        if (!fileExists && countStoredWorkspaces() >= MAX_SYNC_WORKSPACES) {
          res.status(507).json({
            error: `Sync server workspace limit (${MAX_SYNC_WORKSPACES}) reached.`,
          });
          return;
        }

        const force = req.query.force === 'true';
        let currentRevision = 0;
        let existingRecord: {serverRevision: number; updatedAtIso: string; envelope: unknown} | null =
          null;
        if (fileExists) {
          try {
            existingRecord = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
              serverRevision: number;
              updatedAtIso: string;
              envelope: unknown;
            };
            currentRevision =
              typeof existingRecord.serverRevision === 'number' &&
              Number.isInteger(existingRecord.serverRevision) &&
              existingRecord.serverRevision >= 0
                ? existingRecord.serverRevision
                : 0;
          } catch {
            const quarantined = quarantineCorruptSyncFile(filePath);
            if (!force) {
              res.status(500).json({
                error: quarantined
                  ? `Stored snapshot was corrupt and quarantined (${quarantined}). Retry with force=true after review.`
                  : 'Stored snapshot is corrupt and could not be read. Manual recovery required.',
              });
              return;
            }
            currentRevision = 0;
            existingRecord = null;
          }
        }

        const ifMatchHeader = req.headers['if-match'];
        const normalizedIfMatch =
          typeof ifMatchHeader === 'string' ? ifMatchHeader.trim().replace(/^"|"$/g, '') : '';
        const parsedIfMatch =
          normalizedIfMatch && /^\d+$/.test(normalizedIfMatch)
            ? Number(normalizedIfMatch)
            : undefined;
        const requestedBase =
          parsedIfMatch !== undefined
            ? parsedIfMatch
            : typeof body.baseRevision === 'number' &&
                Number.isInteger(body.baseRevision) &&
                body.baseRevision >= 0
              ? body.baseRevision
              : 0;

        if (!force && existingRecord && requestedBase !== currentRevision) {
          res.status(409).json({
            error: `Revision conflict: server is at revision ${currentRevision}, client sent base ${requestedBase}.`,
            serverRevision: currentRevision,
            updatedAtIso: existingRecord.updatedAtIso,
            envelope: existingRecord.envelope,
          });
          return;
        }

        if (existingRecord) {
          archivePreviousSnapshot(workspaceId, existingRecord);
        }

        const nextRevision = currentRevision + 1;
        const updatedAtIso = new Date().toISOString();
        const record = {
          serverRevision: nextRevision,
          updatedAtIso,
          envelope: body.envelope,
        };
        const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
        try {
          fs.writeFileSync(tmpPath, JSON.stringify(record), 'utf8');
          fs.renameSync(tmpPath, filePath);
        } catch (err) {
          try {
            if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
          } catch {
            // ignore cleanup failure
          }
          console.error('Failed to persist encrypted sync snapshot:', err);
          res.status(500).json({error: 'Unable to persist encrypted snapshot.'});
          return;
        }

        res.setHeader('ETag', `"${nextRevision}"`);
        res.status(200).json({
          serverRevision: nextRevision,
          updatedAtIso,
        });
      });
    }
  );

  // Convert body-parser errors (oversized/malformed JSON) into clean JSON responses
  app.use('/api/sync', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err || typeof err !== 'object') {
      next(err);
      return;
    }
    const bodyErr = err as {type?: string; status?: number};
    if (bodyErr.type === 'entity.too.large' || bodyErr.status === 413) {
      res.status(413).json({error: 'Encrypted backup envelope exceeds 10 MB server limit.'});
      return;
    }
    if (bodyErr.status === 400 || err instanceof SyntaxError) {
      res.status(400).json({error: 'Request body must be valid JSON.'});
      return;
    }
    next(err);
  });

  if (!isProduction) {
    const {createServer} = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer},
        hmr: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/registerSW.js') ||
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.use('/api', (_req, res) => {
      res.status(404).json({error: 'Not found'});
    });
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const shutdown = (signal: string) => {
    httpServer.close(() => {
      process.exit(0);
    });
    const timer = setTimeout(() => {
      console.error(`Forced exit after ${signal} shutdown timeout.`);
      process.exit(1);
    }, 5_000);
    timer.unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Kosh offline-first workspace listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Kosh server:', err);
  process.exit(1);
});
