import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFiscalYearArchivePayload,
  encryptFiscalYearArchive,
  formatFyArchiveFilename,
  listAvailableFiscalYears,
  verifyAndDecryptFiscalYearArchive,
} from '../fyArchive';
import { createInitialKoshState } from '../../test-fixtures/seedData';
import {
  buildPluginAuditProjection,
  executeEnabledAuditPlugs,
  executeEnabledReportExtensions,
  getRegisteredPlugins,
  installSignedPackInLedger,
  pinPublisherKeyInLedger,
  removeSignedPackInLedger,
  revokePublisherKeyInLedger,
  runPluginConformanceSuite,
  runPreIssueValidators,
  togglePluginInLedger,
} from './harness';
import { evaluateDeclarativeRulesCore, runSandboxedRuleValidator } from './ruleSandbox';
import {
  canonicalJsonStringify,
  generatePublisherKeyPair,
  MAX_SIGNED_PACK_BYTES,
  signPluginPack,
  verifyPluginPack,
  type DeclarativePluginPackManifest,
} from './signedPacks';
import type { DeclarativeValidatorRule, KoshPluginDefinition, PreIssueDraft } from './types';

test('Ed25519 signed pack round-trip classifies trusted vs unknown publisher correctly', async () => {
  const keys = await generatePublisherKeyPair();
  const manifest: DeclarativePluginPackManifest = {
    id: 'nepal-ird-cash-guard',
    name: 'Nepal IRD Cash Guard',
    nameNe: 'नगद सीमा जाँच प्याक',
    version: '1.0.0',
    slot: 'INVOICE_VALIDATOR',
    capabilities: ['verify:pre-issue'],
    rules: [
      {
        kind: 'REQUIRE_BUYER_PAN',
        code: 'PAN-10K',
        thresholdNpr: 10_000,
        requireVat: true,
        severity: 'BLOCK',
        title: 'Buyer PAN required above NPR 10,000',
      },
      {
        kind: 'CASH_LIMIT',
        code: 'CASH-100K',
        thresholdNpr: 100_000,
        severity: 'WARN',
        title: 'High cash bill warning',
      },
    ],
  };

  const envelope = await signPluginPack(
    manifest,
    keys.privateKey,
    keys.publicKeySpkiBase64,
    'kosh-community-ca'
  );

  // Unknown publisher key -> cryptographically valid, trust remains CUSTOM_UNVERIFIED
  const unpinned = await verifyPluginPack(JSON.stringify(envelope));
  assert.equal(unpinned.valid, true);
  assert.equal(unpinned.signatureVerified, true);
  assert.equal(unpinned.signatureStatus, 'VERIFIED');
  assert.equal(unpinned.trustTier, 'CUSTOM_UNVERIFIED');

  // Explicitly pinned key -> SIGNED_COMMUNITY
  const pinned = await verifyPluginPack(envelope, [
    {
      keyId: 'kosh-community-ca',
      label: 'Trusted CA Key',
      publicKeySpkiBase64: keys.publicKeySpkiBase64,
    },
  ]);
  assert.equal(pinned.valid, true);
  assert.equal(pinned.signatureVerified, true);
  assert.equal(pinned.trustTier, 'SIGNED_COMMUNITY');
});

