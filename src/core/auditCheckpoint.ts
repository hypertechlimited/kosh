import { computeTrialBalance } from './doubleEntry';
import { verifyAuditChain } from './ird/auditAndSeq';
import type { KoshLedgerState } from './types';

export interface SignedAuditCheckpoint {
  format: 'KOSH_AUDIT_CHECKPOINT';
  version: 1;
  algorithm: 'Ed25519';
  payload: {
    legalName: string;
    panVatNo: string;
    fiscalYear: string;
    auditCount: number;
    tipEntryHash: string;
    auditChainValid: boolean;
    invoiceCount: number;
    voucherCount: number;
    trialBalanceBalanced: boolean;
    signedAtIso: string;
  };
  publicKeyBase64: string;
  signatureBase64: string;
}

function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function toArrayBuf(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function canonicalCheckpointBytes(payload: SignedAuditCheckpoint['payload']): Uint8Array {
  const canonical = JSON.stringify({
    legalName: payload.legalName,
    panVatNo: payload.panVatNo,
    fiscalYear: payload.fiscalYear,
    auditCount: payload.auditCount,
    tipEntryHash: payload.tipEntryHash,
    auditChainValid: payload.auditChainValid,
    invoiceCount: payload.invoiceCount,
    voucherCount: payload.voucherCount,
    trialBalanceBalanced: payload.trialBalanceBalanced,
    signedAtIso: payload.signedAtIso,
  });
  return new TextEncoder().encode(canonical);
}

export async function createSignedAuditCheckpoint(
  state: KoshLedgerState,
  signedAtIso: string = new Date().toISOString()
): Promise<SignedAuditCheckpoint> {
  const auditCheck = verifyAuditChain(state.auditLogs);
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const tipEntryHash =
    state.auditLogs.length > 0
      ? state.auditLogs[state.auditLogs.length - 1].entryHash
      : '0'.repeat(64);

  const payload: SignedAuditCheckpoint['payload'] = {
    legalName: state.company.legalName,
    panVatNo: state.company.panVatNo,
    fiscalYear: state.company.fiscalYear,
    auditCount: state.auditLogs.length,
    tipEntryHash,
    auditChainValid: auditCheck.valid,
    invoiceCount: state.invoices.length,
    voucherCount: state.journalEntries.length,
    trialBalanceBalanced: tb.isBalanced,
    signedAtIso,
  };

  const keyPair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, toArrayBuf(canonicalCheckpointBytes(payload)))
  );

  return {
    format: 'KOSH_AUDIT_CHECKPOINT',
    version: 1,
    algorithm: 'Ed25519',
    payload,
    publicKeyBase64: bytesToB64(spki),
    signatureBase64: bytesToB64(sig),
  };
}

export async function verifySignedAuditCheckpoint(
  checkpoint: SignedAuditCheckpoint
): Promise<boolean> {
  try {
    if (
      !checkpoint ||
      checkpoint.format !== 'KOSH_AUDIT_CHECKPOINT' ||
      checkpoint.algorithm !== 'Ed25519' ||
      !checkpoint.payload ||
      !checkpoint.publicKeyBase64 ||
      !checkpoint.signatureBase64
    ) {
      return false;
    }
    const pubKey = await crypto.subtle.importKey(
      'spki',
      toArrayBuf(b64ToBytes(checkpoint.publicKeyBase64)),
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      pubKey,
      toArrayBuf(b64ToBytes(checkpoint.signatureBase64)),
      toArrayBuf(canonicalCheckpointBytes(checkpoint.payload))
    );
  } catch {
    return false;
  }
}
