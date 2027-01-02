import { base64ToBytes, bytesToBase64, safeJsonParse, toArrayBuffer } from '../security';
import {
  ALLOWED_PLUGIN_CAPABILITIES,
  MAX_PRINT_FOOTER_LINE_CHARS,
  MAX_PRINT_FOOTER_LINES,
  type DeclarativeValidatorRule,
  type PluginCapability,
  type PluginSlot,
  type PluginTrustTier,
} from './types';

export const MAX_SIGNED_PACK_BYTES = 128 * 1024;
export const MAX_DECLARATIVE_RULES = 24;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[a-z0-9][a-z0-9-]{2,60}$/;
const VERSION_RE = /^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i;
const ALLOWED_PACK_SLOTS = new Set<PluginSlot>([
  'INVOICE_VALIDATOR',
  'PRINT_TEMPLATE',
  'BANK_PARSER',
  'RULE_PACK',
  'LABEL_TEMPLATE',
  'ERP_IMPORTER',
]);

export interface TrustedPublisherKey {
  keyId: string;
  label: string;
  publicKeySpkiBase64: string;
}

/**
 * Intentionally empty by default: community packs signed by unknown Ed25519 keys
 * verify cryptographic integrity cleanly but remain classified as CUSTOM_UNVERIFIED
 * until the publisher key is explicitly pinned.
 */
export const DEFAULT_TRUSTED_PUBLISHER_KEYS: readonly TrustedPublisherKey[] = [];

export interface DeclarativePluginPackManifest {
  id: string;
  name: string;
  nameNe: string;
  version: string;
  slot: Extract<
    PluginSlot,
    'INVOICE_VALIDATOR' | 'PRINT_TEMPLATE' | 'BANK_PARSER' | 'RULE_PACK' | 'LABEL_TEMPLATE' | 'ERP_IMPORTER'
  >;
  capabilities: PluginCapability[];
  description?: string;
  descriptionNe?: string;
  rules?: DeclarativeValidatorRule[];
  footerLines?: string[];
  labelConfig?: {
    size: '50x25mm' | '40x30mm';
    showPrice: boolean;
    showSku: boolean;
  };
  importColumns?: string[];
}

export interface SignedPluginPackEnvelope {
  format: 'KOSH_PLUGIN_PACK';
  version: 1;
  algorithm: 'Ed25519';
  publisherKeyId: string;
  publicKeySpkiBase64: string;
  signatureBase64: string;
  manifest: DeclarativePluginPackManifest;
  canonicalPayload: string;
}

export type SignatureCheckStatus =
  | 'VERIFIED'
  | 'INVALID_SIGNATURE'
  | 'PAYLOAD_MISMATCH'
  | 'UNSUPPORTED_RUNTIME';

export interface VerifyPluginPackResult {
  valid: boolean;
  trustTier: PluginTrustTier;
  signatureVerified: boolean;
  signatureStatus: SignatureCheckStatus;
  envelope?: SignedPluginPackEnvelope;
  error?: string;
}

