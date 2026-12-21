import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyAuditChain } from '../irdEngine';
import { createInitialKoshState } from '../seedData';
import {
  buildPluginReadSnapshot,
  executeEnabledAuditPlugs,
  executeEnabledBankParserPlug,
  getEnabledPrintFooterLines,
  runPluginConformanceSuite,
  togglePluginInLedger,
} from './harness';
import type { KoshPluginDefinition } from './types';
import { runSandboxedBankParserSpec, validateCustomBankParserSpec } from './workerSandbox';

test('Sealed Core snapshot hides cbmsToken and freezes read-only properties', () => {
  const seed = createInitialKoshState();
  seed.company.cbmsToken = 'SECRET-CBMS-999';
  const snapshot = buildPluginReadSnapshot(seed);
  assert.equal('cbmsToken' in snapshot, false);
  assert.equal(Object.isFrozen(snapshot), true);
});

test('Plugin toggles record SHA-256 audit entry and drive footer & audit slots', () => {
  let state = createInitialKoshState();
  state = togglePluginInLedger(state, 'plug-customs-export-footer', true);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);

  const footer = getEnabledPrintFooterLines(state);
  assert.equal(footer.length, 2);
  assert.match(footer[0], /Zero-Rated Export/);

  const findings = executeEnabledAuditPlugs(state);
  assert.ok(findings.some((f) => f.code === 'GD-QTY-OK' && f.severity === 'PASS'));
  assert.ok(findings.some((f) => f.code === 'RULE-FY-OK' && f.severity === 'PASS'));
});

test('Bank parser plug extracts Nepal QR & Wallet settlement rows cleanly', () => {
  const state = createInitialKoshState();
  const csv = [
    'Txn Date,PRN,Wallet,Amount',
    '2026-12-17,FP-88120,Fonepay QR,12500.50',
    '2026-12-17,ES-44901,eSewa,4200',
  ].join('\n');
  const parsed = executeEnabledBankParserPlug(state, 'plug-nepal-qr-settlements', csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].channelHint, 'FONEPAY_QR');
  assert.equal(parsed[0].creditAmount, 12500.5);
  assert.equal(parsed[1].channelHint, 'ESEWA');
});

test('Faulty plugin is isolated cleanly without crashing core or corrupting Trial Balance', () => {
  const state = createInitialKoshState();
  state.company.enabledPluginIds = ['plug-wholesale-godown-audit', 'faulty-test-plug'];
  const faulty: KoshPluginDefinition = {
    manifest: {
      id: 'faulty-test-plug',
      name: 'Faulty Test Plug',
      nameNe: 'त्रुटि प्लग',
      version: '0.1.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['verify:audit'],
      description: 'Throws intentionally to test isolation',
      descriptionNe: 'परीक्षण प्लग',
      sandboxed: true,
    },
    runAuditCheck: () => {
      throw new Error('Boom inside plugin');
    },
  };

  const findings = executeEnabledAuditPlugs(state, [faulty]);
  assert.ok(findings.some((f) => f.pluginId === 'faulty-test-plug' && f.severity === 'WARN'));
  assert.ok(findings.some((f) => f.pluginId === 'plug-wholesale-godown-audit'));
});

test('Custom BANK_PARSER JSON manifest validates safely and executes in declarative sandbox', async () => {
  const validSpecJson = JSON.stringify({
    id: 'nabil-csv-adapter',
    name: 'Nabil Bank Statement CSV',
    version: '1.0.0',
    slot: 'BANK_PARSER',
    capabilities: ['parse:bank-statement'],
    dateColumn: 'Value Date',
    referenceColumn: 'Tran ID',
    descriptionColumn: 'Particulars',
    creditColumn: 'Credit',
    debitColumn: 'Debit',
    defaultChannel: 'BANK_TRANSFER',
  });
  const check = validateCustomBankParserSpec(validSpecJson);
  assert.equal(check.valid, true);
  assert.ok(check.spec);

  const res = await runSandboxedBankParserSpec(
    check.spec,
    'Value Date,Tran ID,Particulars,Credit,Debit\n2026-12-17,TXN-77,QR Clearing,35000,0'
  );
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].creditAmount, 35000);
  assert.equal(res.rows[0].channelHint, 'BANK_TRANSFER');

  const badSpec = validateCustomBankParserSpec(
    JSON.stringify({ id: 'bad', name: 'X', slot: 'BANK_PARSER', capabilities: ['write:raw-db'] })
  );
  assert.equal(badSpec.valid, false);
});

test('Built-in plugin conformance suite passes with sealed core verified', () => {
  const seed = createInitialKoshState();
  const res = runPluginConformanceSuite(seed);
  assert.equal(res.sealedCoreVerified, true);
  assert.equal(res.checkedPlugins, 5);
  assert.ok(res.findings.length >= 3);
});
