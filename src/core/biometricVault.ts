/**
 * Zero-dependency WebAuthn Platform Authenticator (Face Unlock / Fingerprint)
 * vault helper for Kosh's offline AES-256-GCM DEK vault.
 *
 * Security invariant:
 *   - No biometric data ever enters Kosh, IndexedDB, or any server.
 *   - True cryptographic unlock uses the WebAuthn `prf` extension so a
 *     hardware-derived 256-bit secret wraps/unwraps a dedicated `bio_<userId>`
 *     slot in `WorkspaceDekBundle` (same model as PIN and Recovery Key).
 *   - On devices/browsers without `prf`, this module NEVER fakes encryption
 *     by storing a raw key in browser storage; it returns `PRF_UNSUPPORTED` and
 *     keeps PIN + Recovery Key mandatory.
 */
import { err, ok, type DomainError, type Result } from './result';
import { base64ToBytes, bytesToBase64 } from './security';

const BIO_REGISTRY_PREFIX = 'kosh_bio_creds_v1_';
const PRF_KEY_MIN_LENGTH = 32;

export interface BiometricCredentialRecord {
  readonly credentialIdBase64: string;
  readonly userId: string;
  readonly label: string;
  readonly rpId: string;
  readonly prfSaltBase64: string;
  readonly prfEnabled: boolean;
  readonly createdAtIso: string;
  readonly lastUsedAtIso?: string;
}

export interface BiometricCapabilities {
  readonly supported: boolean;
  readonly platformAuthenticatorAvailable: boolean;
  readonly isSecureContext: boolean;
  readonly isFramed: boolean;
  readonly reason?: 'NO_WEBAUTHN' | 'INSECURE_CONTEXT' | 'NO_PLATFORM_AUTH' | 'BLOCKED_IFRAME';
}

export function biometricDekSlotId(userId: string): string {
  const safe = userId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return `bio_${safe}`;
}

