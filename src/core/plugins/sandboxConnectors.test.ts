import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialKoshState } from '../../test-fixtures/seedData';
import {
  buildOpenBankingCsvConnectorSpec,
  buildTerminalOplogPackets,
  MOCK_CBMS_PAYLOADS,
  runCbmsPluginSandboxTest,
  simulateQrPaymentIntent,
  toQrSandboxChannel,
  validatePaisaAndPanWasm,
  verifySimulatedQrCallback,
} from './sandboxConnectors';
import type { DeclarativeValidatorRule } from './types';

test('simulateQrPaymentIntent generates verified SANDBOX_SIMULATION payloads for all 3 connectors', () => {
  const fonepay = simulateQrPaymentIntent({
    channel: 'FONEPAY_QR',
    amountNpr: 1250.5,
    merchantPan: '301234567',
    seed: 'seed-1',
  });
  assert.equal(fonepay.mode, 'SANDBOX_SIMULATION');
  assert.equal(fonepay.signatureVerified, true);
  assert.equal(fonepay.amountPaisa, 125050);
  assert.match(fonepay.referenceId, /^FP-SBX-[0-9A-F]{8}$/);
  assert.equal(fonepay.payload.network, 'FONEPAY_DYNAMIC_QR');

  const esewa = simulateQrPaymentIntent({
    channel: 'ESEWA',
    amountNpr: 500,
    merchantPan: '301234567',
    seed: 'seed-2',
  });
  assert.equal(esewa.mode, 'SANDBOX_SIMULATION');
  assert.equal(esewa.signatureVerified, true);
  assert.match(esewa.referenceId, /^ESW-SBX-[0-9A-F]{8}$/);
  assert.equal(esewa.payload.product_code, 'EPAYTEST');
  assert.equal(esewa.payload.signed_field_names, 'total_amount,transaction_uuid,product_code');

  const cips = simulateQrPaymentIntent({
    channel: 'CONNECTIPS',
    amountNpr: 25000,
    merchantPan: '301234567',
    seed: 'seed-3',
  });
  assert.equal(cips.mode, 'SANDBOX_SIMULATION');
  assert.equal(cips.signatureVerified, true);
  assert.match(cips.referenceId, /^CIPS-SBX-[0-9A-F]{8}$/);
  assert.equal(cips.payload.txnAmtPaisa, 2500000);
});

test('verifySimulatedQrCallback rejects tampered amount, referenceId, mode, and digest', () => {
  const clean = simulateQrPaymentIntent({
    channel: 'FONEPAY_QR',
    amountNpr: 1000,
    merchantPan: '301234567',
    seed: 'tamper-test',
  });
  assert.equal(verifySimulatedQrCallback(clean), true);
  assert.equal(verifySimulatedQrCallback({ ...clean, amountPaisa: 1001 }), false);
  assert.equal(verifySimulatedQrCallback({ ...clean, referenceId: 'FP-SBX-DEADBEEF' }), false);
  assert.equal(
    verifySimulatedQrCallback({
      ...clean,
      mode: 'LIVE' as unknown as 'SANDBOX_SIMULATION',
    }),
    false
  );
  assert.equal(verifySimulatedQrCallback({ ...clean, digest: 'bad' }), false);
});

test('simulateQrPaymentIntent supports timeout and failed outcomes and normalizes channels', () => {
  assert.equal(toQrSandboxChannel('ESEWA'), 'ESEWA');
  assert.equal(toQrSandboxChannel('CONNECTIPS'), 'CONNECTIPS');
  assert.equal(toQrSandboxChannel('BANK_TRANSFER'), 'FONEPAY_QR');

  const timeoutRes = simulateQrPaymentIntent({
    channel: 'ESEWA',
    amountNpr: 300,
    outcome: 'SIMULATED_TIMEOUT',
    seed: 'to-1',
  });
  assert.equal(timeoutRes.status, 'SIMULATED_TIMEOUT');
  assert.equal(timeoutRes.signatureVerified, true);

  const failedRes = simulateQrPaymentIntent({
    channel: 'CONNECTIPS',
    amountNpr: 300,
    outcome: 'SIMULATED_FAILED',
    seed: 'fail-1',
  });
  assert.equal(failedRes.status, 'SIMULATED_FAILED');
  assert.equal(failedRes.signatureVerified, true);
});

test('validatePaisaAndPanWasm returns deterministic kernel codes 0, 1, 2, 3', () => {
  const ok = validatePaisaAndPanWasm(11300000, 1300000, 9);
  assert.equal(ok.supported, true);
  assert.equal(ok.code, 0);
  assert.equal(ok.label, 'PASS');
  assert.equal(ok.ok, true);

  const zeroAmt = validatePaisaAndPanWasm(0, 0, 9);
  assert.equal(zeroAmt.code, 1);
  assert.equal(zeroAmt.label, 'AMOUNT_INVALID');

  const negAmt = validatePaisaAndPanWasm(-500, 0, 9);
  assert.equal(negAmt.code, 1);

  const badVat = validatePaisaAndPanWasm(1000, 2000, 9);
  assert.equal(badVat.code, 2);
  assert.equal(badVat.label, 'VAT_INVALID');

  const missingPan = validatePaisaAndPanWasm(1500000, 195000, 0);
  assert.equal(missingPan.code, 3);
  assert.equal(missingPan.label, 'PAN_REQUIRED_BLOCK');

  const shortPan = validatePaisaAndPanWasm(1500000, 195000, 5);
  assert.equal(shortPan.code, 3);

  const smallNoPan = validatePaisaAndPanWasm(500000, 65000, 0);
  assert.equal(smallNoPan.code, 0);
});

