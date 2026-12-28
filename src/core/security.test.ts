import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessNav,
  canAccessSettingsTab,
  canPerformAction,
  createPinLockConfig,
  decryptBackupPayload,
  encryptBackupPayload,
  getAllowedSettingsTabs,
  IMPORT_LIMITS,
  isEncryptedBackupEnvelope,
  neutralizeFormulaCell,
  normalizeAutoLockMinutes,
  redactSensitiveLedgerFields,
  safeJsonParse,
  validateCbmsEndpointUrl,
  verifyPinAttempt,
} from './security';
import { resolveShortLink } from './navigation';
import { buildExcelWorkbookXml, escapeCsvCell } from './excelExport';
import { parseBankStatementCsv } from './bankCsvImport';
import { parseTallyVouchers } from './tallyImport';
import {
  closeDaybook,
  computeRetentionStatus,
  findClosedDaybookConflict,
  recordDaybookOverrideAudit,
} from './automationEngine';
import { verifyAuditChain } from './irdEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { checkRevisionConflict, withWorkspaceLock } from '../storage/koshStore';

test('neutralizeFormulaCell prefixes formula triggers and preserves plain/Nepali text', () => {
  assert.equal(neutralizeFormulaCell('=CMD|"/c calc"!A0'), `'=CMD|"/c calc"!A0`);
  assert.equal(neutralizeFormulaCell('+1+2'), `'+1+2`);
  assert.equal(neutralizeFormulaCell('-100'), `'-100`);
  assert.equal(neutralizeFormulaCell('@SUM(A1:A5)'), `'@SUM(A1:A5)`);
  assert.equal(neutralizeFormulaCell('\t=1'), `'\t=1`);
  assert.equal(neutralizeFormulaCell('\r=1'), `'\r=1`);
  assert.equal(neutralizeFormulaCell('  =CMD()'), `'  =CMD()`);
  assert.equal(neutralizeFormulaCell('\u00A0+1+1'), `'\u00A0+1+1`);
  assert.equal(neutralizeFormulaCell('Hello, Nepal'), 'Hello, Nepal');
  assert.equal(neutralizeFormulaCell('   Plain text'), '   Plain text');
  assert.equal(neutralizeFormulaCell('सगरमाथा ट्रेडर्स'), 'सगरमाथा ट्रेडर्स');
  assert.equal(neutralizeFormulaCell(''), '');
});

test('escapeCsvCell and buildExcelWorkbookXml neutralize formula strings while preserving numeric cells', () => {
  assert.equal(escapeCsvCell('=1+1'), `'=1+1`);
  assert.equal(escapeCsvCell('Hello, "Nepal"'), `"Hello, ""Nepal"""`);

  const xml = buildExcelWorkbookXml([
    {
      name: 'Sheet1',
      headers: ['Party', 'Amount'],
      rows: [
        ['=HYPERLINK("https://evil.example","Click")', 1250.5],
        ['Bad\u0000Ctrl\u0007Char\u001FName', 100],
      ],
    },
  ]);
  assert.match(xml, /ss:Type="String">&apos;=HYPERLINK\(&quot;https:\/\/evil\.example&quot;,&quot;Click&quot;\)</);
  assert.match(xml, /ss:Type="String">BadCtrlCharName</);
  assert.match(xml, /ss:Type="Number">1250\.5</);
});

test('safeJsonParse strips prototype pollution keys and enforces byte cap', () => {
  const malicious = '{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"x":1},"ok":42}';
  const parsed = safeJsonParse<Record<string, unknown>>(malicious);
  assert.equal(parsed.ok, 42);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'prototype'), false);

  const oversized = JSON.stringify({ data: 'a'.repeat(1024) });
  assert.throws(() => safeJsonParse(oversized, 100), /too large/i);
});