function getRegistryStorageKey(workspaceId: string): string {
  const safe = (workspaceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${BIO_REGISTRY_PREFIX}${safe}`;
}

function deriveSecretFromPrfOutput(prfBytes: ArrayBuffer): string {
  const bytes = new Uint8Array(prfBytes);
  if (bytes.byteLength < PRF_KEY_MIN_LENGTH) {
    throw new Error('WebAuthn PRF output was shorter than 32 bytes.');
  }
  return bytesToBase64(bytes);
}

export function isValidBiometricRecord(raw: unknown): raw is BiometricCredentialRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.credentialIdBase64 === 'string' &&
    r.credentialIdBase64.length > 0 &&
    typeof r.userId === 'string' &&
    r.userId.length > 0 &&
    typeof r.label === 'string' &&
    r.label.length > 0 &&
    typeof r.rpId === 'string' &&
    r.rpId.length > 0 &&
    typeof r.prfSaltBase64 === 'string' &&
    r.prfSaltBase64.length > 0 &&
    typeof r.prfEnabled === 'boolean' &&
    typeof r.createdAtIso === 'string'
  );
}

export function loadBiometricCredentials(
  workspaceId: string,
  storage?: Pick<Storage, 'getItem'>
): BiometricCredentialRecord[] {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return [];
    const raw = target.getItem(getRegistryStorageKey(workspaceId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidBiometricRecord);
  } catch {
    // Corrupted registry degrades safely to PIN-only unlock.
    return [];
  }
}

export function saveBiometricCredentials(
  workspaceId: string,
  records: readonly BiometricCredentialRecord[],
  storage?: Pick<Storage, 'setItem'>
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  target.setItem(getRegistryStorageKey(workspaceId), JSON.stringify(records));
}

export function upsertBiometricCredential(
  workspaceId: string,
  record: BiometricCredentialRecord,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): BiometricCredentialRecord[] {
  const existing = loadBiometricCredentials(workspaceId, storage).filter(
    (r) => !(r.userId === record.userId && r.rpId === record.rpId)
  );
  const next = [...existing, record];
  saveBiometricCredentials(workspaceId, next, storage);
  return next;
}

export function removeBiometricCredential(
  workspaceId: string,
  userId: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): BiometricCredentialRecord[] {
  const existing = loadBiometricCredentials(workspaceId, storage);
  const next = existing.filter((r) => r.userId !== userId);
  saveBiometricCredentials(workspaceId, next, storage);
  return next;
}

export function touchBiometricCredential(
  workspaceId: string,
  userId: string,
  atIso = new Date().toISOString(),
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): void {
  const existing = loadBiometricCredentials(workspaceId, storage);
  const next = existing.map((r) => (r.userId === userId ? { ...r, lastUsedAtIso: atIso } : r));
  saveBiometricCredentials(workspaceId, next, storage);
}

export async function detectBiometricCapabilities(): Promise<BiometricCapabilities> {
  if (typeof window === 'undefined' || typeof globalThis.PublicKeyCredential === 'undefined') {
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      isSecureContext: false,
      isFramed: false,
      reason: 'NO_WEBAUTHN',
    };
  }
  const isSecureContext = Boolean(window.isSecureContext);
  const isFramed = (() => {
    try {
      return window.self !== window.top;
    } catch {
      // Cross-origin frame access throws SecurityError.
      return true;
    }
  })();

  if (!isSecureContext) {
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      isSecureContext,
      isFramed,
      reason: 'INSECURE_CONTEXT',
    };
  }

  let available = false;
  try {
    available =
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
        ? await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        : false;
  } catch {
    // Browser blocked authenticator probe (common in restricted iframes).
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      isSecureContext,
      isFramed,
      reason: isFramed ? 'BLOCKED_IFRAME' : 'NO_PLATFORM_AUTH',
    };
  }

  if (!available) {
    return {
      supported: false,
      platformAuthenticatorAvailable: false,
      isSecureContext,
      isFramed,
      reason: 'NO_PLATFORM_AUTH',
    };
  }

  return {
    supported: true,
    platformAuthenticatorAvailable: true,
    isSecureContext,
    isFramed,
  };
}

interface PrfExtensionResults {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
}

/**
 * Registers a device-bound Face Unlock / Fingerprint passkey and checks for
 * hardware WebAuthn `prf` support so Kosh can derive a real AES-256-GCM wrapping secret.
 */
export async function enrollBiometricCredential(params: {
  workspaceId: string;
  userId: string;
  userName: string;
  label: string;
  rpName?: string;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<Result<{ record: BiometricCredentialRecord; prfSecretBase64?: string }, DomainError>> {
  const caps = await detectBiometricCapabilities();
  if (!caps.supported) {
    return err({
      code: caps.reason ?? 'UNAVAILABLE',
      message:
        caps.reason === 'BLOCKED_IFRAME'
          ? 'Biometrics are blocked inside an embedded frame. Open Kosh directly or install as PWA.'
          : caps.reason === 'INSECURE_CONTEXT'
            ? 'Face / Fingerprint requires HTTPS (or localhost).'
            : 'No platform Face / Fingerprint authenticator was detected on this device.',
    });
  }

  const rpId = window.location.hostname;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  const userHandle = new TextEncoder().encode(`${params.workspaceId}:${params.userId}`).slice(0, 64);

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        rp: { name: params.rpName ?? 'Kosh Accounting', id: rpId },
        user: {
          id: userHandle,
          name: params.userName,
          displayName: params.userName,
        },
        challenge,
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60_000,
        attestation: 'none',
        extensions: {
          prf: {
            eval: { first: prfSalt },
          },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return err({ code: 'CANCELLED', message: 'Biometric enrollment was cancelled.' });
    }

    const ext = credential.getClientExtensionResults() as PrfExtensionResults;
    const prfFirst = ext.prf?.results?.first;
    const prfEnabled = Boolean(ext.prf?.enabled || prfFirst);

    if (!prfEnabled) {
      return err({
        code: 'PRF_UNSUPPORTED',
        message:
          'This browser does not support WebAuthn PRF hardware key derivation yet. PIN unlock remains active to keep encrypted books protected.',
      });
    }

    const record: BiometricCredentialRecord = {
      credentialIdBase64: bytesToBase64(new Uint8Array(credential.rawId)),
      userId: params.userId,
      label: params.label.trim() || `${params.userName} Device`,
      rpId,
      prfSaltBase64: bytesToBase64(prfSalt),
      prfEnabled: true,
      createdAtIso: new Date().toISOString(),
    };
    upsertBiometricCredential(params.workspaceId, record, params.storage);

    return ok({
      record,
      ...(prfFirst ? { prfSecretBase64: deriveSecretFromPrfOutput(prfFirst) } : {}),
    });
  } catch (cause) {
    return err({
      code: 'ENROLL_FAILED',
      message: cause instanceof Error ? cause.message : 'Could not enroll biometric credential.',
    });
  }
}

/**
 * Prompts the device Face / Fingerprint sensor and returns the deterministic
 * PRF secret used to unwrap the `bio_<userId>` DEK vault slot.
 */
export async function authenticateBiometricForDek(params: {
  record: BiometricCredentialRecord;
}): Promise<Result<{ prfSecretBase64: string }, DomainError>> {
  if (typeof window === 'undefined' || !navigator.credentials?.get) {
    return err({ code: 'NO_WEBAUTHN', message: 'WebAuthn is unavailable in this environment.' });
  }
  if (!params.record.prfEnabled) {
    return err({
      code: 'PRF_UNSUPPORTED',
      message: 'This biometric credential cannot derive an encryption key. Use your PIN.',
    });
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const credId = base64ToBytes(params.record.credentialIdBase64);
  const prfSalt = base64ToBytes(params.record.prfSaltBase64);

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        rpId: params.record.rpId,
        challenge,
        allowCredentials: [{ type: 'public-key', id: credId.buffer.slice(credId.byteOffset, credId.byteOffset + credId.byteLength) as ArrayBuffer }],
        userVerification: 'required',
        timeout: 60_000,
        extensions: {
          prf: {
            eval: { first: prfSalt.buffer.slice(prfSalt.byteOffset, prfSalt.byteOffset + prfSalt.byteLength) as ArrayBuffer },
          },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return err({ code: 'CANCELLED', message: 'Biometric prompt was cancelled.' });
    }
    const ext = assertion.getClientExtensionResults() as PrfExtensionResults;
    const prfFirst = ext.prf?.results?.first;
    if (!prfFirst) {
      return err({
        code: 'PRF_MISSING',
        message: 'Authenticator did not return a PRF key. Use your PIN instead.',
      });
    }
    return ok({ prfSecretBase64: deriveSecretFromPrfOutput(prfFirst) });
  } catch (cause) {
    return err({
      code: 'AUTH_FAILED',
      message: cause instanceof Error ? cause.message : 'Biometric verification failed.',
    });
  }
}
