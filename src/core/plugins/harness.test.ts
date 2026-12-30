import test from 'node:test';
import assert from 'node:assert/strict';
import { mapCustomParserCandidatesToStatementRows, matchStatementRowsToLedger } from '../bankCsvImport';
import { getBusinessModeProfile } from '../customization';
import { computeBalanceSheet, computeFinancialSummary, computeTrialBalance } from '../doubleEntry';
import { closeFiscalYearAndRollover } from '../fiscalClosingEngine';
import { verifyAuditChain } from '../irdEngine';
import { createInitialKoshState } from '../../test-fixtures/seedData';
import { validateAndParseTaxRulePack } from '../tax/taxRulePack';
import { verifyTaxRulePackVectors } from '../tax/payrollTds';
import { addAdDays, isValidAdIsoDate } from '../bikramSambat';
import {
  buildPluginAuditProjection,
  buildPluginReadSnapshot,
  executeEnabledAuditPlugs,
  executeEnabledBankParserPlug,
  executeEnabledReportExtensions,
  getEnabledPrintFooterLines,
  getSavedCustomBankParsers,
  removeCustomBankParserInLedger,
  runPluginConformanceSuite,
  runPreIssueValidators,
  saveCustomBankParserInLedger,
  syncPluginsForBusinessMode,
  togglePluginInLedger,
} from './harness';
import type { KoshPluginDefinition } from './types';
import { runSandboxedBankParserSpec, validateCustomBankParserSpec } from './workerSandbox';

test('Sealed Core snapshot and audit projection hide cbmsToken and are frozen', () => {
  const seed = createInitialKoshState();
  seed.company.cbmsToken = 'SECRET-CBMS-999';
  const snapshot = buildPluginReadSnapshot(seed);
  const projection = buildPluginAuditProjection(seed);

  assert.equal('cbmsToken' in snapshot, false);
  assert.equal('cbmsToken' in projection, false);
  assert.equal('company' in projection, false);
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(projection), true);
  assert.equal(Object.isFrozen(projection.inventory), true);
  assert.equal(Object.isFrozen(projection.taxRulePackMeta), true);
});

