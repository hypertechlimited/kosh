import crypto from 'node:crypto';
import { and, desc, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import {
  generateInviteToken,
  hashOpaqueToken,
} from '../lib/passwordAuth.ts';
import { db } from './index.ts';
import {
  cloudAuditEvents,
  encryptedDeltaOps,
  encryptedSnapshots,
  pairedDevices,
  users,
  workspaceMembers,
  workspaces,
} from './schema.ts';

export type CloudRole = 'OWNER' | 'ACCOUNTANT' | 'CASHIER' | 'AUDITOR';

export const VALID_CLOUD_ROLES: ReadonlySet<string> = new Set([
  'OWNER',
  'ACCOUNTANT',
  'CASHIER',
  'AUDITOR',
]);

const MAX_RETAINED_SNAPSHOTS = 25;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashDeviceToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function dbFail(context: string, error: unknown): never {
  console.error(`Cloud SQL error (${context}):`, error);
  throw new Error('Cloud database request failed. Please try again later.', { cause: error });
}

export async function listUserWorkspaces(userId: number) {
  try {
    return await db
      .select({
        workspaceId: workspaces.id,
        businessName: workspaces.businessName,
        panVatNo: workspaces.panVatNo,
        autoBackupEnabled: workspaces.autoBackupEnabled,
        currentRevision: workspaces.currentRevision,
        lastBackupAt: workspaces.lastBackupAt,
        role: workspaceMembers.role,
        memberStatus: workspaceMembers.status,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.status, 'ACTIVE')))
      .orderBy(desc(workspaces.updatedAt));
  } catch (error) {
    dbFail('listUserWorkspaces', error);
  }
}

export async function getActiveMembership(workspaceId: string, userId: number) {
  try {
    const rows = await db
      .select({
        id: workspaceMembers.id,
        workspaceId: workspaceMembers.workspaceId,
        userId: workspaceMembers.userId,
        email: workspaceMembers.email,
        role: workspaceMembers.role,
        status: workspaceMembers.status,
      })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
          eq(workspaceMembers.status, 'ACTIVE')
        )
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    dbFail('getActiveMembership', error);
  }
}

export async function logCloudAuditEvent(input: {
  workspaceId: string;
  actorUserId?: number | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  detail: string;
}) {
  try {
    await db.insert(cloudAuditEvents).values({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action.slice(0, 64),
      detail: input.detail.slice(0, 280),
    });
  } catch (error) {
    console.error('Failed to record cloud audit event:', error);
  }
}

export async function createOrUpdateCloudWorkspace(input: {
  workspaceId: string;
  businessName: string;
  panVatNo: string;
  autoBackupEnabled: boolean;
  actorUserId: number;
  actorEmail: string;
}): Promise<
  | { ok: true; created: boolean; role: CloudRole; workspace: typeof workspaces.$inferSelect }
  | { ok: false; status: 403; error: string }
> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        const createdRows = await tx
          .insert(workspaces)
          .values({
            id: input.workspaceId,
            businessName: input.businessName.slice(0, 140),
            panVatNo: input.panVatNo.slice(0, 24),
            ownerUserId: input.actorUserId,
            autoBackupEnabled: input.autoBackupEnabled,
            currentRevision: 0,
          })
          .returning();
        const created = createdRows[0];
        if (!created) throw new Error('Workspace creation returned empty row.');

        await tx.insert(workspaceMembers).values({
          workspaceId: input.workspaceId,
          userId: input.actorUserId,
          email: normalizeEmail(input.actorEmail),
          role: 'OWNER',
          status: 'ACTIVE',
          invitedByUserId: input.actorUserId,
        });

        await tx.insert(cloudAuditEvents).values({
          workspaceId: input.workspaceId,
          actorUserId: input.actorUserId,
          actorEmail: normalizeEmail(input.actorEmail),
          actorRole: 'OWNER',
          action: 'CLOUD_ENABLED',
          detail: `Enabled Kosh Cloud backup for ${created.businessName}.`,
        });

        return { ok: true as const, created: true, role: 'OWNER' as CloudRole, workspace: created };
      }

      const memberRows = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, input.workspaceId),
            eq(workspaceMembers.userId, input.actorUserId),
            eq(workspaceMembers.status, 'ACTIVE')
          )
        )
        .limit(1);
      const member = memberRows[0];
      if (!member || member.role !== 'OWNER') {
        return {
          ok: false as const,
          status: 403 as const,
          error: 'Only the workspace Owner can modify cloud backup settings.',
        };
      }

      const updatedRows = await tx
        .update(workspaces)
        .set({
          businessName: input.businessName.slice(0, 140),
          panVatNo: input.panVatNo.slice(0, 24),
          autoBackupEnabled: input.autoBackupEnabled,
          updatedAt: new Date(),
        })
        .where(eq(workspaces.id, input.workspaceId))
        .returning();
      const updated = updatedRows[0] ?? existing;

      await tx.insert(cloudAuditEvents).values({
        workspaceId: input.workspaceId,
        actorUserId: input.actorUserId,
        actorEmail: normalizeEmail(input.actorEmail),
        actorRole: 'OWNER',
        action: 'SETTINGS_UPDATED',
        detail: `Auto-backup ${input.autoBackupEnabled ? 'enabled' : 'paused'}.`,
      });

      return { ok: true as const, created: false, role: 'OWNER' as CloudRole, workspace: updated };
    });
  } catch (error) {
    dbFail('createOrUpdateCloudWorkspace', error);
  }
}

export async function getCloudWorkspaceStatus(workspaceId: string) {
  try {
    const wsRows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const workspace = wsRows[0];
    if (!workspace) return null;

    const snapCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(encryptedSnapshots)
      .where(eq(encryptedSnapshots.workspaceId, workspaceId));

    const devCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(pairedDevices)
      .where(and(eq(pairedDevices.workspaceId, workspaceId), isNull(pairedDevices.revokedAt)));

    const latestSnapRows = await db
      .select({
        revision: encryptedSnapshots.revision,
        sizeBytes: encryptedSnapshots.sizeBytes,
        createdAt: encryptedSnapshots.createdAt,
      })
      .from(encryptedSnapshots)
      .where(eq(encryptedSnapshots.workspaceId, workspaceId))
      .orderBy(desc(encryptedSnapshots.revision))
      .limit(1);

    return {
      workspace,
      snapshotCount: snapCountRows[0]?.count ?? 0,
      activeDeviceCount: devCountRows[0]?.count ?? 0,
      latestSnapshot: latestSnapRows[0] ?? null,
    };
  } catch (error) {
    dbFail('getCloudWorkspaceStatus', error);
  }
}

export async function saveEncryptedCloudSnapshot(input: {
  workspaceId: string;
  envelopeJson: string;
  expectedRevision: number | null;
  actorUserId: number;
  actorEmail: string;
  actorRole: string;
}): Promise<
  | { ok: true; revision: number; savedAtIso: string; sizeBytes: number; checksumSha256: string }
  | { ok: false; status: 404 | 409; error: string; currentRevision?: number; lastBackupAtIso?: string | null }