test('Negative security checks reject tampered manifest, forged signature, oversized payload, and disallowed capabilities', async () => {
  const keys = await generatePublisherKeyPair();
  const manifest: DeclarativePluginPackManifest = {
    id: 'tamper-test-pack',
    name: 'Tamper Test Pack',
    nameNe: 'परीक्षण प्याक',
    version: '1.0.0',
    slot: 'INVOICE_VALIDATOR',
    capabilities: ['verify:pre-issue'],
    rules: [
      {
        kind: 'CASH_LIMIT',
        code: 'CASH-1',
        thresholdNpr: 50_000,
        severity: 'WARN',
        title: 'Cash check',
      },
    ],
  };
  const envelope = await signPluginPack(manifest, keys.privateKey, keys.publicKeySpkiBase64, 'pub-test-1');

  // Tampered manifest without updating canonicalPayload
  const tamperedManifest = {
    ...envelope,
    manifest: { ...manifest, name: 'EVIL OVERWRITE' },
  };
  const resTamper = await verifyPluginPack(JSON.stringify(tamperedManifest));
  assert.equal(resTamper.valid, false);
  assert.equal(resTamper.signatureStatus, 'PAYLOAD_MISMATCH');

  // Tampered manifest AND recomputed canonicalPayload (breaks signature)
  const evilManifest: DeclarativePluginPackManifest = { ...manifest, name: 'EVIL OVERWRITE' };
  const forgedPayload = {
    ...envelope,
    manifest: evilManifest,
    canonicalPayload: canonicalJsonStringify(evilManifest),
  };
  const resSig = await verifyPluginPack(JSON.stringify(forgedPayload));
  assert.equal(resSig.valid, false);
  assert.equal(resSig.signatureStatus, 'INVALID_SIGNATURE');

  // Oversized JSON payload
  const huge = `{"padding":"${'a'.repeat(MAX_SIGNED_PACK_BYTES + 100)}"}`;
  const resHuge = await verifyPluginPack(huge);
  assert.equal(resHuge.valid, false);

  // Forbidden capability (network/exec/raw-db)
  const badCap = JSON.stringify({
    ...envelope,
    manifest: { ...manifest, capabilities: ['fetch:external'] },
  });
  const resCap = await verifyPluginPack(badCap);
  assert.equal(resCap.valid, false);
  assert.match(resCap.error ?? '', /Forbidden or unknown capability/i);

  // Prototype pollution key ignored by canonicalJsonStringify
  const polluted = JSON.parse('{"b":2,"__proto__":{"polluted":true},"a":1}');
  assert.equal(canonicalJsonStringify(polluted), '{"a":1,"b":2}');
});

test('Pre-issue validator blocks >10k tax invoice missing PAN, warns >=100k cash, and isolates faults', () => {
  const state = createInitialKoshState();
  const riskyDraft: PreIssueDraft = {
    fiscalYear: state.company.fiscalYear,
    paymentMode: 'CASH',
    taxableAmount: 100_000,
    vatAmount: 13_000,
    totalAmount: 113_000,
    buyerPan: '',
    itemCount: 1,
    hasBatchExpiryMissing: true,
  };

  const findings = runPreIssueValidators(state, riskyDraft);
  assert.ok(findings.some((f) => f.code === 'PRE-PAN-REQ' && f.severity === 'BLOCK'));
  assert.ok(findings.some((f) => f.code === 'PRE-CASH-LIM' && f.severity === 'WARN'));
  assert.ok(findings.some((f) => f.code === 'PRE-BATCH-EXP' && f.severity === 'WARN'));

  // Faulty pre-issue validator is isolated cleanly
  state.company.enabledPluginIds = ['plug-ird-forensic-checks', 'faulty-validator'];
  const faulty: KoshPluginDefinition = {
    manifest: {
      id: 'faulty-validator',
      name: 'Faulty Validator',
      nameNe: 'त्रुटि जाँचक',
      version: '0.1.0',
      slot: 'INVOICE_VALIDATOR',
      capabilities: ['verify:pre-issue'],
      description: 'Throws intentionally',
      descriptionNe: 'परीक्षण',
      sandboxed: true,
    },
    validateInvoiceDraft: () => {
      throw new Error('Validator crashed');
    },
  };
  const isolated = runPreIssueValidators(state, riskyDraft, [faulty]);
  assert.ok(isolated.some((f) => f.pluginId === 'faulty-validator' && f.code === 'PRE-ISOLATED-ERR'));
  assert.ok(isolated.some((f) => f.code === 'PRE-PAN-REQ' && f.severity === 'BLOCK'));
});