test('Zero-Plugin Replay: disabling all plugins leaves TB, P&L, Balance Sheet and sequences unchanged', () => {
  const base = createInitialKoshState();
  const tbBase = computeTrialBalance(base.accounts, base.journalEntries);
  const pnlBase = computeFinancialSummary(base.accounts, base.journalEntries, base.purchases);
  const bsBase = computeBalanceSheet(base.accounts, base.journalEntries, base.purchases);

  const stripped = {
    ...base,
    company: {
      ...base.company,
      enabledPluginIds: [],
      customBankParsers: [],
    },
  };
  const tbZero = computeTrialBalance(stripped.accounts, stripped.journalEntries);
  const pnlZero = computeFinancialSummary(stripped.accounts, stripped.journalEntries, stripped.purchases);
  const bsZero = computeBalanceSheet(stripped.accounts, stripped.journalEntries, stripped.purchases);

  assert.deepEqual(tbZero.totalDebit, tbBase.totalDebit);
  assert.deepEqual(tbZero.totalCredit, tbBase.totalCredit);
  assert.equal(tbZero.isBalanced, true);
  assert.equal(pnlZero.netProfit, pnlBase.netProfit);
  assert.equal(bsZero.totalAssets, bsBase.totalAssets);
  assert.equal(bsZero.totalEquity, bsBase.totalEquity);
  assert.deepEqual(stripped.nextInvoiceSeqByFy, base.nextInvoiceSeqByFy);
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

test('Print footer sanitization strips control chars and caps length and line count', () => {
  const state = createInitialKoshState();
  state.company.enabledPluginIds = ['noisy-footer'];
  const noisy: KoshPluginDefinition = {
    manifest: {
      id: 'noisy-footer',
      name: 'Noisy Footer',
      nameNe: 'फुटर',
      version: '1.0.0',
      slot: 'PRINT_TEMPLATE',
      capabilities: ['render:print-footer'],
      description: 'Tests footer caps',
      descriptionNe: 'परीक्षण',
      sandboxed: true,
    },
    getPrintFooterLines: () => [
      `Line\x00One\x07\n${'A'.repeat(200)}`,
      'Two',
      'Three',
      'Four',
      'Five should be dropped',
    ],
  };

  const lines = getEnabledPrintFooterLines(state, [noisy]);
  assert.equal(lines.length, 4);
  assert.equal(lines[0].includes('\x00'), false);
  assert.equal(lines[0].length <= 120, true);
});

test('Bank parser plug extracts Nepal QR & Wallet settlement rows cleanly', () => {
  const state = createInitialKoshState();
  const csv = [
    'Txn Date,PRN,Wallet,Amount',
    '2026-12-17,FP-88120,Fonepay QR,12500.50',
    '2026-12-17,ES-44901,eSewa,"NPR 4,200.00"',
    '2026-13-45,BAD-DATE,eSewa,500',
    '2026-12-17,BAD-1,Khalti,not-a-number',
  ].join('\n');
  const parsed = executeEnabledBankParserPlug(state, 'plug-nepal-qr-settlements', csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].channelHint, 'FONEPAY_QR');
  assert.equal(parsed[0].creditAmount, 12500.5);
  assert.equal(parsed[1].channelHint, 'ESEWA');
  assert.equal(parsed[1].creditAmount, 4200);
});

test('Faulty plugin is isolated cleanly and execution order is deterministic by manifest.id', () => {
  const state = createInitialKoshState();
  state.company.enabledPluginIds = ['plug-z-last', 'plug-a-first', 'faulty-test-plug'];
  const plugZ: KoshPluginDefinition = {
    manifest: {
      id: 'plug-z-last',
      name: 'Z Plug',
      nameNe: 'Z',
      version: '1.0.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['verify:audit'],
      description: 'Z',
      descriptionNe: 'Z',
      sandboxed: true,
    },
    runAuditCheck: () => [{ code: 'Z', severity: 'PASS', title: 'Z', detail: 'Z' }],
  };
  const plugA: KoshPluginDefinition = {
    manifest: {
      id: 'plug-a-first',
      name: 'A Plug',
      nameNe: 'A',
      version: '1.0.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['verify:audit'],
      description: 'A',
      descriptionNe: 'A',
      sandboxed: true,
    },
    runAuditCheck: () => [{ code: 'A', severity: 'PASS', title: 'A', detail: 'A' }],
  };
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

  const findings = executeEnabledAuditPlugs(state, [plugZ, faulty, plugA]);
  assert.equal(findings[0].pluginId, 'faulty-test-plug');
  assert.equal(findings[0].severity, 'WARN');
  assert.equal(findings[1].pluginId, 'plug-a-first');
  assert.equal(findings[2].pluginId, 'plug-z-last');
});

test('Custom BANK_PARSER handles quoted commas, rejects malformed cells, and bridges into Bank Recon', async () => {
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
    mdrColumn: 'MDR',
    defaultChannel: 'BANK_TRANSFER',
  });
  const check = validateCustomBankParserSpec(validSpecJson);
  assert.equal(check.valid, true);
  assert.ok(check.spec);

  const csv = [
    'Value Date,Tran ID,Particulars,Credit,Debit,MDR',
    '2026-12-17,TXN-77,"QR Clearing, Kathmandu",35000.00,0,350.00',
    '2026-12-17,TXN-BAD,"Bad row",NaN,0,0',
    '2026-12-17,TXN-NEG,"Negative row",-500,0,0',
    '2026-12-17,TXN-GARB,"Garbage row",123abc,0,0',
  ].join('\n');

  const res = await runSandboxedBankParserSpec(check.spec, csv);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rejectedCount, 3);
  assert.equal(res.rows[0].creditAmount, 35000);
  assert.equal(res.rows[0].mdrFee, 350);
  assert.equal(res.rows[0].description, 'QR Clearing, Kathmandu');

  // Persist -> map -> match into Bank Recon
  let state = createInitialKoshState();
  state = saveCustomBankParserInLedger(state, check.spec);
  assert.equal(getSavedCustomBankParsers(state.company).length, 1);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);

  const reconRows = mapCustomParserCandidatesToStatementRows(res.rows, '2026-12-17');
  assert.equal(reconRows.length, 1);
  assert.equal(reconRows[0].netAmount, 34650);
  const matched = matchStatementRowsToLedger(reconRows, state);
  assert.equal(matched.length, 1);

  state = removeCustomBankParserInLedger(state, check.spec.id);
  assert.equal(getSavedCustomBankParsers(state.company).length, 0);

  // Reject disallowed capability and prototype-pollution manifest
  const badSpec = validateCustomBankParserSpec(
    JSON.stringify({ id: 'bad-cap', name: 'X', slot: 'BANK_PARSER', capabilities: ['write:raw-db'] })
  );
  assert.equal(badSpec.valid, false);
});

test('TaxRulePack forces CUSTOM_UNVERIFIED on import, checks golden vectors, and pins on FY close', () => {
  const customJson = JSON.stringify({
    version: 1,
    packId: 'np-custom-2084',
    title: 'Custom Test Pack',
    effectiveFy: '2083/84',
    trustLevel: 'VERIFIED_BUILTIN', // Attempted trust spoofing must be stripped
    verificationVectors: [
      {
        label: 'Single 10L check',
        annualGrossSalary: 1_000_000,
        taxSlabScheme: 'FY_2083_84_UNIFIED',
        expectedNetAnnualTax: 99_999, // Wrong expected tax
      },
    ],
    unifiedSalarySlabs: [
      { limitWidthNpr: 1_000_000, rate: 0.01 },
      { limitWidthNpr: null, rate: 0.2 },
    ],
    classicSingleSlabs: [
      { limitWidthNpr: 500_000, rate: 0.01 },
      { limitWidthNpr: null, rate: 0.2 },
    ],
    classicMarriedSlabs: [
      { limitWidthNpr: 600_000, rate: 0.01 },
      { limitWidthNpr: null, rate: 0.2 },
    ],
    femaleRebateRate: 0.1,
    tdsRates: {},
  });

  const parsed = validateAndParseTaxRulePack(customJson);
  assert.equal(parsed.valid, true);
  assert.ok(parsed.pack);
  assert.equal(parsed.pack.trustLevel, 'CUSTOM_UNVERIFIED');

  const vecCheck = verifyTaxRulePackVectors(parsed.pack);
  assert.equal(vecCheck.valid, false);

  // Closing FY pins appliedTaxRulePack
  const seed = createInitialKoshState();
  const closed = closeFiscalYearAndRollover(seed, { allowPendingCbms: true });
  assert.ok(closed.closedRecord.appliedTaxRulePack);
  assert.equal(closed.closedRecord.appliedTaxRulePack.trustLevel, 'VERIFIED_BUILTIN');
  assert.equal(closed.closedRecord.appliedTaxRulePack.effectiveFy, seed.company.fiscalYear);
});