test('validateCbmsEndpointUrl permits HTTPS and localhost loopback while blocking insecure or private addresses', () => {
  assert.equal(validateCbmsEndpointUrl('https://cbms.ird.gov.np/api/bill').ok, true);
  assert.equal(validateCbmsEndpointUrl('http://127.0.0.1:8080/cbms').ok, true);
  assert.equal(validateCbmsEndpointUrl('http://localhost:3000/mock').ok, true);

  assert.equal(validateCbmsEndpointUrl('http://cbms.ird.gov.np/api/bill').ok, false);
  assert.equal(validateCbmsEndpointUrl('javascript:alert(1)').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://user:pass@cbms.ird.gov.np/api').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://10.0.0.5/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://192.168.1.10/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://172.16.0.9/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://0.0.0.0/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://[::]/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://[fe80::1]/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://[fc00::1]/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://[fd12::1]/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://[::ffff:169.254.169.254]/latest').ok, false);
  assert.equal(validateCbmsEndpointUrl('https://[::ffff:127.0.0.1]/cbms').ok, false);
  assert.equal(validateCbmsEndpointUrl('http://[::1]:8080/cbms').ok, true);
  assert.equal(validateCbmsEndpointUrl('   ').ok, false);
});

test('redactSensitiveLedgerFields removes cbmsToken without mutating original state', () => {
  const base = createInitialKoshState();
  base.company.cbmsToken = 'secret-bearer-token-xyz';
  const redacted = redactSensitiveLedgerFields(base);
  assert.equal(redacted.company.cbmsToken, undefined);
  assert.equal('cbmsToken' in redacted.company, false);
  assert.equal(base.company.cbmsToken, 'secret-bearer-token-xyz');
});

test('encryptBackupPayload and decryptBackupPayload round-trip with AES-256-GCM and reject wrong passphrase or tampering', async () => {
  const state = createInitialKoshState();
  state.company.cbmsToken = 'keep-inside-encrypted-file';

  const envelope = await encryptBackupPayload(state, 'StrongPass#2083', { iterations: 100_000 });
  const serialized = JSON.stringify(envelope);
  assert.equal(isEncryptedBackupEnvelope(serialized), true);
  assert.equal(serialized.includes('keep-inside-encrypted-file'), false);

  const decryptedJson = await decryptBackupPayload(envelope, 'StrongPass#2083');
  const restored = safeJsonParse<typeof state>(decryptedJson);
  assert.equal(restored.company.panVatNo, state.company.panVatNo);
  assert.equal(restored.company.cbmsToken, 'keep-inside-encrypted-file');

  await assert.rejects(() => decryptBackupPayload(envelope, 'WrongPass#2083'), /Incorrect passphrase/i);

  const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -2) + (envelope.ciphertext.endsWith('AA') ? 'BB' : 'AA') };
  await assert.rejects(() => decryptBackupPayload(tampered, 'StrongPass#2083'), /Incorrect passphrase|modified/i);
});

test('PIN lock verifies matching PIN, enforces cooldown after 5 failures, and resets on success', async () => {
  const cfg = await createPinLockConfig('2083', 15);
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.autoLockMinutes, 15);
  assert.equal(cfg.hash.includes('2083'), false);

  const baseNow = 1_700_000_000_000;
  let current = cfg;
  for (let i = 0; i < 4; i += 1) {
    const fail = await verifyPinAttempt(current, '9999', baseNow + i * 1000);
    assert.equal(fail.ok, false);
    assert.equal(fail.cooldownRemainingSec, 0);
    current = fail.updated;
  }
  const fifth = await verifyPinAttempt(current, '9999', baseNow + 5000);
  assert.equal(fifth.ok, false);
  assert.equal(fifth.cooldownRemainingSec, 30);

  // During cooldown, even correct PIN waits
  const blocked = await verifyPinAttempt(fifth.updated, '2083', baseNow + 10_000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.cooldownRemainingSec > 0);

  // After cooldown expires, correct PIN unlocks and resets attempts
  const unlocked = await verifyPinAttempt(fifth.updated, '2083', baseNow + 40_000);
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.updated.failedAttempts, 0);
  assert.equal(unlocked.updated.lockedUntilMs, 0);
});