> {
  const sizeBytes = Buffer.byteLength(input.envelopeJson, 'utf8');
  const checksumSha256 = crypto.createHash('sha256').update(input.envelopeJson, 'utf8').digest('hex');

  try {
    return await db.transaction(async (tx) => {
      const wsRows = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId))
        .for('update')
        .limit(1);

      const ws = wsRows[0];
      if (!ws) {
        return { ok: false as const, status: 404 as const, error: 'Cloud backup is not enabled for this workspace yet.' };
      }

      if (input.expectedRevision !== null && input.expectedRevision !== ws.currentRevision) {
        return {
          ok: false as const,
          status: 409 as const,
          error: `A newer cloud backup (rev ${ws.currentRevision}) exists. Pull or review before overwriting.`,
          currentRevision: ws.currentRevision,
          lastBackupAtIso: ws.lastBackupAt ? ws.lastBackupAt.toISOString() : null,
        };
      }

      const nextRevision = ws.currentRevision + 1;
      const now = new Date();

      await tx.insert(encryptedSnapshots).values({
        workspaceId: input.workspaceId,
        revision: nextRevision,
        envelopeJson: input.envelopeJson,
        sizeBytes,
        checksumSha256,
        uploadedByUserId: input.actorUserId,
        createdAt: now,
      });

      await tx
        .update(workspaces)
        .set({
          currentRevision: nextRevision,
          lastBackupAt: now,
          updatedAt: now,
        })
        .where(eq(workspaces.id, input.workspaceId));

      // Keep only the newest MAX_RETAINED_SNAPSHOTS revisions per workspace
      const cutoff = nextRevision - MAX_RETAINED_SNAPSHOTS;
      if (cutoff > 0) {
        await tx
          .delete(encryptedSnapshots)
          .where(
            and(
              eq(encryptedSnapshots.workspaceId, input.workspaceId),
              lte(encryptedSnapshots.revision, cutoff)
            )
          );
      }

      await tx.insert(cloudAuditEvents).values({
        workspaceId: input.workspaceId,
        actorUserId: input.actorUserId,
        actorEmail: normalizeEmail(input.actorEmail),
        actorRole: input.actorRole,
        action: 'BACKUP_UPLOADED',
        detail: `Uploaded encrypted snapshot rev ${nextRevision} (${sizeBytes} bytes).`,
      });

      return {
        ok: true as const,
        revision: nextRevision,
        savedAtIso: now.toISOString(),
        sizeBytes,
        checksumSha256,
      };
    });
  } catch (error) {
    dbFail('saveEncryptedCloudSnapshot', error);
  }
}

export async function getEncryptedSnapshot(workspaceId: string, revision?: number) {
  try {
    const query =
      revision !== undefined
        ? db
            .select({
              revision: encryptedSnapshots.revision,
              envelopeJson: encryptedSnapshots.envelopeJson,
              sizeBytes: encryptedSnapshots.sizeBytes,
              checksumSha256: encryptedSnapshots.checksumSha256,
              createdAt: encryptedSnapshots.createdAt,
            })
            .from(encryptedSnapshots)
            .where(
              and(
                eq(encryptedSnapshots.workspaceId, workspaceId),
                eq(encryptedSnapshots.revision, revision)
              )
            )
            .limit(1)
        : db
            .select({
              revision: encryptedSnapshots.revision,
              envelopeJson: encryptedSnapshots.envelopeJson,
              sizeBytes: encryptedSnapshots.sizeBytes,
              checksumSha256: encryptedSnapshots.checksumSha256,
              createdAt: encryptedSnapshots.createdAt,
            })
            .from(encryptedSnapshots)
            .where(eq(encryptedSnapshots.workspaceId, workspaceId))
            .orderBy(desc(encryptedSnapshots.revision))
            .limit(1);

    const rows = await query;
    return rows[0] ?? null;
  } catch (error) {
    dbFail('getEncryptedSnapshot', error);
  }
}

export async function listSnapshotHistory(workspaceId: string) {
  try {
    return await db
      .select({
        revision: encryptedSnapshots.revision,
        sizeBytes: encryptedSnapshots.sizeBytes,
        checksumSha256: encryptedSnapshots.checksumSha256,
        createdAt: encryptedSnapshots.createdAt,
        uploadedByEmail: users.email,
      })
      .from(encryptedSnapshots)
      .leftJoin(users, eq(encryptedSnapshots.uploadedByUserId, users.id))
      .where(eq(encryptedSnapshots.workspaceId, workspaceId))
      .orderBy(desc(encryptedSnapshots.revision))
      .limit(MAX_RETAINED_SNAPSHOTS);
  } catch (error) {
    dbFail('listSnapshotHistory', error);
  }
}

export async function listWorkspaceMembers(workspaceId: string) {
  try {
    return await db
      .select({
        id: workspaceMembers.id,
        email: workspaceMembers.email,
        role: workspaceMembers.role,
        status: workspaceMembers.status,
        userId: workspaceMembers.userId,
        displayName: users.displayName,
        createdAt: workspaceMembers.createdAt,
        revokedAt: workspaceMembers.revokedAt,
      })
      .from(workspaceMembers)
      .leftJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(workspaceMembers.createdAt);
  } catch (error) {
    dbFail('listWorkspaceMembers', error);
  }
}