test('Audit check flags duplicate supplier bills and projection never leaks secrets or addresses', () => {
  const state = createInitialKoshState();
  state.company.cbmsToken = 'SUPER-SECRET-TOKEN';
  if (state.purchases.length >= 1) {
    state.purchases.push({
      ...state.purchases[0],
      id: 'dup-purchase-test',
      billRefNo: 'PB-DUP-999',
    });
  }
  const projection = buildPluginAuditProjection(state);
  assert.equal(Object.isFrozen(projection.invoiceSummaries), true);
  assert.equal(Object.isFrozen(projection.purchaseHeaders), true);
  assert.equal('cbmsToken' in projection, false);
  if (projection.invoiceSummaries.length > 0) {
    assert.equal('customerAddress' in projection.invoiceSummaries[0], false);
    assert.equal('customerPan' in projection.invoiceSummaries[0], false);
    assert.equal(typeof projection.invoiceSummaries[0].hasBuyerPan, 'boolean');
  }

  const findings = executeEnabledAuditPlugs(state);
  if (state.purchases.length >= 2) {
    assert.ok(findings.some((f) => f.code === 'IRD-DUP-BILL' && f.severity === 'FAIL'));
  }

  const metrics = executeEnabledReportExtensions(state);
  assert.equal(metrics.length, 12);
  assert.ok(metrics.some((m) => m.id === 'effective-vat-ratio'));
  assert.ok(metrics.some((m) => m.id === 'cash-invoice-share'));
  assert.ok(metrics.some((m) => m.id === 'avg-bill-value'));
  assert.ok(metrics.some((m) => m.id === 'crm-top-concentration'));
  assert.ok(metrics.some((m) => m.id === 'crm-credit-utilization'));
  assert.ok(metrics.some((m) => m.id === 'crm-active-debtors'));
  assert.ok(metrics.some((m) => m.id === 'fuel-total-liters'));
  assert.ok(metrics.some((m) => m.id === 'fuel-gross-sales'));
  assert.ok(metrics.some((m) => m.id === 'fleet-total-liters'));
  assert.ok(metrics.some((m) => m.id === 'prj-total-spent'));
  assert.ok(metrics.some((m) => m.id === 'rest-billed-rev'));
  assert.ok(metrics.some((m) => m.id === 'batch-lots-tracked'));
});

test('Declarative rule sandbox evaluates rules deterministically and rejects malformed rules safely', async () => {
  const rules = [
    {
      kind: 'MIN_ITEM_COUNT',
      code: 'MIN-2',
      minCount: 2,
      severity: 'BLOCK',
      title: 'Need at least two lines',
    },
    {
      kind: 'CASH_LIMIT',
      code: 'BAD-LIMIT',
      thresholdNpr: -50,
      severity: 'WARN',
      title: 'Invalid negative threshold',
    },
    {
      kind: 'UNKNOWN_RULE',
      code: 'NOOP',
      severity: 'WARN',
      title: 'Ignored',
    },
  ] as unknown as DeclarativeValidatorRule[];

  const draft: PreIssueDraft = {
    fiscalYear: '2083/84',
    paymentMode: 'CASH',
    taxableAmount: 5000,
    vatAmount: 650,
    totalAmount: 5650,
    buyerPan: '',
    itemCount: 1,
  };

  const syncRes = evaluateDeclarativeRulesCore(rules, draft, 'test-pack');
  assert.equal(syncRes.findings.length, 1);
  assert.equal(syncRes.findings[0].code, 'MIN-2');
  assert.equal(syncRes.rejectedRules, 2);

  const workerRes = await runSandboxedRuleValidator(rules, draft, 'test-pack');
  assert.deepEqual(workerRes.findings, syncRes.findings);
  assert.equal(workerRes.rejectedRules, syncRes.rejectedRules);
});