/**
 * Produces deterministic canonical JSON with recursively sorted keys
 * so Ed25519 signatures remain stable across JS engines and formatters.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => !UNSAFE_KEYS.has(k) && obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`).join(',')}}`;
}

function isValidRule(raw: unknown): raw is DeclarativeValidatorRule {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.code !== 'string' || !/^[A-Z0-9_-]{2,32}$/.test(r.code)) return false;
  if (typeof r.title !== 'string' || !r.title.trim() || r.title.length > 100) return false;
  if (r.severity !== 'WARN' && r.severity !== 'BLOCK') return false;

  switch (r.kind) {
    case 'CASH_LIMIT':
      return typeof r.thresholdNpr === 'number' && Number.isFinite(r.thresholdNpr) && r.thresholdNpr > 0;
    case 'REQUIRE_BUYER_PAN':
      return (
        typeof r.thresholdNpr === 'number' &&
        Number.isFinite(r.thresholdNpr) &&
        r.thresholdNpr >= 0 &&
        (r.requireVat === undefined || typeof r.requireVat === 'boolean')
      );
    case 'REQUIRE_BATCH_EXPIRY':
      return true;
    case 'MIN_ITEM_COUNT':
      return typeof r.minCount === 'number' && Number.isInteger(r.minCount) && r.minCount >= 1 && r.minCount <= 100;
    default:
      return false;
  }
}

export function validateDeclarativePackManifest(raw: unknown): {
  valid: boolean;
  manifest?: DeclarativePluginPackManifest;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Plugin pack manifest must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !ID_RE.test(obj.id)) {
    return { valid: false, error: 'Manifest id must be kebab-case (3-61 chars).' };
  }
  if (typeof obj.name !== 'string' || !obj.name.trim() || obj.name.length > 80) {
    return { valid: false, error: 'Manifest name is required (<=80 chars).' };
  }
  const nameNe =
    typeof obj.nameNe === 'string' && obj.nameNe.trim() && obj.nameNe.length <= 100
      ? obj.nameNe.trim()
      : obj.name.trim();

  if (typeof obj.version !== 'string' || !VERSION_RE.test(obj.version)) {
    return { valid: false, error: 'Manifest version must be valid semver (e.g. 1.0.0).' };
  }
  if (typeof obj.slot !== 'string' || !ALLOWED_PACK_SLOTS.has(obj.slot as PluginSlot)) {
    return {
      valid: false,
      error:
        'Unsupported pack slot. Allowed: INVOICE_VALIDATOR, PRINT_TEMPLATE, BANK_PARSER, RULE_PACK, LABEL_TEMPLATE, ERP_IMPORTER.',
    };
  }
  if (!Array.isArray(obj.capabilities) || obj.capabilities.length === 0) {
    return { valid: false, error: 'Manifest must declare at least one allowed capability.' };
  }
  const caps: PluginCapability[] = [];
  for (const c of obj.capabilities) {
    if (typeof c !== 'string' || !ALLOWED_PLUGIN_CAPABILITIES.includes(c as PluginCapability)) {
      return { valid: false, error: `Forbidden or unknown capability "${String(c)}".` };
    }
    if (!caps.includes(c as PluginCapability)) {
      caps.push(c as PluginCapability);
    }
  }

  let rules: DeclarativeValidatorRule[] | undefined;
  if (obj.rules !== undefined) {
    if (!Array.isArray(obj.rules) || obj.rules.length > MAX_DECLARATIVE_RULES) {
      return { valid: false, error: `Rules must be an array of at most ${MAX_DECLARATIVE_RULES} entries.` };
    }
    for (const r of obj.rules) {
      if (!isValidRule(r)) {
        return { valid: false, error: 'One or more declarative validator rules are malformed.' };
      }
    }
    rules = obj.rules.map((r) => ({ ...r }));
  }

  let footerLines: string[] | undefined;
  if (obj.footerLines !== undefined) {
    if (!Array.isArray(obj.footerLines) || obj.footerLines.length > MAX_PRINT_FOOTER_LINES) {
      return { valid: false, error: `footerLines may contain at most ${MAX_PRINT_FOOTER_LINES} entries.` };
    }
    footerLines = [];
    for (const line of obj.footerLines) {
      if (typeof line !== 'string') {
        return { valid: false, error: 'footerLines entries must be strings.' };
      }
      const clean = line.trim().slice(0, MAX_PRINT_FOOTER_LINE_CHARS);
      if (clean) footerLines.push(clean);
    }
  }

  let labelConfig: DeclarativePluginPackManifest['labelConfig'];
  if (obj.labelConfig !== undefined) {
    if (!obj.labelConfig || typeof obj.labelConfig !== 'object' || Array.isArray(obj.labelConfig)) {
      return { valid: false, error: 'labelConfig must be an object.' };
    }
    const lc = obj.labelConfig as Record<string, unknown>;
    if ((lc.size !== '50x25mm' && lc.size !== '40x30mm') || typeof lc.showPrice !== 'boolean' || typeof lc.showSku !== 'boolean') {
      return { valid: false, error: 'labelConfig requires size (50x25mm|40x30mm), showPrice, and showSku booleans.' };
    }
    labelConfig = { size: lc.size, showPrice: lc.showPrice, showSku: lc.showSku };
  }

  let importColumns: string[] | undefined;
  if (obj.importColumns !== undefined) {
    if (!Array.isArray(obj.importColumns) || obj.importColumns.length === 0 || obj.importColumns.length > 24) {
      return { valid: false, error: 'importColumns must contain 1–24 column names.' };
    }
    importColumns = [];
    for (const col of obj.importColumns) {
      if (typeof col !== 'string' || !col.trim() || col.length > 48) {
        return { valid: false, error: 'importColumns entries must be non-empty strings (<=48 chars).' };
      }
      importColumns.push(col.trim());
    }
  }

  const slot = obj.slot as DeclarativePluginPackManifest['slot'];
  if ((slot === 'INVOICE_VALIDATOR' || slot === 'RULE_PACK') && (!rules || rules.length === 0)) {
    return { valid: false, error: `${slot} pack must declare at least one rule.` };
  }
  if (slot === 'LABEL_TEMPLATE' && !labelConfig) {
    return { valid: false, error: 'LABEL_TEMPLATE pack must declare labelConfig.' };
  }
  if (slot === 'ERP_IMPORTER' && (!importColumns || importColumns.length === 0)) {
    return { valid: false, error: 'ERP_IMPORTER pack must declare importColumns.' };
  }

  const manifest: DeclarativePluginPackManifest = {
    id: obj.id,
    name: obj.name.trim(),
    nameNe,
    version: obj.version,
    slot,
    capabilities: caps,
    ...(typeof obj.description === 'string' && obj.description.trim()
      ? { description: obj.description.trim().slice(0, 240) }
      : {}),
    ...(typeof obj.descriptionNe === 'string' && obj.descriptionNe.trim()
      ? { descriptionNe: obj.descriptionNe.trim().slice(0, 240) }
      : {}),
    ...(rules ? { rules } : {}),
    ...(footerLines ? { footerLines } : {}),
    ...(labelConfig ? { labelConfig } : {}),
    ...(importColumns ? { importColumns } : {}),
  };

  return { valid: true, manifest };
}

export async function generatePublisherKeyPair(): Promise<{
  publicKeySpkiBase64: string;
  privateKey: CryptoKey;
}> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('WebCrypto API is unavailable in this runtime.');
  }
  const pair = (await crypto.subtle.generateKey(
    { name: 'Ed25519' },
    false,
    ['sign', 'verify']
  )) as CryptoKeyPair;
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  return {
    publicKeySpkiBase64: bytesToBase64(new Uint8Array(spki)),
    privateKey: pair.privateKey,
  };
}

export async function signPluginPack(
  manifestInput: DeclarativePluginPackManifest,
  privateKey: CryptoKey,
  publicKeySpkiBase64: string,
  publisherKeyId: string
): Promise<SignedPluginPackEnvelope> {
  const checked = validateDeclarativePackManifest(manifestInput);
  if (!checked.valid || !checked.manifest) {
    throw new Error(checked.error || 'Invalid plugin pack manifest.');
  }
  const cleanKeyId = publisherKeyId.trim();
  if (!ID_RE.test(cleanKeyId)) {
    throw new Error('publisherKeyId must be kebab-case (3-61 chars).');
  }
  const canonicalPayload = canonicalJsonStringify(checked.manifest);
  const sigBuf = await crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    new TextEncoder().encode(canonicalPayload)
  );
  return {
    format: 'KOSH_PLUGIN_PACK',
    version: 1,
    algorithm: 'Ed25519',
    publisherKeyId: cleanKeyId,
    publicKeySpkiBase64: publicKeySpkiBase64.trim(),
    signatureBase64: bytesToBase64(new Uint8Array(sigBuf)),
    manifest: checked.manifest,
    canonicalPayload,
  };
}

export function classifyPackTrust(
  publisherKeyId: string,
  publicKeySpkiBase64: string,
  signatureVerified: boolean,
  trustedPublishers: readonly TrustedPublisherKey[] = DEFAULT_TRUSTED_PUBLISHER_KEYS
): PluginTrustTier {
  if (!signatureVerified) return 'CUSTOM_UNVERIFIED';
  const matched = trustedPublishers.find(
    (k) => k.keyId === publisherKeyId && k.publicKeySpkiBase64 === publicKeySpkiBase64
  );
  return matched ? 'SIGNED_COMMUNITY' : 'CUSTOM_UNVERIFIED';
}

export async function verifyPluginPack(
  rawJsonOrEnvelope: string | SignedPluginPackEnvelope,
  trustedPublishers: readonly TrustedPublisherKey[] = DEFAULT_TRUSTED_PUBLISHER_KEYS
): Promise<VerifyPluginPackResult> {
  let parsed: unknown;
  if (typeof rawJsonOrEnvelope === 'string') {
    if (!rawJsonOrEnvelope.trim()) {
      return {
        valid: false,
        trustTier: 'CUSTOM_UNVERIFIED',
        signatureVerified: false,
        signatureStatus: 'PAYLOAD_MISMATCH',
        error: 'Signed pack JSON is empty.',
      };
    }
    try {
      parsed = safeJsonParse(rawJsonOrEnvelope, MAX_SIGNED_PACK_BYTES);
    } catch (err) {
      return {
        valid: false,
        trustTier: 'CUSTOM_UNVERIFIED',
        signatureVerified: false,
        signatureStatus: 'PAYLOAD_MISMATCH',
        error: err instanceof Error ? err.message : 'Malformed plugin pack JSON.',
      };
    }
  } else {
    parsed = rawJsonOrEnvelope;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      trustTier: 'CUSTOM_UNVERIFIED',
      signatureVerified: false,
      signatureStatus: 'PAYLOAD_MISMATCH',
      error: 'Plugin pack must be a JSON object.',
    };
  }

  const env = parsed as Record<string, unknown>;
  if (
    env.format !== 'KOSH_PLUGIN_PACK' ||
    env.version !== 1 ||
    env.algorithm !== 'Ed25519' ||
    typeof env.publisherKeyId !== 'string' ||
    !ID_RE.test(env.publisherKeyId) ||
    typeof env.publicKeySpkiBase64 !== 'string' ||
    !env.publicKeySpkiBase64.trim() ||
    typeof env.signatureBase64 !== 'string' ||
    !env.signatureBase64.trim() ||
    typeof env.canonicalPayload !== 'string'
  ) {
    return {
      valid: false,
      trustTier: 'CUSTOM_UNVERIFIED',
      signatureVerified: false,
      signatureStatus: 'PAYLOAD_MISMATCH',
      error: 'Invalid KOSH_PLUGIN_PACK v1 Ed25519 envelope headers.',
    };
  }

  const manifestCheck = validateDeclarativePackManifest(env.manifest);
  if (!manifestCheck.valid || !manifestCheck.manifest) {
    return {
      valid: false,
      trustTier: 'CUSTOM_UNVERIFIED',
      signatureVerified: false,
      signatureStatus: 'PAYLOAD_MISMATCH',
      error: manifestCheck.error || 'Invalid plugin pack manifest.',
    };
  }

  const recomputedCanonical = canonicalJsonStringify(manifestCheck.manifest);
  if (recomputedCanonical !== env.canonicalPayload) {
    return {
      valid: false,
      trustTier: 'CUSTOM_UNVERIFIED',
      signatureVerified: false,
      signatureStatus: 'PAYLOAD_MISMATCH',
      error: 'Manifest does not match signed canonicalPayload (possible tampering).',
    };
  }

  const cleanEnvelope: SignedPluginPackEnvelope = {
    format: 'KOSH_PLUGIN_PACK',
    version: 1,
    algorithm: 'Ed25519',
    publisherKeyId: env.publisherKeyId,
    publicKeySpkiBase64: env.publicKeySpkiBase64.trim(),
    signatureBase64: env.signatureBase64.trim(),
    manifest: manifestCheck.manifest,
    canonicalPayload: recomputedCanonical,
  };

  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return {
      valid: true,
      trustTier: 'CUSTOM_UNVERIFIED',
      signatureVerified: false,
      signatureStatus: 'UNSUPPORTED_RUNTIME',
      envelope: cleanEnvelope,
    };
  }

  try {
    const spkiBytes = base64ToBytes(cleanEnvelope.publicKeySpkiBase64);
    const sigBytes = base64ToBytes(cleanEnvelope.signatureBase64);
    const pubKey = await crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify(
      { name: 'Ed25519' },
      pubKey,
      toArrayBuffer(sigBytes),
      new TextEncoder().encode(cleanEnvelope.canonicalPayload)
    );
    if (!ok) {
      return {
        valid: false,
        trustTier: 'CUSTOM_UNVERIFIED',
        signatureVerified: false,
        signatureStatus: 'INVALID_SIGNATURE',
        error: 'Ed25519 signature verification failed.',
      };
    }
    const trustTier = classifyPackTrust(
      cleanEnvelope.publisherKeyId,
      cleanEnvelope.publicKeySpkiBase64,
      true,
      trustedPublishers
    );
    return {
      valid: true,
      trustTier,
      signatureVerified: true,
      signatureStatus: 'VERIFIED',
      envelope: cleanEnvelope,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    // Graceful fallback if the host browser does not yet implement Ed25519 WebCrypto
    if (/not supported|unrecognized algorithm|not implemented/i.test(msg)) {
      return {
        valid: true,
        trustTier: 'CUSTOM_UNVERIFIED',
        signatureVerified: false,
        signatureStatus: 'UNSUPPORTED_RUNTIME',
        envelope: cleanEnvelope,
      };
    }
    return {
      valid: false,
      trustTier: 'CUSTOM_UNVERIFIED',
      signatureVerified: false,
      signatureStatus: 'INVALID_SIGNATURE',
      error: 'Ed25519 signature or public key is malformed.',
    };
  }
}