export async function upsertWorkspaceMember(input: {
  workspaceId: string;
  email: string;
  role: CloudRole;
  invitedByUserId: number;
  invitedByEmail: string;
}) {
  const email = normalizeEmail(input.email);
  try {
    return await db.transaction(async (tx) => {
      // Prevent demoting the sole active OWNER
      const existingRows = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, input.workspaceId),
            eq(workspaceMembers.email, email)
          )
        )
        .limit(1);
      const existing = existingRows[0];

      if (existing && existing.role === 'OWNER' && existing.status === 'ACTIVE' && input.role !== 'OWNER') {
        const owners = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, input.workspaceId),
              eq(workspaceMembers.role, 'OWNER'),
              eq(workspaceMembers.status, 'ACTIVE')
            )
          );
        if ((owners[0]?.count ?? 0) <= 1) {
          return {
            ok: false as const,
            status: 400 as const,
            error: 'Cannot demote the only Owner of this workspace.',
          };
        }
      }

      const targetUserRows = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const targetUser = targetUserRows[0];

      const isAlreadyBound = Boolean(targetUser || existing?.userId);
      const inviteToken = isAlreadyBound ? null : generateInviteToken();
      const inviteTokenHash = inviteToken ? hashOpaqueToken(inviteToken) : null;

      const savedRows = await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: input.workspaceId,
          userId: targetUser?.id ?? null,
          email,
          role: input.role,
          status: targetUser ? 'ACTIVE' : 'INVITED',
          inviteTokenHash,
          invitedByUserId: input.invitedByUserId,
          revokedAt: null,
        })
        .onConflictDoUpdate({
          target: [workspaceMembers.workspaceId, workspaceMembers.email],
          set: {
            role: input.role,
            userId: targetUser?.id ?? existing?.userId ?? null,
            status: isAlreadyBound ? 'ACTIVE' : 'INVITED',
            inviteTokenHash,
            revokedAt: null,
          },
        })
        .returning({
          id: workspaceMembers.id,
          workspaceId: workspaceMembers.workspaceId,
          userId: workspaceMembers.userId,
          email: workspaceMembers.email,
          role: workspaceMembers.role,
          status: workspaceMembers.status,
          createdAt: workspaceMembers.createdAt,
          revokedAt: workspaceMembers.revokedAt,
        });

      await tx.insert(cloudAuditEvents).values({
        workspaceId: input.workspaceId,
        actorUserId: input.invitedByUserId,
        actorEmail: normalizeEmail(input.invitedByEmail),
        actorRole: 'OWNER',
        action: 'MEMBER_UPDATED',
        detail: `Granted ${input.role} access to ${email}.`,
      });

      return { ok: true as const, member: savedRows[0], inviteToken };
    });
  } catch (error) {
    dbFail('upsertWorkspaceMember', error);
  }
}

export async function acceptWorkspaceInvite(input: {
  userId: number;
  email: string;
  inviteToken: string;
}): Promise<
  | { ok: true; workspaceId: string; role: CloudRole }
  | { ok: false; status: 400 | 404; error: string }
> {
  const token = input.inviteToken.trim();
  if (!token.startsWith('kshi_')) {
    return { ok: false, status: 400, error: 'Invalid invite code format.' };
  }
  const email = normalizeEmail(input.email);
  const inviteTokenHash = hashOpaqueToken(token);
  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.inviteTokenHash, inviteTokenHash),
            eq(workspaceMembers.email, email),
            eq(workspaceMembers.status, 'INVITED')
          )
        )
        .limit(1);
      const invite = rows[0];
      if (!invite) {
        return {
          ok: false as const,
          status: 404 as const,
          error: 'Invite code not found, already used, or issued for a different email.',
        };
      }

      await tx
        .update(workspaceMembers)
        .set({
          userId: input.userId,
          status: 'ACTIVE',
          inviteTokenHash: null,
          revokedAt: null,
        })
        .where(eq(workspaceMembers.id, invite.id));

      await tx.insert(cloudAuditEvents).values({
        workspaceId: invite.workspaceId,
        actorUserId: input.userId,
        actorEmail: email,
        actorRole: invite.role,
        action: 'MEMBER_JOINED',
        detail: `${email} accepted invite as ${invite.role}.`,
      });

      return {
        ok: true as const,
        workspaceId: invite.workspaceId,
        role: invite.role as CloudRole,
      };
    });
  } catch (error) {
    dbFail('acceptWorkspaceInvite', error);
  }
}

