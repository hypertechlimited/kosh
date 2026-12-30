import { computeTrialBalance } from './doubleEntry';
import { verifyAuditChain } from './ird/auditAndSeq';
import { base64ToBytes, bytesToBase64, toArrayBuffer } from './security';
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
  const tipEntryHash = state.auditLogs[state.auditLogs.length - 1]?.entryHash ?? '0'.repeat(64);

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
    await crypto.subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, toArrayBuffer(canonicalCheckpointBytes(payload)))
  );

  return {
    format: 'KOSH_AUDIT_CHECKPOINT',
    version: 1,
    algorithm: 'Ed25519',
    payload,
    publicKeyBase64: bytesToBase64(spki),
    signatureBase64: bytesToBase64(sig),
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
      toArrayBuffer(base64ToBytes(checkpoint.publicKeyBase64)),
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      pubKey,
      toArrayBuffer(base64ToBytes(checkpoint.signatureBase64)),
      toArrayBuffer(canonicalCheckpointBytes(checkpoint.payload))
    );
  } catch {
    return false;
  }
}