test('BYOS encrypted FY archive round-trips, redacts secrets, and rejects wrong passphrase or tampering', async () => {
  const state = createInitialKoshState();
  state.company.cbmsToken = 'DO-NOT-EXPORT-CBMS-TOKEN';
  const fy = state.company.fiscalYear;

  const years = listAvailableFiscalYears(state);
  assert.ok(years.includes(fy));

  const payload = buildFiscalYearArchivePayload(state, fy, '2026-12-26T00:00:00.000Z');
  assert.equal(payload.filteredState.company.cbmsToken, undefined);
  assert.equal(payload.summary.fiscalYear, fy);

  const archive = await encryptFiscalYearArchive(state, fy, 'StrongPass!2026', {
    iterations: 100_000,
    exportedAtIso: '2026-12-26T00:00:00.000Z',
  });
  assert.equal(archive.format, 'KOSH_FY_ARCHIVE');
  assert.match(formatFyArchiveFilename(state.company.panVatNo, fy), /\.archive\.enc\.json$/);

  const ok = await verifyAndDecryptFiscalYearArchive(JSON.stringify(archive), 'StrongPass!2026');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.fiscalYear, fy);
    assert.equal(ok.state.company.cbmsToken, undefined);
    assert.equal(ok.state.invoices.length, payload.summary.invoiceCount);
  }

  // Wrong passphrase rejected
  const wrong = await verifyAndDecryptFiscalYearArchive(archive, 'WrongPass!9999');
  assert.equal(wrong.ok, false);

  // Tampered SHA-256 hash rejected even with correct passphrase
  const tampered = {
    ...archive,
    payloadSha256: '0'.repeat(64),
  };
  const badHash = await verifyAndDecryptFiscalYearArchive(tampered, 'StrongPass!2026');
  assert.equal(badHash.ok, false);
  if (!badHash.ok) {
    assert.match(badHash.error, /SHA-256 mismatch/i);
  }
});

test('Installed signed pack runs live in pre-issue validator, supports trust pinning, toggling, shadowing guard, and removal', async () => {
  const keys = await generatePublisherKeyPair();
  const manifest: DeclarativePluginPackManifest = {
    id: 'firm-min-line-guard',
    name: 'Firm Minimum Line Guard',
    nameNe: 'न्यूनतम पङ्क्ति जाँच',
    version: '1.0.0',
    slot: 'INVOICE_VALIDATOR',
    capabilities: ['verify:pre-issue'],
    rules: [
      {
        kind: 'MIN_ITEM_COUNT',
        code: 'FIRM-MIN-2',
        minCount: 2,
        severity: 'BLOCK',
        title: 'Minimum 2 lines required',
      },
    ],
  };

  const envelope = await signPluginPack(manifest, keys.privateKey, keys.publicKeySpkiBase64, 'partner-ca-key');
  const verified = await verifyPluginPack(envelope);
  assert.equal(verified.valid, true);

  let state = createInitialKoshState();
  state = installSignedPackInLedger(state, verified, 'Owner');

  // Auto-enabled & classified CUSTOM_UNVERIFIED until pinned
  assert.ok(state.company.enabledPluginIds?.includes('firm-min-line-guard'));
  const installedDef = getRegisteredPlugins([], state.company).find((p) => p.manifest.id === 'firm-min-line-guard');
  assert.equal(installedDef?.trustTier, 'CUSTOM_UNVERIFIED');

  // Live pre-issue enforcement blocks single-line invoice draft
  const draft: PreIssueDraft = {
    fiscalYear: state.company.fiscalYear,
    paymentMode: 'BANK_QR',
    taxableAmount: 1000,
    vatAmount: 130,
    totalAmount: 1130,
    buyerPan: '123456789',
    itemCount: 1,
  };
  assert.ok(runPreIssueValidators(state, draft).some((f) => f.pluginId === 'firm-min-line-guard' && f.code === 'FIRM-MIN-2' && f.severity === 'BLOCK'));

  // Pinning publisher key upgrades trust tier to SIGNED_COMMUNITY; revoking downgrades back
  state = pinPublisherKeyInLedger(state, {
    keyId: 'partner-ca-key',
    label: 'Nepal CA Partner',
    publicKeySpkiBase64: keys.publicKeySpkiBase64,
  }, 'Owner');
  assert.equal(
    getRegisteredPlugins([], state.company).find((p) => p.manifest.id === 'firm-min-line-guard')?.trustTier,
    'SIGNED_COMMUNITY'
  );
  state = revokePublisherKeyInLedger(state, 'partner-ca-key', 'Owner');
  assert.equal(
    getRegisteredPlugins([], state.company).find((p) => p.manifest.id === 'firm-min-line-guard')?.trustTier,
    'CUSTOM_UNVERIFIED'
  );

  // Conformance suite stays green & Trial Balance stays sealed
  const conf = runPluginConformanceSuite(state);
  assert.equal(conf.passed, true);
  assert.equal(conf.sealedCoreVerified, true);

  // Disabling stops live enforcement
  state = togglePluginInLedger(state, 'firm-min-line-guard', false, 'Owner');
  assert.equal(runPreIssueValidators(state, draft).some((f) => f.pluginId === 'firm-min-line-guard'), false);

  // Cannot shadow built-in plugin ID
  const shadowManifest: DeclarativePluginPackManifest = {
    ...manifest,
    id: 'plug-ird-forensic-checks',
  };
  const shadowEnv = await signPluginPack(shadowManifest, keys.privateKey, keys.publicKeySpkiBase64, 'partner-ca-key');
  const shadowVerified = await verifyPluginPack(shadowEnv);
  assert.throws(() => installSignedPackInLedger(state, shadowVerified, 'Owner'), /conflicts with a built-in/i);

  // Removal cleans up pack & enabledPluginIds
  state = removeSignedPackInLedger(state, 'firm-min-line-guard', 'Owner');
  assert.equal((state.company.installedSignedPacks ?? []).length, 0);
  assert.equal(state.company.enabledPluginIds?.includes('firm-min-line-guard'), false);
});