test('checkRevisionConflict and withWorkspaceLock prevent lost updates', async () => {
  assert.equal(checkRevisionConflict(undefined, 5), false);
  assert.equal(checkRevisionConflict(3, 3), false);
  assert.equal(checkRevisionConflict(3, 4), true);

  const order: string[] = [];
  await Promise.all([
    withWorkspaceLock('ws-test', async () => {
      order.push('a-start');
      await new Promise((r) => setTimeout(r, 20));
      order.push('a-end');
    }),
    withWorkspaceLock('ws-test', async () => {
      order.push('b-start');
      order.push('b-end');
    }),
  ]);
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'b-end']);
});

test('closed daybook soft-lock detects backdated posts, audits override in SHA-256 chain, and tracks retention', () => {
  const state = createInitialKoshState();
  const closed = closeDaybook(state, {
    dateAd: '2026-12-17',
    countedDrawerCash: 25000,
    depositToBankAmount: 0,
    note: 'End of day count',
  });

  assert.equal(findClosedDaybookConflict(closed.state, '2026-12-18'), null);
  const conflict = findClosedDaybookConflict(closed.state, '2026-12-17');
  assert.ok(conflict);
  assert.equal(conflict.dateAd, '2026-12-17');

  assert.throws(
    () =>
      recordDaybookOverrideAudit(closed.state, {
        targetDateAd: '2026-12-17',
        closedDateAd: conflict.dateAd,
        closedDateBs: conflict.dateBs,
        actionLabel: 'Issue Tax Invoice',
        reason: 'no',
      }),
    /at least 4 characters/i
  );

  const overridden = recordDaybookOverrideAudit(closed.state, {
    targetDateAd: '2026-12-17',
    closedDateAd: conflict.dateAd,
    closedDateBs: conflict.dateBs,
    actionLabel: 'Issue Tax Invoice',
    reason: 'Late counter credit invoice authorized by owner',
  });
  const lastLog = overridden.auditLogs[overridden.auditLogs.length - 1];
  assert.equal(lastLog.action, 'DAYBOOK_OVERRIDE');
  assert.equal(verifyAuditChain(overridden.auditLogs).valid, true);

  const retention = computeRetentionStatus(overridden, '2028-12-17T00:00:00.000Z');
  assert.equal(retention.targetYears, 6);
  assert.ok(retention.oldestDateAd);
  assert.ok(retention.spanYears > 1);
});

test('bank CSV and Tally XML parsers reject oversized payloads', () => {
  const hugeCsv = 'Date,Reference,Gross\n' + '2026-12-17,REF,100\n'.repeat(IMPORT_LIMITS.MAX_CSV_ROWS + 50);
  const csvResult = parseBankStatementCsv(hugeCsv, 'GENERIC_BANK', '2026-12-17');
  assert.ok(csvResult.error);

  const hugeXml = `<ENVELOPE>${'x'.repeat(IMPORT_LIMITS.MAX_XML_BYTES + 10)}</ENVELOPE>`;
  assert.throws(() => parseTallyVouchers(hugeXml), /exceeds|too large|limit/i);
});

test('normalizeAutoLockMinutes clamps bounds and createPinLockConfig persists lockOnHide', async () => {
  assert.equal(normalizeAutoLockMinutes(-5), 1);
  assert.equal(normalizeAutoLockMinutes(0), 1);
  assert.equal(normalizeAutoLockMinutes(Number.NaN), 10);
  assert.equal(normalizeAutoLockMinutes(Infinity), 10);
  assert.equal(normalizeAutoLockMinutes(15.9), 15);
  assert.equal(normalizeAutoLockMinutes(500), 120);

  const cfgDefault = await createPinLockConfig('4321', 500, 'Owner');
  assert.equal(cfgDefault.autoLockMinutes, 120);
  assert.equal(cfgDefault.lockOnHide, false);

  const cfgStrict = await createPinLockConfig('4321', 5, 'Owner', true);
  assert.equal(cfgStrict.autoLockMinutes, 5);
  assert.equal(cfgStrict.lockOnHide, true);
});