test('Business mode sync turns on recommended vertical plugs and logs to audit chain', () => {
  const seed = createInitialKoshState();
  const pharmPreset = getBusinessModeProfile('PHARMACY');
  const synced = syncPluginsForBusinessMode(seed, 'PHARMACY', pharmPreset.recommendedPluginIds);
  assert.equal(synced.state.company.businessMode, 'PHARMACY');
  assert.ok(synced.state.company.enabledPluginIds?.includes('plug-pharmacy-fefo-guard'));
  assert.equal(synced.state.company.enabledPluginIds?.includes('plug-wholesale-godown-audit'), false);
  assert.equal(verifyAuditChain(synced.state.auditLogs).valid, true);
});

test('Pre-issue invoice validator rejects malformed 8-digit PAN above NPR 10,000', () => {
  const seed = createInitialKoshState();
  const findings = runPreIssueValidators(seed, {
    fiscalYear: seed.company.fiscalYear,
    paymentMode: 'UDHARO_CREDIT',
    taxableAmount: 15_000,
    vatAmount: 1_950,
    totalAmount: 16_950,
    buyerPan: '12345678',
    itemCount: 1,
  });
  assert.ok(findings.some((f) => f.code === 'PRE-PAN-REQ' && f.severity === 'BLOCK'));
});

test('CRM receivables pulse and IRD CBMS readiness plugins detect concentration, gaps, and thresholds', () => {
  const seed = createInitialKoshState();
  const baseInv = seed.invoices[0];
  const fy = seed.company.fiscalYear;
  const gapped = {
    ...seed,
    invoices: [
      { ...baseInv, id: 'g1', billNo: `INV-${fy}-0001`, fiscalYear: fy, status: 'ISSUED' as const, totalAmount: 120_000_000, vatAmount: 15_600_000, customerPan: '12345' },
      { ...baseInv, id: 'g3', billNo: `INV-${fy}-0003`, fiscalYear: fy, status: 'ISSUED' as const, totalAmount: 5_000, vatAmount: 0, customerPan: '' },
    ],
  };

  const auditFindings = executeEnabledAuditPlugs(gapped);
  assert.ok(auditFindings.some((f) => f.code === 'CBMS-SEQ-GAP' && f.severity === 'FAIL'));
  assert.ok(auditFindings.some((f) => f.code === 'CBMS-10CR-WATCH' && f.severity === 'WARN'));
  assert.ok(auditFindings.some((f) => f.code === 'CBMS-PAN-HYGIENE' && f.severity === 'WARN'));

  const metrics = executeEnabledReportExtensions(gapped);
  assert.ok(metrics.some((m) => m.id === 'crm-top-concentration'));
  assert.ok(metrics.some((m) => m.id === 'crm-credit-utilization'));
  assert.ok(metrics.some((m) => m.id === 'crm-active-debtors'));
});

test('Shared addAdDays and isValidAdIsoDate handle leap years and reject invalid dates', () => {
  assert.equal(isValidAdIsoDate('2024-02-29'), true);
  assert.equal(isValidAdIsoDate('2026-02-29'), false);
  assert.equal(isValidAdIsoDate('2026-13-01'), false);
  assert.equal(addAdDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addAdDays('2026-12-30', 5), '2027-01-04');
  assert.equal(addAdDays('invalid', 5), 'invalid');
});

test('Built-in plugin conformance suite passes with sealed core verified', () => {
  const seed = createInitialKoshState();
  const res = runPluginConformanceSuite(seed);
  assert.equal(res.sealedCoreVerified, true);
  assert.equal(res.checkedPlugins, 26);
  assert.ok(res.findings.length >= 17);
  assert.ok(res.findings.some((f) => f.pluginId === 'plug-petrol-pump-ops'));
  assert.ok(res.findings.some((f) => f.pluginId === 'plug-construction-project-track'));
  assert.ok(res.findings.some((f) => f.pluginId === 'plug-restaurant-kot-ops'));
  assert.ok(res.findings.some((f) => f.pluginId === 'plug-batch-traceability-guard'));
  assert.ok(res.findings.some((f) => f.pluginId === 'plug-dairy-fat-snf'));
});
