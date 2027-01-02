import React, { useState } from 'react';
import { Download, KeyRound, Play, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  MOCK_CBMS_PAYLOADS,
  runCbmsPluginSandboxTest,
  type CbmsSandboxTestResult,
  type MockCbmsPayload,
} from '../../core/plugins/sandboxConnectors';
import {
  generatePublisherKeyPair,
  signPluginPack,
  verifyPluginPack,
  type DeclarativePluginPackManifest,
  type SignedPluginPackEnvelope,
  type VerifyPluginPackResult,
} from '../../core/plugins/signedPacks';
import type { DeclarativeValidatorRule } from '../../core/plugins/types';
import type { InstalledSignedPackRecord, Language, TrustedPublisherKeyRecord } from '../../core/types';
import { Button, SegmentedTabs, SelectField, StatusLabel, TextareaField, TextField } from '../ui';

export interface PackStudioSectionProps {
  language: Language;
  readOnly: boolean;
  installedPacks: InstalledSignedPackRecord[];
  trustedKeys: TrustedPublisherKeyRecord[];
  onInstallSignedPack?: (verified: VerifyPluginPackResult) => void;
  onRemoveSignedPack?: (packId: string) => void;
  onPinPublisherKey?: (input: { keyId: string; label: string; publicKeySpkiBase64: string }) => void;
  onRevokePublisherKey?: (keyId: string) => void;
}

type RuleKind = DeclarativeValidatorRule['kind'];

interface DraftRuleRow {
  uid: string;
  kind: RuleKind;
  code: string;
  title: string;
  severity: 'WARN' | 'BLOCK';
  threshold: string;
  minCount: string;
  requireVat: boolean;
}

function makeRule(uid: string, kind: RuleKind = 'CASH_LIMIT'): DraftRuleRow {
  return {
    uid,
    kind,
    code: kind === 'CASH_LIMIT' ? 'CASH-50K' : kind === 'REQUIRE_BUYER_PAN' ? 'PAN-10K' : kind === 'MIN_ITEM_COUNT' ? 'MIN-1' : 'BATCH-EXP',
    title:
      kind === 'CASH_LIMIT'
        ? 'High-value cash invoice check'
        : kind === 'REQUIRE_BUYER_PAN'
          ? 'Buyer PAN required above threshold'
          : kind === 'MIN_ITEM_COUNT'
            ? 'Minimum invoice line count'
            : 'Batch expiry required',
    severity: kind === 'REQUIRE_BUYER_PAN' ? 'BLOCK' : 'WARN',
    threshold: kind === 'REQUIRE_BUYER_PAN' ? '10000' : '50000',
    minCount: '2',
    requireVat: true,
  };
}

function buildDeclarativeRule(row: DraftRuleRow): DeclarativeValidatorRule {
  const code = row.code.trim().toUpperCase();
  const title = row.title.trim();
  if (row.kind === 'CASH_LIMIT') {
    return { kind: 'CASH_LIMIT', code, title, severity: row.severity, thresholdNpr: Number(row.threshold) };
  }
  if (row.kind === 'REQUIRE_BUYER_PAN') {
    return {
      kind: 'REQUIRE_BUYER_PAN',
      code,
      title,
      severity: row.severity,
      thresholdNpr: Number(row.threshold),
      requireVat: row.requireVat,
    };
  }
  if (row.kind === 'MIN_ITEM_COUNT') {
    return { kind: 'MIN_ITEM_COUNT', code, title, severity: row.severity, minCount: Number(row.minCount) };
  }
  return { kind: 'REQUIRE_BATCH_EXPIRY', code, title, severity: row.severity };
}