export async function revokeWorkspaceMember(input: {
  workspaceId: string;
  memberId: number;
  actorUserId: number;
  actorEmail: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.id, input.memberId),
            eq(workspaceMembers.workspaceId, input.workspaceId)
          )
        )
        .limit(1);
      const target = targetRows[0];
      if (!target) {
        return { ok: false as const, status: 404 as const, error: 'Member not found.' };
      }

      if (target.role === 'OWNER' && target.status === 'ACTIVE') {
        const owners = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, input.workspaceId),
              eq(workspaceMembers.role, 'OWNER'),
              eq(workspaceMembers.status, 'ACTIVE')
            )
          );
        if ((owners[0]?.count ?? 0) <= 1) {
          return {
            ok: false as const,
            status: 400 as const,
            error: 'Cannot revoke the only Owner of this workspace.',
          };
        }
      }

      const now = new Date();
      await tx
        .update(workspaceMembers)
        .set({ status: 'REVOKED', revokedAt: now })
        .where(eq(workspaceMembers.id, target.id));

      // Cascade-revoke all paired devices belonging to the removed staff member
      if (target.userId !== null) {
        await tx
          .update(pairedDevices)
          .set({ revokedAt: now })
          .where(
            and(
              eq(pairedDevices.workspaceId, input.workspaceId),
              eq(pairedDevices.userId, target.userId),
              isNull(pairedDevices.revokedAt)
            )
          );
      }

      await tx.insert(cloudAuditEvents).values({
        workspaceId: input.workspaceId,
        actorUserId: input.actorUserId,
        actorEmail: normalizeEmail(input.actorEmail),
        actorRole: 'OWNER',
        action: 'MEMBER_REVOKED',
        detail: `Revoked ${target.role} access for ${target.email}.`,
      });

      return { ok: true as const };
    });
  } catch (error) {
    dbFail('revokeWorkspaceMember', error);
  }
}

export async function listPairedCloudDevices(
  workspaceId: string,
  requesterUserId: number,
  isOwner: boolean
) {
  try {
    const cond = isOwner
      ? eq(pairedDevices.workspaceId, workspaceId)
      : and(eq(pairedDevices.workspaceId, workspaceId), eq(pairedDevices.userId, requesterUserId));

    return await db
      .select({
        id: pairedDevices.id,
        label: pairedDevices.label,
        roleSnapshot: pairedDevices.roleSnapshot,
        userId: pairedDevices.userId,
        userEmail: users.email,
        createdAt: pairedDevices.createdAt,
        lastUsedAt: pairedDevices.lastUsedAt,
        revokedAt: pairedDevices.revokedAt,
      })
      .from(pairedDevices)
      .leftJoin(users, eq(pairedDevices.userId, users.id))
      .where(cond)
      .orderBy(desc(pairedDevices.createdAt));
  } catch (error) {
    dbFail('listPairedCloudDevices', error);
  }
}

