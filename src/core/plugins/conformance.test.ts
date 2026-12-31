import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyKoshState } from '../emptyLedger';
import { BUILT_IN_KOSH_PLUGINS } from './builtInPlugs';
import { buildPluginAuditProjection, executeEnabledAuditPlugs, getRegisteredPlugins } from './harness';
import { HYBRID_ERP_PLUGINS } from './hybridErpPlugs';
import {
  buildPackUpgradeDiff,
  checkHostCompatibility,
  compareSemver,
  isPublisherKeyRevoked,
  validateRevocationList,
} from './packGovernance';
import { MAX_FINDINGS_PER_PLUGIN, scopeProjectionForCapabilities } from './sandboxRuntime';
import { ALLOWED_PLUGIN_CAPABILITIES } from './types';
import { VERTICAL_KOSH_PLUGINS } from './verticalPlugs';

const SEMVER_RE = /^\d+\.\d+\.\d+/;
const ID_RE = /^[a-z0-9][a-z0-9-]{2,64}$/;

test('Plugin conformance: every registered plugin has unique ID, semver, bilingual text, and valid capabilities', () => {
  const all = getRegisteredPlugins();
  assert.ok(all.length >= BUILT_IN_KOSH_PLUGINS.length + HYBRID_ERP_PLUGINS.length + VERTICAL_KOSH_PLUGINS.length);

  const seenIds = new Set<string>();
  const validCaps = new Set<string>(ALLOWED_PLUGIN_CAPABILITIES);

  for (const plugin of all) {
    const m = plugin.manifest;
    assert.ok(ID_RE.test(m.id), `Invalid plugin id: ${m.id}`);
    assert.equal(seenIds.has(m.id), false, `Duplicate plugin id: ${m.id}`);
    seenIds.add(m.id);

    assert.ok(SEMVER_RE.test(m.version), `Invalid semver for ${m.id}: ${m.version}`);
    assert.ok(m.name.trim().length > 0, `Missing English name for ${m.id}`);
    assert.ok(m.nameNe.trim().length > 0, `Missing Nepali name for ${m.id}`);
    assert.ok(m.description.trim().length > 0, `Missing English description for ${m.id}`);
    assert.ok(m.descriptionNe.trim().length > 0, `Missing Nepali description for ${m.id}`);
    assert.equal(m.sandboxed, true, `Plugin ${m.id} must declare sandboxed: true`);
    assert.ok(m.capabilities.length > 0, `Plugin ${m.id} must declare at least one capability`);

    for (const cap of m.capabilities) {
      assert.ok(validCaps.has(cap), `Plugin ${m.id} declares unknown capability: ${cap}`);
    }
  }
});

test('Plugin conformance: secret isolation and bounded output on empty ledger', () => {
  const state = createEmptyKoshState();
  state.company.cbmsToken = 'TOP_SECRET_CBMS_TOKEN';
  state.company.cbmsApiUrl = 'https://secret.example/cbms';

  const projection = buildPluginAuditProjection(state);
  const json = JSON.stringify(projection);
  assert.equal(json.includes('TOP_SECRET_CBMS_TOKEN'), false);
  assert.equal(json.includes('secret.example'), false);
  assert.equal(Object.isFrozen(projection), true);

  // Scoped projection for a capability-less plugin exposes empty lists
  const restricted = scopeProjectionForCapabilities(projection, ['render:print-footer']);
  assert.equal(restricted.invoiceSummaries.length, 0);
  assert.equal(restricted.inventory.length, 0);

  // Audit check run succeeds deterministically with bounded findings
  const findings = executeEnabledAuditPlugs(state);
  assert.ok(Array.isArray(findings));
  const counts = new Map<string, number>();
  for (const f of findings) {
    counts.set(f.pluginId, (counts.get(f.pluginId) ?? 0) + 1);
    assert.ok((counts.get(f.pluginId) ?? 0) <= MAX_FINDINGS_PER_PLUGIN);
  }
});

test('Plugin governance: semver compatibility, offline CRL revocation, and upgrade diff preview', () => {
  assert.equal(compareSemver('2.1.0', '2.0.9'), 1);
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.9.0', '2.0.0'), -1);

  assert.equal(checkHostCompatibility('2.0.0', '2.1.0').ok, true);
  assert.equal(checkHostCompatibility('3.0.0', '2.1.0').ok, false);
  assert.equal(checkHostCompatibility('not-a-ver', '2.1.0').ok, false);

  const crlRes = validateRevocationList({
    format: 'KOSH_PLUGIN_CRL',
    version: 1,
    issuedAtIso: '2026-12-31T00:00:00.000Z',
    revokedKeys: [
      { keyId: 'pub_compromised', reason: 'Key rotated', revokedAtIso: '2026-12-30T00:00:00.000Z' },
    ],
  });
  assert.equal(crlRes.ok, true);
  if (!crlRes.ok) return;

  assert.ok(isPublisherKeyRevoked('pub_compromised', crlRes.value));
  assert.equal(isPublisherKeyRevoked('pub_good', crlRes.value), null);

  const diff = buildPackUpgradeDiff(
    { id: 'pack-vat-custom', version: '1.2.0', capabilities: ['verify:pre-issue'], ruleCount: 2 },
    {
      id: 'pack-vat-custom',
      version: '1.1.0',
      minKoshVersion: '3.0.0',
      publisherKeyId: 'pub_compromised',
      capabilities: ['verify:pre-issue', 'render:print-footer'],
      ruleCount: 4,
    },
    crlRes.value,
    '2.0.0'
  );
  assert.equal(diff.kind, 'DOWNGRADE');
  assert.deepEqual(diff.addedCapabilities, ['render:print-footer']);
  assert.equal(diff.ruleCountDelta, 2);
  assert.equal(diff.warnings.length, 4);
});
