import { and, eq, ne } from 'drizzle-orm';
import {
  generateSessionToken,
  generateUserUid,
  getSessionExpiryDate,
  hashOpaqueToken,
} from '../lib/passwordAuth.ts';
import { db } from './index.ts';
import { users, userSessions } from './schema.ts';

const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export interface AuthenticatedCloudUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function dbFail(context: string, error: unknown): never {
  console.error(`Cloud SQL error (${context}):`, error);
  throw new Error('Cloud database request failed. Please try again later.', { cause: error });
}

export async function createLocalUserAccount(input: {
  email: string;
  passwordHash: string;
  displayName?: string | null;
}): Promise<
  | { ok: true; user: AuthenticatedCloudUser }
  | { ok: false; status: 409; error: string }
> {
  const email = normalizeEmail(input.email);
  const displayName = input.displayName?.trim().slice(0, 120) || null;
  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing[0]) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: generateUserUid(),
        email,
        passwordHash: input.passwordHash,
        displayName,
        updatedAt: new Date(),
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
      });

    const user = inserted[0];
    if (!user) throw new Error('User record unavailable after insert.');
    return { ok: true, user };
  } catch (error: unknown) {
    const pgCode =
      (error as { code?: string; cause?: { code?: string } } | null)?.code ??
      (error as { cause?: { code?: string } } | null)?.cause?.code;
    if (pgCode === '23505') {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }
    dbFail('createLocalUserAccount', error);
  }
}

export async function findUserByEmail(email: string) {
  const normalized = normalizeEmail(email);
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        passwordHash: users.passwordHash,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    dbFail('findUserByEmail', error);
  }
}

export async function findUserById(userId: number) {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        passwordHash: users.passwordHash,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    dbFail('findUserById', error);
  }
}

export async function createUserSession(input: {
  userId: number;
  userAgent?: string | null;
}): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const tokenHash = hashOpaqueToken(token);
  const expiresAt = getSessionExpiryDate();
  const safeUa = input.userAgent ? input.userAgent.slice(0, 200) : null;
  try {
    await db.insert(userSessions).values({
      userId: input.userId,
      tokenHash,
      userAgent: safeUa,
      expiresAt,
    });
    return { token, expiresAt };
  } catch (error) {
    dbFail('createUserSession', error);
  }
}

export async function verifySessionToken(rawToken: string): Promise<{
  sessionId: number;
  tokenHash: string;
  user: AuthenticatedCloudUser;
} | null> {
  if (!rawToken || !rawToken.startsWith('kshs_')) return null;
  const tokenHash = hashOpaqueToken(rawToken);
  const now = new Date();
  try {
    const rows = await db
      .select({
        sessionId: userSessions.id,
        expiresAt: userSessions.expiresAt,
        lastUsedAt: userSessions.lastUsedAt,
        userId: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(eq(userSessions.tokenHash, tokenHash))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    if (row.expiresAt.getTime() <= now.getTime()) {
      await db.delete(userSessions).where(eq(userSessions.id, row.sessionId));
      return null;
    }

    if (now.getTime() - row.lastUsedAt.getTime() > SESSION_TOUCH_INTERVAL_MS) {
      await db
        .update(userSessions)
        .set({ lastUsedAt: now })
        .where(eq(userSessions.id, row.sessionId));
    }

    return {
      sessionId: row.sessionId,
      tokenHash,
      user: {
        id: row.userId,
        uid: row.uid,
        email: row.email,
        displayName: row.displayName,
      },
    };
  } catch (error) {
    dbFail('verifySessionToken', error);
  }
}

export async function revokeUserSession(tokenHash: string): Promise<void> {
  try {
    await db.delete(userSessions).where(eq(userSessions.tokenHash, tokenHash));
  } catch (error) {
    dbFail('revokeUserSession', error);
  }
}

export async function updateUserPasswordAndRevokeOtherSessions(input: {
  userId: number;
  passwordHash: string;
  keepSessionId: number;
}): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash: input.passwordHash, updatedAt: new Date() })
        .where(eq(users.id, input.userId));
      await tx
        .delete(userSessions)
        .where(and(eq(userSessions.userId, input.userId), ne(userSessions.id, input.keepSessionId)));
    });
  } catch (error) {
    dbFail('updateUserPasswordAndRevokeOtherSessions', error);
  }
}
