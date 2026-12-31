import express, { type Response } from 'express';
import {
  createLocalUserAccount,
  createUserSession,
  findUserByEmail,
  findUserById,
  revokeUserSession,
  updateUserPasswordAndRevokeOtherSessions,
} from '../db/authRepo.ts';
import {
  acceptWorkspaceInvite,
  appendCloudDeltaOp,
  type CloudRole,
  createOrUpdateCloudWorkspace,
  createPairedCloudDevice,
  deleteCloudWorkspace,
  getActiveMembership,
  getCloudWorkspaceStatus,
  getEncryptedSnapshot,
  listCloudAuditEvents,
  listPairedCloudDevices,
  listSnapshotHistory,
  listUserWorkspaces,
  listWorkspaceMembers,
  readCloudDeltaOps,
  revokePairedCloudDevice,
  revokeWorkspaceMember,
  saveEncryptedCloudSnapshot,
  upsertWorkspaceMember,
  VALID_CLOUD_ROLES,
} from '../db/cloudRepo.ts';
import { isCloudSqlConfigured } from '../db/index.ts';
import {
  burnDummyPasswordCheck,
  hashPassword,
  MIN_PASSWORD_LENGTH,
  validateEmailInput,
  validatePasswordInput,
  verifyPassword,
} from '../lib/passwordAuth.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const WORKSPACE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OP_ID_RE = /^[a-zA-Z0-9._:-]{6,96}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;
const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024;

function isValidEncryptedEnvelope(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const env = value as Record<string, unknown>;
  if (env['format'] !== 'KOSH_ENCRYPTED_BACKUP') return false;
  if (env['kdf'] !== 'PBKDF2-SHA256' || env['cipher'] !== 'AES-256-GCM') return false;
  if (typeof env['iterations'] !== 'number' || env['iterations'] < 100_000) return false;
  return (
    typeof env['salt'] === 'string' &&
    typeof env['iv'] === 'string' &&
    typeof env['ciphertext'] === 'string' &&
    BASE64_RE.test(env['salt']) &&
    BASE64_RE.test(env['iv']) &&
    BASE64_RE.test(env['ciphertext'])
  );
}

function sendRouteError(res: Response, fallback: string, error: unknown): void {
  console.error(fallback, error);
  const message = error instanceof Error ? error.message : fallback;
  res.status(500).json({ error: message });
}

function parseWorkspaceId(raw: string | undefined): string | null {
  if (!raw || !WORKSPACE_ID_RE.test(raw)) return null;
  return raw;
}

const AUTH_WINDOW_MS = 60_000;
const AUTH_MAX_ATTEMPTS_PER_MIN = 20;
const MAX_AUTH_RATE_BUCKETS = 2_000;
const authRateBuckets = new Map<string, { count: number; resetAtMs: number }>();

function checkAuthRateLimit(clientKey: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec: number } {
  if (authRateBuckets.size > MAX_AUTH_RATE_BUCKETS) {
    for (const [k, b] of authRateBuckets) {
      if (b.resetAtMs <= nowMs) authRateBuckets.delete(k);
    }
    if (authRateBuckets.size > MAX_AUTH_RATE_BUCKETS) authRateBuckets.clear();
  }
  const existing = authRateBuckets.get(clientKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    authRateBuckets.set(clientKey, { count: 1, resetAtMs: nowMs + AUTH_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= AUTH_MAX_ATTEMPTS_PER_MIN) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function getClientIp(req: express.Request): string {
  const trustProxy = Boolean(req.app.get('trust proxy'));
  return trustProxy ? req.ip || req.socket.remoteAddress || 'unknown' : req.socket.remoteAddress || req.ip || 'unknown';
}

async function resolveAuthedMember(req: AuthRequest, res: Response, allowedRoles: readonly CloudRole[]) {
  const workspaceId = parseWorkspaceId(req.params['workspaceId']);
  if (!workspaceId) {
    res.status(400).json({ error: 'Invalid workspace ID.' });
    return null;
  }
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'Sign in required for Kosh Cloud.' });
    return null;
  }
  const member = await getActiveMembership(workspaceId, user.id);
  if (!member) {
    res.status(403).json({ error: 'You do not have access to this cloud workspace.' });
    return null;
  }
  if (!allowedRoles.includes(member.role as CloudRole)) {
    res.status(403).json({
      error: `Your role (${member.role}) is not permitted to perform this action.`,
    });
    return null;
  }
  return { workspaceId, user, member: { ...member, role: member.role as CloudRole } };
}