export const PackStudioSection: React.FC<PackStudioSectionProps> = ({
  language,
  readOnly,
  installedPacks,
  trustedKeys,
  onInstallSignedPack,
  onRemoveSignedPack,
  onPinPublisherKey,
  onRevokePublisherKey,
}) => {
  const [packSlot, setPackSlot] = useState<'INVOICE_VALIDATOR' | 'PRINT_TEMPLATE'>('INVOICE_VALIDATOR');
  const [packId, setPackId] = useState('firm-cash-policy');
  const [name, setName] = useState('Firm Cash Policy');
  const [nameNe, setNameNe] = useState('नगद नीति जाँच प्याक');
  const [version, setVersion] = useState('1.0.0');
  const [publisherKeyId, setPublisherKeyId] = useState('local-firm-key');
  const [rules, setRules] = useState<DraftRuleRow[]>([makeRule('r-1', 'CASH_LIMIT')]);
  const [footerLinesText, setFooterLinesText] = useState(
    '7-day exchange with original tax invoice.\nThank you for your business.'
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [signedEnvelope, setSignedEnvelope] = useState<SignedPluginPackEnvelope | null>(null);
  const [verifiedResult, setVerifiedResult] = useState<VerifyPluginPackResult | null>(null);

  const [studioTab, setStudioTab] = useState<'BUILDER' | 'RUNNER'>('BUILDER');
  const [selectedFixtureId, setSelectedFixtureId] = useState(MOCK_CBMS_PAYLOADS[0].id);
  const [payloadJson, setPayloadJson] = useState(() => JSON.stringify(MOCK_CBMS_PAYLOADS[0], null, 2));
  const [runnerBusy, setRunnerBusy] = useState(false);
  const [runnerError, setRunnerError] = useState('');
  const [runnerResult, setRunnerResult] = useState<CbmsSandboxTestResult | null>(null);

  const trustedKeyMap = new Set(trustedKeys.map((k) => `${k.keyId}::${k.publicKeySpkiBase64}`));

  const updateRule = (uid: string, patch: Partial<DraftRuleRow>) => {
    setRules((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  };

  const handleSignPack = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const cleanedFooterLines = footerLinesText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 4);

      if (packSlot === 'PRINT_TEMPLATE' && cleanedFooterLines.length === 0) {
        throw new Error(
          tx(language, 'Add at least one footer line for PRINT_TEMPLATE packs.', 'कम्तीमा १ फुटर हरफ लेख्नुहोस्।')
        );
      }

      const manifest: DeclarativePluginPackManifest =
        packSlot === 'PRINT_TEMPLATE'
          ? {
              id: packId.trim(),
              name: name.trim(),
              nameNe: nameNe.trim() || name.trim(),
              version: version.trim(),
              slot: 'PRINT_TEMPLATE',
              capabilities: ['render:print-footer'],
              footerLines: cleanedFooterLines,
            }
          : {
              id: packId.trim(),
              name: name.trim(),
              nameNe: nameNe.trim() || name.trim(),
              version: version.trim(),
              slot: 'INVOICE_VALIDATOR',
              capabilities: ['verify:pre-issue'],
              rules: rules.map(buildDeclarativeRule),
            };
      const pair = await generatePublisherKeyPair();
      const env = await signPluginPack(manifest, pair.privateKey, pair.publicKeySpkiBase64, publisherKeyId.trim());
      const check = await verifyPluginPack(env, trustedKeys);
      setSignedEnvelope(env);
      setVerifiedResult(check);
      if (!check.valid) {
        setError(check.error || tx(language, 'Pack verification failed.', 'प्याक प्रमाणीकरण असफल भयो।'));
      } else {
        setNotice(
          tx(
            language,
            `Signed with Ed25519 (${check.signatureStatus}). Ready to export or install.`,
            `Ed25519 हस्ताक्षर पूरा भयो (${check.signatureStatus})। निर्यात वा स्थापना गर्न तयार छ।`
          )
        );
      }
    } catch (err) {
      setSignedEnvelope(null);
      setVerifiedResult(null);
      setError(err instanceof Error ? err.message : tx(language, 'Signing failed.', 'हस्ताक्षर गर्न सकिएन।'));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    if (!signedEnvelope) return;
    const blob = new Blob([JSON.stringify(signedEnvelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${signedEnvelope.manifest.id}.koshpack.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInstall = () => {
    if (!verifiedResult || !onInstallSignedPack) return;
    try {
      onInstallSignedPack(verifiedResult);
      setError('');
      setNotice(
        tx(
          language,
          `Installed "${verifiedResult.envelope?.manifest.name}". Rules now run live during invoice drafting.`,
          `"${verifiedResult.envelope?.manifest.name}" स्थापना भयो। नियमहरू अब बिल बनाउँदा स्वतः चल्छन्।`
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Install failed.', 'स्थापना असफल भयो।'));
    }
  };

  const handleSelectFixture = (fixtureId: string) => {
    setSelectedFixtureId(fixtureId);
    const found = MOCK_CBMS_PAYLOADS.find((p) => p.id === fixtureId);
    if (found) {
      setPayloadJson(JSON.stringify(found, null, 2));
      setRunnerError('');
      setRunnerResult(null);
    }
  };

  const handleRunSandboxTest = async () => {
    setRunnerError('');
    setRunnerBusy(true);
    try {
      const parsed = JSON.parse(payloadJson) as MockCbmsPayload;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error(tx(language, 'Payload must be a JSON object.', 'पेलोड JSON अब्जेक्ट हुनुपर्छ।'));
      }
      const res = await runCbmsPluginSandboxTest(
        parsed,
        rules.map(buildDeclarativeRule),
        packId.trim() || 'studio-sandbox'
      );
      setRunnerResult(res);
    } catch (err) {
      setRunnerResult(null);
      setRunnerError(err instanceof Error ? err.message : tx(language, 'Invalid JSON payload.', 'अमान्य JSON पेलोड।'));
    } finally {
      setRunnerBusy(false);
    }
  };

  return (
    <div className="p-5 space-y-5 text-xs">
      <div className="w-full overflow-x-auto kosh-scrollbar-hidden">
        <SegmentedTabs
          value={studioTab}
          onChange={setStudioTab}
          size="xs"
          variant="segmented"
          ariaLabel={tx(language, 'Pack Studio sections', 'प्याक स्टुडियो खण्ड')}
          items={[
            { id: 'BUILDER', label: tx(language, 'Pack Builder', 'प्याक निर्माता') },
            { id: 'RUNNER', label: tx(language, 'CBMS Sandbox Runner', 'CBMS स्यान्डबक्स रनर') },
          ]}
        />
      </div>

      {studioTab === 'RUNNER' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <SelectField
                id="cbms-fixture-select"
                label={tx(language, 'Mock IRD CBMS Payload', 'नमुना IRD CBMS पेलोड')}
                value={selectedFixtureId}
                onChange={(e) => handleSelectFixture(e.target.value)}
              >
                {MOCK_CBMS_PAYLOADS.map((fx) => (
                  <option key={fx.id} value={fx.id}>
                    {language === 'ne' ? fx.labelNe : fx.label}
                  </option>
                ))}
              </SelectField>
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={runnerBusy}
              onClick={() => void handleRunSandboxTest()}
              className="w-full"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {runnerBusy
                ? tx(language, 'Running...', 'चल्दैछ...')
                : tx(language, 'Run Wasm + Worker Test', 'Wasm + Worker जाँच')}
            </Button>
          </div>

          <TextareaField
            id="cbms-payload-json"
            label={tx(language, 'CBMS JSON Input (editable)', 'CBMS JSON इनपुट')}
            value={payloadJson}
            rows={8}
            onChange={(e) => setPayloadJson(e.target.value)}
            className="font-mono text-xs"
          />

          {runnerError && (
            <p role="alert" className="p-2.5 bg-status-critical-soft border border-status-critical-border text-status-critical rounded">
              {runnerError}
            </p>
          )}

          {runnerResult && (
            <div className="p-3.5 bg-surface-muted border border-border-hairline rounded-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusLabel tone={runnerResult.passed ? 'positive' : 'critical'} showIcon={false}>
                    {runnerResult.passed
                      ? tx(language, 'PASSED', 'सफल')
                      : tx(language, 'BLOCKED', 'रोकियो')}
                  </StatusLabel>
                  <StatusLabel tone={runnerResult.wasmSupported ? 'neutral' : 'caution'} showIcon={false}>
                    {`Wasm: ${runnerResult.wasmLabel} (${runnerResult.wasmCode})`}
                  </StatusLabel>
                  <StatusLabel tone={runnerResult.workerExecuted ? 'positive' : 'caution'} showIcon={false}>
                    {runnerResult.workerExecuted
                      ? tx(language, 'Isolated Worker', 'अलग Worker')
                      : tx(language, 'Sync Fallback', 'सिंक फलब्याक')}
                  </StatusLabel>
                </div>
                <span className="font-mono text-ink-muted">{runnerResult.durationMs} ms</span>
              </div>

              {runnerResult.findings.length === 0 ? (
                <p className="text-ink-secondary">
                  {tx(
                    language,
                    'Zero findings — payload cleared the Wasm kernel and all current studio rules.',
                    'कुनै त्रुटि भेटिएन — पेलोड Wasm र सबै नियमबाट सफल भयो।'
                  )}
                </p>
              ) : (
                <div className="divide-y divide-border-hairline border border-border-hairline rounded bg-surface-panel">
                  {runnerResult.findings.map((f, idx) => (
                    <div key={`${f.pluginId}-${f.code}-${idx}`} className="p-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium text-ink-primary">
                          <span className="font-mono mr-1.5">{f.code}</span>
                          {f.title}
                        </p>
                        <p className="text-ink-muted">{f.detail}</p>
                      </div>
                      <StatusLabel
                        tone={f.severity === 'BLOCK' ? 'critical' : 'caution'}
                        showIcon={false}
                      >
                        {f.severity}
                      </StatusLabel>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {studioTab === 'BUILDER' && (
      <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <SelectField
          id="studio-pack-slot"
          label={tx(language, 'Pack Slot', 'प्याक स्लट')}
          value={packSlot}
          onChange={(e) => setPackSlot(e.target.value as 'INVOICE_VALIDATOR' | 'PRINT_TEMPLATE')}
        >
          <option value="INVOICE_VALIDATOR">{tx(language, 'Pre-Issue Validator', 'पूर्व-बीजक जाँचक')}</option>
          <option value="PRINT_TEMPLATE">{tx(language, 'Print Footer Hook', 'प्रिन्ट फुटर प्याक')}</option>
        </SelectField>
        <TextField
          id="studio-pack-id"
          label={tx(language, 'Pack ID (kebab-case)', 'प्याक ID')}
          value={packId}
          onChange={(e) => setPackId(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="studio-pack-name"
          label={tx(language, 'Display Name', 'नाम')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          id="studio-pack-name-ne"
          label={tx(language, 'Nepali Name', 'नेपाली नाम')}
          value={nameNe}
          onChange={(e) => setNameNe(e.target.value)}
        />
        <TextField
          id="studio-pack-version"
          label={tx(language, 'Version', 'संस्करण')}
          value={version}
          onChange={(e) => setVersion(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="studio-publisher-id"
          label={tx(language, 'Publisher Key ID', 'पब्लिसर कुञ्जी ID')}
          value={publisherKeyId}
          onChange={(e) => setPublisherKeyId(e.target.value)}
          className="font-mono"
        />
      </div>

      {packSlot === 'PRINT_TEMPLATE' ? (
        <TextareaField
          id="studio-print-footer-lines"
          label={tx(
            language,
            'Invoice & Receipt Footer Lines (max 4 lines × 120 chars)',
            'बीजक र रसिद फुटर हरफहरू (अधिकतम ४ हरफ)'
          )}
          rows={4}
          value={footerLinesText}
          onChange={(e) => setFooterLinesText(e.target.value)}
        />
      ) : (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-ink-primary">
            {tx(language, 'Pre-Issue Invoice Rules', 'पूर्व-बीजक नियमहरू')}
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setRules((prev) => [...prev, makeRule(`r-${Date.now()}`, 'MIN_ITEM_COUNT')])}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add Rule', 'नियम थप्नुहोस्')}
          </Button>
        </div>

        <div className="divide-y divide-border-hairline border border-border-hairline rounded-md">
          {rules.map((rule) => (
            <div key={rule.uid} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
              <div className="lg:col-span-3">
                <SelectField
                  id={`rule-kind-${rule.uid}`}
                  label={tx(language, 'Rule Type', 'नियम प्रकार')}
                  value={rule.kind}
                  onChange={(e) => updateRule(rule.uid, { kind: e.target.value as RuleKind })}
                >
                  <option value="CASH_LIMIT">{tx(language, 'Cash Limit', 'नगद सीमा')}</option>
                  <option value="REQUIRE_BUYER_PAN">{tx(language, 'Require Buyer PAN', 'ग्राहक PAN अनिवार्य')}</option>
                  <option value="MIN_ITEM_COUNT">{tx(language, 'Min Item Count', 'न्यूनतम पङ्क्ति संख्या')}</option>
                  <option value="REQUIRE_BATCH_EXPIRY">{tx(language, 'Require Batch Expiry', 'ब्याच म्याद अनिवार्य')}</option>
                </SelectField>
              </div>
              <div className="lg:col-span-2">
                <TextField
                  id={`rule-code-${rule.uid}`}
                  label={tx(language, 'Code', 'कोड')}
                  value={rule.code}
                  onChange={(e) => updateRule(rule.uid, { code: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <TextField
                  id={`rule-title-${rule.uid}`}
                  label={tx(language, 'Message Title', 'शीर्षक')}
                  value={rule.title}
                  onChange={(e) => updateRule(rule.uid, { title: e.target.value })}
                />
              </div>
              <div className="lg:col-span-2">
                {(rule.kind === 'CASH_LIMIT' || rule.kind === 'REQUIRE_BUYER_PAN') && (
                  <TextField
                    id={`rule-thr-${rule.uid}`}
                    label={tx(language, 'Threshold (NPR)', 'सीमा (रु)')}
                    value={rule.threshold}
                    inputMode="decimal"
                    onChange={(e) => updateRule(rule.uid, { threshold: e.target.value })}
                    className="font-mono"
                  />
                )}
                {rule.kind === 'MIN_ITEM_COUNT' && (
                  <TextField
                    id={`rule-min-${rule.uid}`}
                    label={tx(language, 'Min Lines', 'न्यूनतम')}
                    value={rule.minCount}
                    inputMode="numeric"
                    onChange={(e) => updateRule(rule.uid, { minCount: e.target.value })}
                    className="font-mono"
                  />
                )}
              </div>
              <div className="lg:col-span-1">
                <SelectField
                  id={`rule-sev-${rule.uid}`}
                  label={tx(language, 'Action', 'स्तर')}
                  value={rule.severity}
                  onChange={(e) => updateRule(rule.uid, { severity: e.target.value as 'WARN' | 'BLOCK' })}
                >
                  <option value="WARN">WARN</option>
                  <option value="BLOCK">BLOCK</option>
                </SelectField>
              </div>
              <div className="sm:col-span-2 lg:col-span-1 flex justify-end">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={rules.length <= 1}
                  aria-label={tx(language, 'Remove rule', 'नियम हटाउनुहोस्')}
                  onClick={() => setRules((prev) => prev.filter((r) => r.uid !== rule.uid))}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </div>
              {rule.kind === 'REQUIRE_BUYER_PAN' && (
                <div className="sm:col-span-2 lg:col-span-12 pt-1">
                  <SelectField
                    id={`rule-vat-${rule.uid}`}
                    label={tx(language, 'Buyer PAN Check Scope', 'ग्राहक PAN जाँच दायरा')}
                    value={rule.requireVat ? 'VAT' : 'ALL'}
                    onChange={(e) => updateRule(rule.uid, { requireVat: e.target.value === 'VAT' })}
                    wrapperClassName="max-w-xs"
                  >
                    <option value="VAT">{tx(language, 'VAT invoices only', 'भ्याट बीजक मात्र')}</option>
                    <option value="ALL">{tx(language, 'All invoices above threshold', 'सीमा माथिका सबै बीजक')}</option>
                  </SelectField>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleSignPack()}>
          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Generate Key & Sign', 'Ed25519 हस्ताक्षर गर्नुहोस्')}
        </Button>
        {signedEnvelope && (
          <Button size="sm" variant="secondary" onClick={handleExport}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Export .koshpack.json', 'प्याक डाउनलोड')}
          </Button>
        )}
        {onInstallSignedPack && (
          <Button
            size="sm"
            variant="primary"
            disabled={readOnly || !verifiedResult?.valid}
            onClick={handleInstall}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Install to Workspace', 'कार्यक्षेत्रमा स्थापना')}
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="p-2.5 bg-status-critical-soft border border-status-critical-border text-status-critical rounded">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="p-2.5 bg-status-positive-soft border border-status-positive-border text-status-positive rounded">
          {notice}
        </p>
      )}

      {installedPacks.length > 0 && (
        <div className="pt-4 border-t border-border-hairline space-y-2">
          <p className="font-semibold text-ink-primary">
            {tx(language, 'Installed Signed Packs', 'स्थापित हस्ताक्षरित प्याकहरू')}
          </p>
          <div className="divide-y divide-border-hairline border border-border-hairline rounded-md">
            {installedPacks.map((pack) => {
              const pinned = trustedKeyMap.has(`${pack.publisherKeyId}::${pack.publicKeySpkiBase64}`);
              return (
                <div key={pack.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink-primary">
                        {language === 'ne' ? pack.nameNe : pack.name}
                      </span>
                      <StatusLabel tone={pinned ? 'positive' : 'caution'} showIcon={false}>
                        {pinned ? 'SIGNED_COMMUNITY' : 'CUSTOM_UNVERIFIED'}
                      </StatusLabel>
                    </div>
                    <p className="font-mono text-ink-muted">
                      {pack.id} · v{pack.version} · {pack.publisherKeyId} ·{' '}
                      {pack.slot === 'PRINT_TEMPLATE'
                        ? `${pack.footerLines?.length ?? 0} ${tx(language, 'footer(s)', 'फुटर')}`
                        : `${pack.rules?.length ?? 0} ${tx(language, 'rule(s)', 'नियम')}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {pinned && onRevokePublisherKey ? (
                      <Button size="sm" variant="ghost" disabled={readOnly} onClick={() => onRevokePublisherKey(pack.publisherKeyId)}>
                        {tx(language, 'Revoke Key', 'कुञ्जी हटाउनुहोस्')}
                      </Button>
                    ) : (
                      onPinPublisherKey && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={readOnly}
                          onClick={() =>
                            onPinPublisherKey({
                              keyId: pack.publisherKeyId,
                              label: pack.name,
                              publicKeySpkiBase64: pack.publicKeySpkiBase64,
                            })
                          }
                        >
                          {tx(language, 'Pin Key', 'कुञ्जी पिन')}
                        </Button>
                      )
                    )}
                    {onRemoveSignedPack && (
                      <Button size="sm" variant="ghost" disabled={readOnly} onClick={() => onRemoveSignedPack(pack.id)}>
                        {tx(language, 'Remove', 'हटाउनुहोस्')}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>
      )}
    </div>
  );
};
