import {
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
  IMPORT_LIMITS,
  redactSensitiveLedgerFields,
  safeJsonParse,
} from './security';
import type { KoshLedgerState } from './types';

export interface FiscalYearArchiveSummary {
  companyName: string;
  panVatNo: string;
  fiscalYear: string;
  invoiceCount: number;
  creditNoteCount: number;
  purchaseCount: number;
  debitNoteCount: number;
  journalEntryCount: number;
  isClosed: boolean;
  exportedAtIso: string;
}

export interface KoshFyArchiveEnvelope {
  format: 'KOSH_FY_ARCHIVE';
  version: 1;
  fiscalYear: string;
  payloadSha256: string;
  summary: FiscalYearArchiveSummary;
  encryptedEnvelope: EncryptedBackupEnvelope;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeSha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Collects distinct Bikram Sambat fiscal years present across the ledger
 * (most recent first) for FY archive export selection.
 */
export function listAvailableFiscalYears(state: Readonly<KoshLedgerState>): string[] {
  const years = new Set<string>();
  if (state.company.fiscalYear) years.add(state.company.fiscalYear);
  for (const closed of state.closedFiscalYears ?? []) {
    if (closed.fiscalYear) years.add(closed.fiscalYear);
  }
  for (const inv of state.invoices) {
    if (inv.fiscalYear) years.add(inv.fiscalYear);
  }
  for (const p of state.purchases) {
    if (p.fiscalYear) years.add(p.fiscalYear);
  }
  for (const jv of state.journalEntries) {
    if (jv.fiscalYear) years.add(jv.fiscalYear);
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

/**
 * Builds a redacted, FY-scoped ledger slice suitable for BYOS cold storage
 * (USB drive, S3/R2, Google Drive) or external CA audit handoff.
 * Secrets (cbmsToken) are always stripped before archiving.
 */
export function buildFiscalYearArchivePayload(
  state: Readonly<KoshLedgerState>,
  fiscalYear: string,
  exportedAtIso: string = new Date().toISOString()
): { summary: FiscalYearArchiveSummary; filteredState: KoshLedgerState } {
  const fy = fiscalYear.trim();
  if (!fy) {
    throw new Error('Fiscal year is required for archive export.');
  }

  const redacted = redactSensitiveLedgerFields(state as KoshLedgerState);
  const invoices = redacted.invoices.filter((i) => i.fiscalYear === fy);
  const creditNotes = redacted.creditNotes.filter((c) => c.fiscalYear === fy);
  const purchases = redacted.purchases.filter((p) => p.fiscalYear === fy);
  const debitNotes = redacted.debitNotes.filter((d) => d.fiscalYear === fy);
  const journalEntries = redacted.journalEntries.filter((j) => j.fiscalYear === fy);
  const isClosed = (redacted.closedFiscalYears ?? []).some((c) => c.fiscalYear === fy);

  const filteredState: KoshLedgerState = {
    ...redacted,
    company: {
      ...redacted.company,
      fiscalYear: fy,
    },
    invoices,
    creditNotes,
    purchases,
    debitNotes,
    journalEntries,
    quotations: (redacted.quotations ?? []).filter((q) => q.fiscalYear === fy),
    challans: (redacted.challans ?? []).filter((ch) => ch.fiscalYear === fy),
    gatePasses: (redacted.gatePasses ?? []).filter((gp) => gp.fiscalYear === fy),
    purchaseOrders: (redacted.purchaseOrders ?? []).filter((po) => po.fiscalYear === fy),
    grnRecords: (redacted.grnRecords ?? []).filter((grn) => grn.fiscalYear === fy),
    udharoSettlements: redacted.udharoSettlements.filter((u) => u.fiscalYear === fy),
    payrollRecords: redacted.payrollRecords.filter((pr) => pr.fiscalYear === fy),
  };

  const summary: FiscalYearArchiveSummary = {
    companyName: filteredState.company.legalName,
    panVatNo: filteredState.company.panVatNo,
    fiscalYear: fy,
    invoiceCount: invoices.length,
    creditNoteCount: creditNotes.length,
    purchaseCount: purchases.length,
    debitNoteCount: debitNotes.length,
    journalEntryCount: journalEntries.length,
    isClosed,
    exportedAtIso,
  };

  return { summary, filteredState };
}

export function isFyArchiveEnvelope(rawText: string): boolean {
  try {
    const parsed = safeJsonParse<Record<string, unknown>>(rawText, IMPORT_LIMITS.MAX_BACKUP_BYTES);
    return (
      !!parsed &&
      typeof parsed === 'object' &&
      parsed.format === 'KOSH_FY_ARCHIVE' &&
      parsed.version === 1 &&
      typeof parsed.payloadSha256 === 'string' &&
      !!parsed.encryptedEnvelope
    );
  } catch {
    // Non-JSON or oversized text is simply not an FY archive envelope
    return false;
  }
}

/**
 * Encrypts a redacted FY-scoped ledger slice using Kosh's existing AES-256-GCM
 * PBKDF2-SHA256 helper (`encryptBackupPayload`) and attaches a SHA-256 integrity hash.
 */
export async function encryptFiscalYearArchive(
  state: Readonly<KoshLedgerState>,
  fiscalYear: string,
  passphrase: string,
  options?: { iterations?: number; exportedAtIso?: string }
): Promise<KoshFyArchiveEnvelope> {
  const exportedAtIso = options?.exportedAtIso ?? new Date().toISOString();
  const { summary, filteredState } = buildFiscalYearArchivePayload(state, fiscalYear, exportedAtIso);
  const canonicalText = JSON.stringify(filteredState);
  const payloadSha256 = await computeSha256Hex(canonicalText);
  const encryptedEnvelope = await encryptBackupPayload(filteredState, passphrase, {
    iterations: options?.iterations,
    exportedAtIso,
  });

  return {
    format: 'KOSH_FY_ARCHIVE',
    version: 1,
    fiscalYear: summary.fiscalYear,
    payloadSha256,
    summary,
    encryptedEnvelope,
  };
}

export async function verifyAndDecryptFiscalYearArchive(
  rawTextOrEnvelope: string | KoshFyArchiveEnvelope,
  passphrase: string
): Promise<{
  ok: true;
  fiscalYear: string;
  summary: FiscalYearArchiveSummary;
  state: KoshLedgerState;
} | {
  ok: false;
  error: string;
}> {
  let parsed: unknown;
  if (typeof rawTextOrEnvelope === 'string') {
    try {
      parsed = safeJsonParse(rawTextOrEnvelope, IMPORT_LIMITS.MAX_BACKUP_BYTES);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Malformed FY archive JSON.' };
    }
  } else {
    parsed = rawTextOrEnvelope;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'FY archive must be a JSON object.' };
  }

  const env = parsed as Record<string, unknown>;
  if (
    env.format !== 'KOSH_FY_ARCHIVE' ||
    env.version !== 1 ||
    typeof env.fiscalYear !== 'string' ||
    typeof env.payloadSha256 !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(env.payloadSha256) ||
    !env.encryptedEnvelope ||
    typeof env.encryptedEnvelope !== 'object'
  ) {
    return { ok: false, error: 'Invalid KOSH_FY_ARCHIVE v1 envelope.' };
  }

  let decryptedJson: string;
  try {
    decryptedJson = await decryptBackupPayload(
      env.encryptedEnvelope as EncryptedBackupEnvelope,
      passphrase
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Incorrect passphrase or tampered FY archive.',
    };
  }

  const computedHash = await computeSha256Hex(decryptedJson);
  if (!constantTimeHexEqual(computedHash.toLowerCase(), env.payloadSha256.toLowerCase())) {
    return {
      ok: false,
      error: 'FY archive integrity check failed: SHA-256 mismatch.',
    };
  }

  let state: KoshLedgerState;
  try {
    state = safeJsonParse<KoshLedgerState>(decryptedJson, IMPORT_LIMITS.MAX_BACKUP_BYTES);
  } catch {
    return { ok: false, error: 'Decrypted FY archive payload is malformed JSON.' };
  }

  if (!state || typeof state !== 'object' || !state.company || !Array.isArray(state.invoices)) {
    return { ok: false, error: 'Decrypted FY archive is missing required ledger collections.' };
  }

  return {
    ok: true,
    fiscalYear: env.fiscalYear,
    summary: env.summary as FiscalYearArchiveSummary,
    state,
  };
}

export function formatFyArchiveFilename(panVatNo: string, fiscalYear: string): string {
  const safePan = panVatNo.replace(/[^a-zA-Z0-9-]/g, '') || 'ledger';
  const safeFy = fiscalYear.replace(/[^0-9]/g, '-');
  return `kosh-fy-${safeFy}-${safePan}.archive.enc.json`;
}