export function createCloudRouter(): express.Router {
  const router = express.Router();

  // Fail closed with clear 503 if Cloud SQL env vars are not attached in this runtime
  router.use((_req, res, next) => {
    if (!isCloudSqlConfigured()) {
      res.status(503).json({
        error: 'Kosh Cloud database is not configured in this environment.',
      });
      return;
    }
    next();
  });

  // Public auth endpoints (register & login) use a small JSON body limit + rate limit
  router.post('/auth/register', express.json({ limit: '16kb' }), async (req, res) => {
    const rate = checkAuthRateLimit(`reg:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: 'Too many account requests. Please wait a minute and try again.' });
      return;
    }
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = validateEmailInput(body['email']);
      if (!email) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      const password = validatePasswordInput(body['password']);
      if (!password) {
        res.status(400).json({ error: `Password must be between ${MIN_PASSWORD_LENGTH} and 128 characters.` });
        return;
      }
      const displayName =
        typeof body['displayName'] === 'string' && body['displayName'].trim()
          ? body['displayName'].trim().slice(0, 120)
          : null;

      const passwordHash = await hashPassword(password);
      const created = await createLocalUserAccount({ email, passwordHash, displayName });
      if (!created.ok) {
        res.status(created.status).json({ error: created.error });
        return;
      }
      const session = await createUserSession({
        userId: created.user.id,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
      });
      res.status(201).json({
        token: session.token,
        expiresAtIso: session.expiresAt.toISOString(),
        user: created.user,
      });
    } catch (error) {
      sendRouteError(res, 'Failed to create cloud account:', error);
    }
  });

  router.post('/auth/login', express.json({ limit: '16kb' }), async (req, res) => {
    const rate = checkAuthRateLimit(`login:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute and try again.' });
      return;
    }
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = validateEmailInput(body['email']);
      const password = typeof body['password'] === 'string' ? body['password'] : '';
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const account = await findUserByEmail(email);
      if (!account || !account.passwordHash) {
        await burnDummyPasswordCheck(password);
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const matched = await verifyPassword(password, account.passwordHash);
      if (!matched) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const session = await createUserSession({
        userId: account.id,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
      });
      res.json({
        token: session.token,
        expiresAtIso: session.expiresAt.toISOString(),
        user: {
          id: account.id,
          uid: account.uid,
          email: account.email,
          displayName: account.displayName,
        },
      });
    } catch (error) {
      sendRouteError(res, 'Failed to sign in:', error);
    }
  });

  router.use(requireAuth);
  router.use(express.json({ limit: '25mb' }));

  // POST /api/cloud/auth/logout — revoke current session token
  router.post('/auth/logout', async (req: AuthRequest, res) => {
    try {
      if (req.sessionTokenHash) {
        await revokeUserSession(req.sessionTokenHash);
      }
      res.json({ signedOut: true });
    } catch (error) {
      sendRouteError(res, 'Failed to sign out:', error);
    }
  });

  // POST /api/cloud/auth/password — change password & revoke other active sessions
  router.post('/auth/password', async (req: AuthRequest, res) => {
    try {
      const user = req.user;
      if (!user || !req.sessionId) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const currentPassword = typeof body['currentPassword'] === 'string' ? body['currentPassword'] : '';
      const newPassword = validatePasswordInput(body['newPassword']);
      if (!currentPassword || !newPassword) {
        res.status(400).json({ error: `Enter current password and a new password (${MIN_PASSWORD_LENGTH}-128 chars).` });
        return;
      }
      const account = await findUserById(user.id);
      if (!account || !account.passwordHash || !(await verifyPassword(currentPassword, account.passwordHash))) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      const newHash = await hashPassword(newPassword);
      await updateUserPasswordAndRevokeOtherSessions({
        userId: user.id,
        passwordHash: newHash,
        keepSessionId: req.sessionId,
      });
      res.json({ updated: true });
    } catch (error) {
      sendRouteError(res, 'Failed to update password:', error);
    }
  });

  // POST /api/cloud/invites/accept — redeem a one-time workspace invite code for this account's email
  router.post('/invites/accept', async (req: AuthRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const inviteToken = typeof body['inviteToken'] === 'string' ? body['inviteToken'].trim() : '';
      if (!inviteToken) {
        res.status(400).json({ error: 'Invite code is required.' });
        return;
      }
      const result = await acceptWorkspaceInvite({
        userId: user.id,
        email: user.email,
        inviteToken,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ accepted: true, workspaceId: result.workspaceId, role: result.role });
    } catch (error) {
      sendRouteError(res, 'Failed to accept workspace invite:', error);
    }
  });

  // GET /api/cloud/me — authenticated profile + all accessible cloud workspaces & server roles
  router.get('/me', async (req: AuthRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const workspaces = await listUserWorkspaces(user.id);
      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        },
        workspaces: workspaces.map((w) => ({
          ...w,
          lastBackupAtIso: w.lastBackupAt ? w.lastBackupAt.toISOString() : null,
        })),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to load cloud account:', error);
    }
  });

  // POST /api/cloud/workspaces/:workspaceId/enable — create workspace (claim OWNER) or update settings
  router.post('/workspaces/:workspaceId/enable', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parseWorkspaceId(req.params['workspaceId']);
      if (!workspaceId) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const businessName =
        typeof body['businessName'] === 'string' && body['businessName'].trim()
          ? body['businessName'].trim()
          : 'My Business';
      const panVatNo = typeof body['panVatNo'] === 'string' ? body['panVatNo'].trim() : '';
      const autoBackupEnabled =
        typeof body['autoBackupEnabled'] === 'boolean' ? body['autoBackupEnabled'] : true;

      const result = await createOrUpdateCloudWorkspace({
        workspaceId,
        businessName,
        panVatNo,
        autoBackupEnabled,
        actorUserId: user.id,
        actorEmail: user.email,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(result.created ? 201 : 200).json({
        created: result.created,
        role: result.role,
        workspace: {
          id: result.workspace.id,
          businessName: result.workspace.businessName,
          panVatNo: result.workspace.panVatNo,
          autoBackupEnabled: result.workspace.autoBackupEnabled,
          currentRevision: result.workspace.currentRevision,
          lastBackupAtIso: result.workspace.lastBackupAt
            ? result.workspace.lastBackupAt.toISOString()
            : null,
        },
      });
    } catch (error) {
      sendRouteError(res, 'Failed to enable cloud backup:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/status
  router.get('/workspaces/:workspaceId/status', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR']);
      if (!ctx) return;

      const status = await getCloudWorkspaceStatus(ctx.workspaceId);
      if (!status) {
        res.status(404).json({ error: 'Workspace not found in Kosh Cloud.' });
        return;
      }

      res.json({
        role: ctx.member.role,
        workspace: {
          id: status.workspace.id,
          businessName: status.workspace.businessName,
          panVatNo: status.workspace.panVatNo,
          autoBackupEnabled: status.workspace.autoBackupEnabled,
          currentRevision: status.workspace.currentRevision,
          lastBackupAtIso: status.workspace.lastBackupAt
            ? status.workspace.lastBackupAt.toISOString()
            : null,
        },
        snapshotCount: status.snapshotCount,
        activeDeviceCount: status.activeDeviceCount,
        latestSnapshot: status.latestSnapshot
          ? {
              revision: status.latestSnapshot.revision,
              sizeBytes: status.latestSnapshot.sizeBytes,
              createdAtIso: status.latestSnapshot.createdAt.toISOString(),
            }
          : null,
      });
    } catch (error) {
      sendRouteError(res, 'Failed to load cloud status:', error);
    }
  });

  // PUT /api/cloud/workspaces/:workspaceId/backup — OWNER | ACCOUNTANT upload zero-knowledge snapshot
  router.put('/workspaces/:workspaceId/backup', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT']);
      if (!ctx) return;

      const body = (req.body ?? {}) as Record<string, unknown>;
      const envelope = body['envelope'];
      if (!isValidEncryptedEnvelope(envelope)) {
        res.status(400).json({
          error: 'Only valid AES-256-GCM encrypted KOSH_ENCRYPTED_BACKUP envelopes are accepted.',
        });
        return;
      }

      const envelopeJson = JSON.stringify(envelope);
      if (Buffer.byteLength(envelopeJson, 'utf8') > MAX_SNAPSHOT_BYTES) {
        res.status(413).json({ error: 'Encrypted backup exceeds the 20 MB cloud snapshot limit.' });
        return;
      }

      const expectedRevision =
        typeof body['expectedRevision'] === 'number' && Number.isInteger(body['expectedRevision'])
          ? body['expectedRevision']
          : null;

      const saved = await saveEncryptedCloudSnapshot({
        workspaceId: ctx.workspaceId,
        envelopeJson,
        expectedRevision,
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorRole: ctx.member.role,
      });

      if (!saved.ok) {
        res.status(saved.status).json({
          error: saved.error,
          currentRevision: saved.currentRevision,
          lastBackupAtIso: saved.lastBackupAtIso,
        });
        return;
      }

      res.setHeader('ETag', `"${saved.revision}"`);
      res.json({
        revision: saved.revision,
        savedAtIso: saved.savedAtIso,
        sizeBytes: saved.sizeBytes,
        checksumSha256: saved.checksumSha256,
      });
    } catch (error) {
      sendRouteError(res, 'Failed to save encrypted cloud backup:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/backup — OWNER | ACCOUNTANT | AUDITOR download latest snapshot
  router.get('/workspaces/:workspaceId/backup', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'AUDITOR']);
      if (!ctx) return;

      const snap = await getEncryptedSnapshot(ctx.workspaceId);
      if (!snap) {
        res.status(404).json({ error: 'No cloud backup found for this workspace yet.' });
        return;
      }

      res.setHeader('ETag', `"${snap.revision}"`);
      res.json({
        revision: snap.revision,
        sizeBytes: snap.sizeBytes,
        checksumSha256: snap.checksumSha256,
        createdAtIso: snap.createdAt.toISOString(),
        envelope: JSON.parse(snap.envelopeJson),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to download cloud backup:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/snapshots
  router.get('/workspaces/:workspaceId/snapshots', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'AUDITOR']);
      if (!ctx) return;
      const rows = await listSnapshotHistory(ctx.workspaceId);
      res.json({
        snapshots: rows.map((r) => ({
          revision: r.revision,
          sizeBytes: r.sizeBytes,
          checksumSha256: r.checksumSha256,
          createdAtIso: r.createdAt.toISOString(),
          uploadedByEmail: r.uploadedByEmail,
        })),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to load backup history:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/snapshots/:revision
  router.get('/workspaces/:workspaceId/snapshots/:revision', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'AUDITOR']);
      if (!ctx) return;
      const revRaw = Number(req.params['revision']);
      if (!Number.isInteger(revRaw) || revRaw <= 0) {
        res.status(400).json({ error: 'Invalid revision number.' });
        return;
      }
      const snap = await getEncryptedSnapshot(ctx.workspaceId, revRaw);
      if (!snap) {
        res.status(404).json({ error: 'Backup revision not found.' });
        return;
      }
      res.json({
        revision: snap.revision,
        sizeBytes: snap.sizeBytes,
        checksumSha256: snap.checksumSha256,
        createdAtIso: snap.createdAt.toISOString(),
        envelope: JSON.parse(snap.envelopeJson),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to fetch backup revision:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/members
  router.get('/workspaces/:workspaceId/members', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'AUDITOR']);
      if (!ctx) return;
      const members = await listWorkspaceMembers(ctx.workspaceId);
      res.json({
        members: members.map((m) => ({
          id: m.id,
          email: m.email,
          role: m.role,
          status: m.status,
          displayName: m.displayName,
          createdAtIso: m.createdAt.toISOString(),
          revokedAtIso: m.revokedAt ? m.revokedAt.toISOString() : null,
        })),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to list workspace members:', error);
    }
  });

  // POST /api/cloud/workspaces/:workspaceId/members — OWNER only invite/change role
  router.post('/workspaces/:workspaceId/members', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER']);
      if (!ctx) return;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
      const role = typeof body['role'] === 'string' ? body['role'].trim().toUpperCase() : '';

      if (!EMAIL_RE.test(email)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (!VALID_CLOUD_ROLES.has(role)) {
        res.status(400).json({ error: 'Role must be OWNER, ACCOUNTANT, CASHIER, or AUDITOR.' });
        return;
      }

      const result = await upsertWorkspaceMember({
        workspaceId: ctx.workspaceId,
        email,
        role: role as CloudRole,
        invitedByUserId: ctx.user.id,
        invitedByEmail: ctx.user.email,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({
        member: result.member,
        ...(result.inviteToken ? { inviteToken: result.inviteToken } : {}),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to update workspace member:', error);
    }
  });

  // DELETE /api/cloud/workspaces/:workspaceId/members/:memberId — OWNER only revoke
  router.delete('/workspaces/:workspaceId/members/:memberId', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER']);
      if (!ctx) return;
      const memberId = Number(req.params['memberId']);
      if (!Number.isInteger(memberId) || memberId <= 0) {
        res.status(400).json({ error: 'Invalid member ID.' });
        return;
      }
      const result = await revokeWorkspaceMember({
        workspaceId: ctx.workspaceId,
        memberId,
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ revoked: true });
    } catch (error) {
      sendRouteError(res, 'Failed to revoke workspace member:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/devices
  router.get('/workspaces/:workspaceId/devices', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR']);
      if (!ctx) return;
      const devices = await listPairedCloudDevices(
        ctx.workspaceId,
        ctx.user.id,
        ctx.member.role === 'OWNER'
      );
      res.json({
        devices: devices.map((d) => ({
          id: d.id,
          label: d.label,
          roleSnapshot: d.roleSnapshot,
          userEmail: d.userEmail,
          createdAtIso: d.createdAt.toISOString(),
          lastUsedAtIso: d.lastUsedAt ? d.lastUsedAt.toISOString() : null,
          revokedAtIso: d.revokedAt ? d.revokedAt.toISOString() : null,
        })),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to list paired devices:', error);
    }
  });

  // POST /api/cloud/workspaces/:workspaceId/devices
  router.post('/workspaces/:workspaceId/devices', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR']);
      if (!ctx) return;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const label = typeof body['label'] === 'string' ? body['label'] : 'Counter Device';
      const paired = await createPairedCloudDevice({
        workspaceId: ctx.workspaceId,
        userId: ctx.user.id,
        email: ctx.user.email,
        role: ctx.member.role,
        label,
      });
      res.status(201).json(paired);
    } catch (error) {
      sendRouteError(res, 'Failed to pair device:', error);
    }
  });

  // DELETE /api/cloud/workspaces/:workspaceId/devices/:deviceId
  router.delete('/workspaces/:workspaceId/devices/:deviceId', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR']);
      if (!ctx) return;
      const deviceId = req.params['deviceId'] ?? '';
      if (!deviceId) {
        res.status(400).json({ error: 'Device ID is required.' });
        return;
      }
      const ok = await revokePairedCloudDevice({
        workspaceId: ctx.workspaceId,
        deviceId,
        actorUserId: ctx.user.id,
        actorEmail: ctx.user.email,
        actorRole: ctx.member.role,
        isOwner: ctx.member.role === 'OWNER',
      });
      if (!ok) {
        res.status(404).json({ error: 'Device not found or not permitted to revoke.' });
        return;
      }
      res.json({ revoked: true });
    } catch (error) {
      sendRouteError(res, 'Failed to revoke device:', error);
    }
  });

  // POST /api/cloud/workspaces/:workspaceId/ops — idempotent encrypted delta op append
  router.post('/workspaces/:workspaceId/ops', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'CASHIER']);
      if (!ctx) return;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const opId = typeof body['opId'] === 'string' ? body['opId'].trim() : '';
      const deviceId = typeof body['deviceId'] === 'string' ? body['deviceId'].trim().slice(0, 64) : null;
      const ciphertext = body['ciphertext'];
      if (!OP_ID_RE.test(opId)) {
        res.status(400).json({ error: 'Invalid opId format.' });
        return;
      }
      if (!isValidEncryptedEnvelope(ciphertext)) {
        res.status(400).json({ error: 'Delta operation must be a valid encrypted envelope.' });
        return;
      }
      const saved = await appendCloudDeltaOp({
        workspaceId: ctx.workspaceId,
        opId,
        deviceId,
        authorUserId: ctx.user.id,
        ciphertextJson: JSON.stringify(ciphertext),
      });
      res.status(saved.duplicate ? 200 : 201).json(saved);
    } catch (error) {
      sendRouteError(res, 'Failed to append encrypted delta op:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/ops
  router.get('/workspaces/:workspaceId/ops', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR']);
      if (!ctx) return;
      const sinceRaw = Number(req.query['sinceSeq'] ?? 0);
      const sinceSeq = Number.isInteger(sinceRaw) && sinceRaw >= 0 ? sinceRaw : 0;
      const limitRaw = Number(req.query['limit'] ?? 200);
      const limit = Number.isInteger(limitRaw) ? Math.min(500, Math.max(1, limitRaw)) : 200;
      const ops = await readCloudDeltaOps(ctx.workspaceId, sinceSeq, limit);
      res.json({
        ops: ops.map((o) => ({
          opId: o.opId,
          serverSeq: o.serverSeq,
          deviceId: o.deviceId,
          ciphertext: JSON.parse(o.ciphertextJson),
          createdAtIso: o.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to read encrypted delta ops:', error);
    }
  });

  // GET /api/cloud/workspaces/:workspaceId/audit
  router.get('/workspaces/:workspaceId/audit', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER', 'ACCOUNTANT', 'AUDITOR']);
      if (!ctx) return;
      const events = await listCloudAuditEvents(ctx.workspaceId);
      res.json({
        events: events.map((e) => ({
          ...e,
          createdAtIso: e.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      sendRouteError(res, 'Failed to load cloud audit events:', error);
    }
  });

  // DELETE /api/cloud/workspaces/:workspaceId — OWNER data-exit guarantee (cascading wipe)
  router.delete('/workspaces/:workspaceId', async (req: AuthRequest, res) => {
    try {
      const ctx = await resolveAuthedMember(req, res, ['OWNER']);
      if (!ctx) return;
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (body['confirm'] !== 'DELETE') {
        res.status(400).json({ error: 'Confirmation { confirm: "DELETE" } is required.' });
        return;
      }
      const deleted = await deleteCloudWorkspace(ctx.workspaceId);
      res.json({ deleted });
    } catch (error) {
      sendRouteError(res, 'Failed to delete cloud workspace:', error);
    }
  });

  return router;
}