test('signed packs validate and verify RULE_PACK, LABEL_TEMPLATE, and ERP_IMPORTER slots', async () => {
  const keys = await generatePublisherKeyPair();

  const rulePack: DeclarativePluginPackManifest = {
    id: 'nepal-fy83-vat-rule-pack',
    name: 'FY 83 VAT Rule Pack',
    nameNe: 'आ.व. ८३ भ्याट नियम प्याक',
    version: '1.0.0',
    slot: 'RULE_PACK',
    capabilities: ['verify:pre-issue'],
    rules: [{ kind: 'CASH_LIMIT', code: 'FY83-CASH', thresholdNpr: 50_000, severity: 'WARN', title: 'Cash limit' }],
  };
  const labelPack: DeclarativePluginPackManifest = {
    id: 'thermal-shelf-label-pack',
    name: 'Shelf Label 50x25',
    nameNe: 'सेल्फ लेबल ५०x२५',
    version: '1.0.0',
    slot: 'LABEL_TEMPLATE',
    capabilities: ['render:label'],
    labelConfig: { size: '50x25mm', showPrice: true, showSku: true },
  };
  const importerPack: DeclarativePluginPackManifest = {
    id: 'csv-sku-erp-importer',
    name: 'CSV SKU Importer',
    nameNe: 'CSV वस्तु आयात',
    version: '1.0.0',
    slot: 'ERP_IMPORTER',
    capabilities: ['import:erp-data'],
    importColumns: ['sku', 'name', 'unit', 'sellingPrice'],
  };

  for (const manifest of [rulePack, labelPack, importerPack]) {
    const env = await signPluginPack(manifest, keys.privateKey, keys.publicKeySpkiBase64, 'partner-ca-key');
    const verified = await verifyPluginPack(env);
    assert.equal(verified.valid, true);
    assert.equal(verified.signatureVerified, true);
    assert.equal(verified.envelope?.manifest.slot, manifest.slot);
  }
});
