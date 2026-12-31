import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    passwordHash: text('password_hash'),
    displayName: text('display_name'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_idx').on(table.email)]
);

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  userAgent: text('user_agent'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  businessName: text('business_name').notNull(),
  panVatNo: text('pan_vat_no').default('').notNull(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id)
    .notNull(),
  autoBackupEnabled: boolean('auto_backup_enabled').default(true).notNull(),
  currentRevision: integer('current_revision').default(0).notNull(),
  lastBackupAt: timestamp('last_backup_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role').notNull(), // OWNER | ACCOUNTANT | CASHIER | AUDITOR
    status: text('status').default('ACTIVE').notNull(), // ACTIVE | INVITED | REVOKED
    inviteTokenHash: text('invite_token_hash'),
    invitedByUserId: integer('invited_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => [uniqueIndex('workspace_members_ws_email_idx').on(table.workspaceId, table.email)]
);

export const encryptedSnapshots = pgTable(
  'encrypted_snapshots',
  {
    id: serial('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    revision: integer('revision').notNull(),
    envelopeJson: text('envelope_json').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    uploadedByUserId: integer('uploaded_by_user_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('encrypted_snapshots_ws_rev_idx').on(table.workspaceId, table.revision)]
);

export const pairedDevices = pgTable('paired_devices', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  roleSnapshot: text('role_snapshot').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at'),
  revokedAt: timestamp('revoked_at'),
});

export const encryptedDeltaOps = pgTable(
  'encrypted_delta_ops',
  {
    id: serial('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    opId: text('op_id').notNull(),
    serverSeq: integer('server_seq').notNull(),
    deviceId: text('device_id'),
    authorUserId: integer('author_user_id').references(() => users.id),
    ciphertextJson: text('ciphertext_json').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('encrypted_delta_ops_ws_op_idx').on(table.workspaceId, table.opId),
    uniqueIndex('encrypted_delta_ops_ws_seq_idx').on(table.workspaceId, table.serverSeq),
  ]
);

export const cloudAuditEvents = pgTable('cloud_audit_events', {
  id: serial('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorEmail: text('actor_email'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  detail: text('detail').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