export async function createPairedCloudDevice(input: {
  workspaceId: string;
  userId: number;
  email: string;
  role: CloudRole;
  label: string;
}) {
  const deviceId = `dev_${crypto.randomBytes(6).toString('hex')}`;
  const rawToken = `ksh_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashDeviceToken(rawToken);
  const safeLabel = input.label.trim().slice(0, 80) || 'POS Device';

  try {
    await db.insert(pairedDevices).values({
      id: deviceId,
      workspaceId: input.workspaceId,
      userId: input.userId,
      label: safeLabel,
      roleSnapshot: input.role,
      tokenHash,
    });

    await logCloudAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      actorEmail: input.email,
      actorRole: input.role,
      action: 'DEVICE_PAIRED',
      detail: `Paired device "${safeLabel}".`,
    });

    return {
      device: {
        id: deviceId,
        label: safeLabel,
        roleSnapshot: input.role,
      },
      deviceToken: rawToken,
    };
  } catch (error) {
    dbFail('createPairedCloudDevice', error);
  }
}

export async function revokePairedCloudDevice(input: {
  workspaceId: string;
  deviceId: string;
  actorUserId: number;
  actorEmail: string;
  actorRole: string;
  isOwner: boolean;
}) {
  try {
    const cond = input.isOwner
      ? and(eq(pairedDevices.id, input.deviceId), eq(pairedDevices.workspaceId, input.workspaceId))
      : and(
          eq(pairedDevices.id, input.deviceId),
          eq(pairedDevices.workspaceId, input.workspaceId),
          eq(pairedDevices.userId, input.actorUserId)
        );

    const updated = await db
      .update(pairedDevices)
      .set({ revokedAt: new Date() })
      .where(cond)
      .returning({ id: pairedDevices.id, label: pairedDevices.label });

    if (!updated[0]) return false;

    await logCloudAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: 'DEVICE_REVOKED',
      detail: `Revoked device "${updated[0].label}".`,
    });
    return true;
  } catch (error) {
    dbFail('revokePairedCloudDevice', error);
  }
}

export async function appendCloudDeltaOp(input: {
  workspaceId: string;
  opId: string;
  deviceId: string | null;
  authorUserId: number;
  ciphertextJson: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select({ serverSeq: encryptedDeltaOps.serverSeq })
        .from(encryptedDeltaOps)
        .where(
          and(
            eq(encryptedDeltaOps.workspaceId, input.workspaceId),
            eq(encryptedDeltaOps.opId, input.opId)
          )
        )
        .limit(1);
      if (existing[0]) {
        return { duplicate: true as const, serverSeq: existing[0].serverSeq };
      }

      const maxRow = await tx
        .select({ maxSeq: sql<number>`coalesce(max(${encryptedDeltaOps.serverSeq}), 0)::int` })
        .from(encryptedDeltaOps)
        .where(eq(encryptedDeltaOps.workspaceId, input.workspaceId));

      const nextSeq = (maxRow[0]?.maxSeq ?? 0) + 1;
      await tx.insert(encryptedDeltaOps).values({
        workspaceId: input.workspaceId,
        opId: input.opId,
        serverSeq: nextSeq,
        deviceId: input.deviceId,
        authorUserId: input.authorUserId,
        ciphertextJson: input.ciphertextJson,
      });

      return { duplicate: false as const, serverSeq: nextSeq };
    });
  } catch (error) {
    dbFail('appendCloudDeltaOp', error);
  }
}

export async function readCloudDeltaOps(workspaceId: string, sinceSeq: number, limit: number) {
  try {
    return await db
      .select({
        opId: encryptedDeltaOps.opId,
        serverSeq: encryptedDeltaOps.serverSeq,
        deviceId: encryptedDeltaOps.deviceId,
        ciphertextJson: encryptedDeltaOps.ciphertextJson,
        createdAt: encryptedDeltaOps.createdAt,
      })
      .from(encryptedDeltaOps)
      .where(
        and(
          eq(encryptedDeltaOps.workspaceId, workspaceId),
          gt(encryptedDeltaOps.serverSeq, sinceSeq)
        )
      )
      .orderBy(encryptedDeltaOps.serverSeq)
      .limit(limit);
  } catch (error) {
    dbFail('readCloudDeltaOps', error);
  }
}

export async function listCloudAuditEvents(workspaceId: string) {
  try {
    return await db
      .select({
        id: cloudAuditEvents.id,
        actorEmail: cloudAuditEvents.actorEmail,
        actorRole: cloudAuditEvents.actorRole,
        action: cloudAuditEvents.action,
        detail: cloudAuditEvents.detail,
        createdAt: cloudAuditEvents.createdAt,
      })
      .from(cloudAuditEvents)
      .where(eq(cloudAuditEvents.workspaceId, workspaceId))
      .orderBy(desc(cloudAuditEvents.createdAt))
      .limit(100);
  } catch (error) {
    dbFail('listCloudAuditEvents', error);
  }
}

export async function deleteCloudWorkspace(workspaceId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .returning({ id: workspaces.id });
    return deleted.length > 0;
  } catch (error) {
    dbFail('deleteCloudWorkspace', error);
  }
}
