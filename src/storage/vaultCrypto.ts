import {
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
  safeJsonParse,
} from '../core/security';
import type { KoshLedgerState } from '../core/types';

export interface EncryptedVaultRecord {
  encryptedAtRest: true;
  schemaVersion: 1;
  savedAtIso: string;
  cipherEnvelope: EncryptedBackupEnvelope;
}

export function isEncryptedVaultRecord(value: unknown): value is EncryptedVaultRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<EncryptedVaultRecord>;
  return (
    r.encryptedAtRest === true &&
    r.schemaVersion === 1 &&
    !!r.cipherEnvelope &&
    r.cipherEnvelope.format === 'KOSH_ENCRYPTED_BACKUP'
  );
}

/**
 * Encrypts a full ledger state into an AES-256-GCM at-rest vault wrapper
 * suitable for local IndexedDB persistence.
 */
export async function encryptEnvelopeAtRest(
  state: KoshLedgerState,
  passphrase: string,
  options?: { iterations?: number; nowIso?: string }
): Promise<EncryptedVaultRecord> {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const cipherEnvelope = await encryptBackupPayload(state, passphrase, {
    iterations: options?.iterations,
    exportedAtIso: nowIso,
  });
  return {
    encryptedAtRest: true,
    schemaVersion: 1,
    savedAtIso: nowIso,
    cipherEnvelope,
  };
}

/**
 * Decrypts and structurally verifies an encrypted-at-rest vault wrapper.
 * Throws if passphrase is wrong or payload was tampered with.
 */
export async function decryptEnvelopeAtRest(
  record: EncryptedVaultRecord,
  passphrase: string
): Promise<KoshLedgerState> {
  if (!isEncryptedVaultRecord(record)) {
    throw new Error('Invalid encrypted vault record.');
  }
  const jsonText = await decryptBackupPayload(record.cipherEnvelope, passphrase);
  const parsed = safeJsonParse<Record<string, unknown>>(jsonText, 64 * 1024 * 1024);
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.invoices) ||
    !Array.isArray(parsed.accounts)
  ) {
    throw new Error('Decrypted storage payload failed structural validation.');
  }
  return parsed as unknown as KoshLedgerState;
}
