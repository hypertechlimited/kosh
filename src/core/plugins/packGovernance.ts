/**
 * Plugin Platform v2 Governance:
 *   - Semver compatibility checks (`minKoshVersion`)
 *   - Offline publisher key revocation list (CRL) validation
 *   - Dry-run upgrade diff preview before activating any pack
 *   - Expanded declarative slot descriptors (`TAX_RULE_PACK`, `LABEL_TEMPLATE`,
 *     `THERMAL_PRINT_TEMPLATE`, `ERP_IMPORTER`)
 */
import { err, ok, type DomainError, type Result } from '../result';
import type { PluginSlot } from './types';

export const KOSH_HOST_VERSION = '2.0.0';

export const EXTENDED_DECLARATIVE_SLOTS: readonly PluginSlot[] = [
  'INVOICE_VALIDATOR',
  'PRINT_TEMPLATE',
  'BANK_PARSER',
  'TAX_RULE_PACK' as PluginSlot,
  'LABEL_TEMPLATE',
  'THERMAL_PRINT_TEMPLATE',
  'ERP_IMPORTER',
];

export interface RevokedPublisherKeyEntry {
  readonly keyId: string;
  readonly reason: string;
  readonly revokedAtIso: string;
}

export interface OfflineRevocationList {
  readonly format: 'KOSH_PLUGIN_CRL';
  readonly version: 1;
  readonly issuedAtIso: string;
  readonly revokedKeys: readonly RevokedPublisherKeyEntry[];
}

export interface PackVersionCandidate {
  readonly id: string;
  readonly version: string;
  readonly minKoshVersion?: string;
  readonly capabilities: readonly string[];
  readonly publisherKeyId?: string;
  readonly effectiveFromFy?: string;
  readonly ruleCount?: number;
  readonly footerLineCount?: number;
}

export interface PackUpgradeDiff {
  readonly packId: string;
  readonly kind: 'NEW_INSTALL' | 'UPGRADE' | 'DOWNGRADE' | 'SAME_VERSION';
  readonly previousVersion: string | null;
  readonly nextVersion: string;
  readonly addedCapabilities: readonly string[];
  readonly removedCapabilities: readonly string[];
  readonly ruleCountDelta: number;
  readonly footerLineDelta: number;
  readonly warnings: readonly string[];
}

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)/;

export function parseSemver(raw: string): [number, number, number] | null {
  const m = SEMVER_RE.exec(raw.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  }
  return 0;
}

export function checkHostCompatibility(
  minKoshVersion: string | undefined,
  hostVersion = KOSH_HOST_VERSION
): Result<{ compatible: true }, DomainError> {
  if (!minKoshVersion || !minKoshVersion.trim()) {
    return ok({ compatible: true });
  }
  if (!parseSemver(minKoshVersion)) {
    return err({
      code: 'INVALID_MIN_VERSION',
      message: `Invalid minKoshVersion "${minKoshVersion}". Expected semver (e.g. 2.0.0).`,
    });
  }
  if (compareSemver(hostVersion, minKoshVersion) < 0) {
    return err({
      code: 'INCOMPATIBLE_HOST',
      message: `Pack requires Kosh >= ${minKoshVersion} (current host: ${hostVersion}).`,
    });
  }
  return ok({ compatible: true });
}

export function validateRevocationList(raw: unknown): Result<OfflineRevocationList, DomainError> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return err({ code: 'INVALID_CRL', message: 'Revocation list must be a JSON object.' });
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== 'KOSH_PLUGIN_CRL' || obj.version !== 1 || typeof obj.issuedAtIso !== 'string') {
    return err({ code: 'INVALID_CRL_HEADER', message: 'Expected KOSH_PLUGIN_CRL version 1.' });
  }
  if (!Array.isArray(obj.revokedKeys)) {
    return err({ code: 'INVALID_CRL_KEYS', message: 'revokedKeys must be an array.' });
  }
  const cleaned: RevokedPublisherKeyEntry[] = [];
  for (const item of obj.revokedKeys) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    if (
      typeof entry.keyId === 'string' &&
      entry.keyId.trim().length > 0 &&
      typeof entry.reason === 'string' &&
      typeof entry.revokedAtIso === 'string'
    ) {
      cleaned.push({
        keyId: entry.keyId.trim(),
        reason: entry.reason.trim().slice(0, 160),
        revokedAtIso: entry.revokedAtIso.trim(),
      });
    }
  }
  return ok({
    format: 'KOSH_PLUGIN_CRL',
    version: 1,
    issuedAtIso: obj.issuedAtIso,
    revokedKeys: cleaned,
  });
}

export function isPublisherKeyRevoked(
  keyId: string | undefined,
  crl: OfflineRevocationList | null | undefined
): RevokedPublisherKeyEntry | null {
  if (!keyId || !crl) return null;
  return crl.revokedKeys.find((k) => k.keyId === keyId) ?? null;
}

/**
 * Computes a deterministic pre-activation diff so shop owners and CAs see
 * capability escalations, version downgrades, or revoked publisher keys before installing.
 */
export function buildPackUpgradeDiff(
  existing: PackVersionCandidate | null,
  candidate: PackVersionCandidate,
  crl?: OfflineRevocationList | null,
  hostVersion = KOSH_HOST_VERSION
): PackUpgradeDiff {
  const warnings: string[] = [];
  const compat = checkHostCompatibility(candidate.minKoshVersion, hostVersion);
  if (!compat.ok) warnings.push(compat.error.message);

  const revoked = isPublisherKeyRevoked(candidate.publisherKeyId, crl);
  if (revoked) {
    warnings.push(`Publisher key "${revoked.keyId}" is revoked: ${revoked.reason}`);
  }

  const prevCaps = new Set(existing?.capabilities ?? []);
  const nextCaps = new Set(candidate.capabilities);
  const addedCapabilities = [...nextCaps].filter((c) => !prevCaps.has(c)).sort();
  const removedCapabilities = [...prevCaps].filter((c) => !nextCaps.has(c)).sort();

  let kind: PackUpgradeDiff['kind'] = 'NEW_INSTALL';
  if (existing) {
    const cmp = compareSemver(candidate.version, existing.version);
    kind = cmp > 0 ? 'UPGRADE' : cmp < 0 ? 'DOWNGRADE' : 'SAME_VERSION';
    if (kind === 'DOWNGRADE') {
      warnings.push(`Downgrading pack from ${existing.version} to ${candidate.version}.`);
    }
    if (addedCapabilities.length > 0) {
      warnings.push(`Pack requests new capability(ies): ${addedCapabilities.join(', ')}.`);
    }
  }

  return {
    packId: candidate.id,
    kind,
    previousVersion: existing?.version ?? null,
    nextVersion: candidate.version,
    addedCapabilities,
    removedCapabilities,
    ruleCountDelta: (candidate.ruleCount ?? 0) - (existing?.ruleCount ?? 0),
    footerLineDelta: (candidate.footerLineCount ?? 0) - (existing?.footerLineCount ?? 0),
    warnings,
  };
}