test('runCbmsPluginSandboxTest evaluates all 4 mock CBMS payloads with Wasm + declarative rules', async () => {
  const rules: DeclarativeValidatorRule[] = [
    {
      kind: 'CASH_LIMIT',
      code: 'CASH-100K',
      title: 'High cash invoice review',
      severity: 'WARN',
      thresholdNpr: 100000,
    },
    {
      kind: 'REQUIRE_BUYER_PAN',
      code: 'PAN-10K',
      title: 'Buyer PAN required',
      severity: 'BLOCK',
      thresholdNpr: 10000,
      requireVat: true,
    },
  ];

  const [valid, missingPan, highCash, negative] = MOCK_CBMS_PAYLOADS;

  const validRes = await runCbmsPluginSandboxTest(valid, rules);
  assert.equal(validRes.passed, true);
  assert.equal(validRes.wasmCode, 0);
  assert.equal(validRes.findings.length, 0);

  const missingPanRes = await runCbmsPluginSandboxTest(missingPan, rules);
  assert.equal(missingPanRes.passed, false);
  assert.equal(missingPanRes.wasmCode, 3);
  assert.ok(missingPanRes.findings.some((f) => f.severity === 'BLOCK' && f.code === 'WASM-3'));
  assert.ok(missingPanRes.findings.some((f) => f.code === 'PAN-10K'));

  const highCashRes = await runCbmsPluginSandboxTest(highCash, rules);
  assert.equal(highCashRes.passed, true);
  assert.equal(highCashRes.wasmCode, 0);
  assert.ok(highCashRes.findings.some((f) => f.severity === 'WARN' && f.code === 'CASH-100K'));

  const negativeRes = await runCbmsPluginSandboxTest(negative, rules);
  assert.equal(negativeRes.passed, false);
  assert.equal(negativeRes.wasmCode, 1);
  assert.ok(negativeRes.findings.some((f) => f.severity === 'BLOCK' && f.code === 'WASM-1'));
});

test('buildTerminalOplogPackets sorts newest-first, labels transport state, and omits secrets', () => {
  const state = createInitialKoshState();
  state.company.terminalId = 'POS-02';
  state.company.cbmsToken = 'super-secret-cbms-token';

  const localPackets = buildTerminalOplogPackets(state, 'ws-main', false, 5);
  assert.ok(localPackets.length <= 5);
  assert.ok(localPackets.length > 0);
  assert.equal(localPackets[0].terminalId, 'POS-02');
  assert.equal(localPackets[0].workspaceId, 'ws-main');
  assert.equal(localPackets[0].transportState, 'LOCAL_COMMITTED');
  for (let i = 1; i < localPackets.length; i += 1) {
    assert.ok(localPackets[i - 1].seq >= localPackets[i].seq);
  }
  assert.ok(!JSON.stringify(localPackets).includes('super-secret-cbms-token'));

  const remotePackets = buildTerminalOplogPackets(state, 'ws-main', true, 2);
  assert.equal(remotePackets.length, Math.min(2, state.auditLogs.length));
  assert.equal(remotePackets[0].transportState, 'COMPANION_READY');
});

test('buildOpenBankingCsvConnectorSpec builds default and customized bank parser specs', () => {
  const defaultSpec = buildOpenBankingCsvConnectorSpec({
    id: '  NABIL-CSV  ',
    bankName: '  Nabil Open Banking  ',
  });
  assert.equal(defaultSpec.id, 'nabil-csv');
  assert.equal(defaultSpec.name, 'Nabil Open Banking');
  assert.equal(defaultSpec.slot, 'BANK_PARSER');
  assert.deepEqual(defaultSpec.capabilities, ['parse:bank-statement']);
  assert.equal(defaultSpec.delimiter, ',');
  assert.equal(defaultSpec.dateColumn, 'Date');
  assert.equal(defaultSpec.creditColumn, 'Credit');
  assert.equal(defaultSpec.debitColumn, 'Debit');
  assert.equal(defaultSpec.defaultChannel, 'BANK_TRANSFER');

  const customSpec = buildOpenBankingCsvConnectorSpec({
    id: 'global-ime',
    bankName: 'Global IME',
    delimiter: ';',
    dateColumn: 'TxnDate',
    referenceColumn: 'VoucherNo',
    descriptionColumn: 'Narration',
    creditColumn: 'Deposit',
    debitColumn: 'Withdrawal',
  });
  assert.equal(customSpec.delimiter, ';');
  assert.equal(customSpec.dateColumn, 'TxnDate');
  assert.equal(customSpec.referenceColumn, 'VoucherNo');
  assert.equal(customSpec.descriptionColumn, 'Narration');
  assert.equal(customSpec.creditColumn, 'Deposit');
  assert.equal(customSpec.debitColumn, 'Withdrawal');
});