test('settings navigation and tab RBAC matrix match all four roles', () => {
  for (const role of ['OWNER', 'ACCOUNTANT', 'CASHIER', 'AUDITOR'] as const) {
    assert.equal(canAccessNav(role, 'settings'), true);
  }

  assert.deepEqual(getAllowedSettingsTabs('OWNER'), [
    'profile',
    'business',
    'print',
    'security',
    'sync',
    'system',
  ]);
  assert.deepEqual(getAllowedSettingsTabs('ACCOUNTANT'), [
    'profile',
    'business',
    'print',
    'sync',
  ]);
  assert.deepEqual(getAllowedSettingsTabs('CASHIER'), ['profile']);
  assert.deepEqual(getAllowedSettingsTabs('AUDITOR'), ['profile', 'sync']);

  assert.equal(canAccessSettingsTab('CASHIER', 'security'), false);
  assert.equal(canAccessSettingsTab('CASHIER', 'sync'), false);
  assert.equal(canAccessSettingsTab('ACCOUNTANT', 'security'), false);
  assert.equal(canAccessSettingsTab('AUDITOR', 'business'), false);
  assert.equal(canAccessSettingsTab('AUDITOR', 'sync'), true);
  assert.equal(canAccessSettingsTab('OWNER', 'system'), true);
  assert.equal(canAccessSettingsTab(null, 'security'), true);
});

test('negative RBAC checks block CASHIER and ACCOUNTANT from restricted ledger mutations', () => {
  const deniedForCashier = [
    'MANAGE_USERS',
    'MANAGE_SECURITY',
    'START_FRESH',
    'EDIT_COMPANY',
    'RESTORE_BACKUP',
    'CLOSE_DAYBOOK',
    'DAYBOOK_OVERRIDE',
    'IMPORT_TALLY',
    'BANK_RECON',
    'REPORTS_VIEW',
    'PURCHASES_TDS',
  ] as const;
  for (const action of deniedForCashier) {
    assert.equal(canPerformAction('CASHIER', action), false, `CASHIER must not perform ${action}`);
  }
  assert.equal(canPerformAction('CASHIER', 'POS_BILLING'), true);

  const deniedForAccountant = [
    'MANAGE_USERS',
    'MANAGE_SECURITY',
    'START_FRESH',
    'RESTORE_BACKUP',
    'DAYBOOK_OVERRIDE',
  ] as const;
  for (const action of deniedForAccountant) {
    assert.equal(canPerformAction('ACCOUNTANT', action), false, `ACCOUNTANT must not perform ${action}`);
  }
  assert.equal(canPerformAction('ACCOUNTANT', 'PURCHASES_TDS'), true);
  assert.equal(canPerformAction('ACCOUNTANT', 'BANK_RECON'), true);
  assert.equal(canPerformAction('ACCOUNTANT', 'CLOSE_DAYBOOK'), true);
});

test('resolveShortLink routes Account & Settings deep links cleanly', () => {
  const company = resolveShortLink('setup-company');
  assert.equal(company.section, 'settings');
  assert.equal(company.subTab, 'business');

  const backup = resolveShortLink('backup-restore');
  assert.equal(backup.section, 'settings');
  assert.equal(backup.subTab, 'sync');

  const profile = resolveShortLink('profile');
  assert.equal(profile.section, 'settings');
  assert.equal(profile.subTab, 'profile');

  const print = resolveShortLink('print-settings');
  assert.equal(print.section, 'settings');
  assert.equal(print.subTab, 'print');

  const security = resolveShortLink('security-pin');
  assert.equal(security.section, 'settings');
  assert.equal(security.subTab, 'security');
});

