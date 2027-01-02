import React, { lazy, Suspense, useState } from 'react';
import { FileCode2, Play, ShieldCheck } from 'lucide-react';
import { tx } from '../../core/i18n';
import { buildPackUpgradeDiff, type PackUpgradeDiff } from '../../core/plugins/packGovernance';
import { runSandboxedRuleValidator } from '../../core/plugins/ruleSandbox';
import { verifyPluginPack, type VerifyPluginPackResult } from '../../core/plugins/signedPacks';
import type {
  CustomBankParserSpec,
  ParsedBankLineCandidate,
  PreIssueFinding,
} from '../../core/plugins/types';
import {
  runSandboxedBankParserSpec,
  validateCustomBankParserSpec,
} from '../../core/plugins/workerSandbox';
import type { InstalledSignedPackRecord, TrustedPublisherKeyRecord } from '../../core/types';
import {
  Button,
  DataTable,
  SegmentedTabs,
  Skeleton,
  StatusLabel,
  TextareaField,
  type DataTableColumn,
} from '../ui';

const PackStudioSection = lazy(() =>
  import('./PackStudioSection').then((m) => ({ default: m.PackStudioSection }))
);

const DEFAULT_CUSTOM_PLUG_JSON = JSON.stringify(
  {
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
  },
  null,
  2
);

const SAMPLE_BANK_CSV = [
  'Value Date,Tran ID,Particulars,Credit,Debit',
  '2026-12-17,NBL-90421,Fonepay Morning Settlement,48500.00,0',
  '2026-12-17,NBL-90422,Vendor Wire Payment,0,15000.00',
].join('\n');

const SAMPLE_SIGNED_PACK_JSON = JSON.stringify(
  {
    format: 'KOSH_PLUGIN_PACK',
    version: 1,
    algorithm: 'Ed25519',
    publisherKeyId: 'community-demo-key',
    publicKeySpkiBase64: 'PASTE_ED25519_SPKI_BASE64',
    signatureBase64: 'PASTE_ED25519_SIGNATURE_BASE64',
    manifest: {
      id: 'nepal-cash-guard-pack',
      name: 'Cash Threshold Guard',
      nameNe: 'नगद सीमा जाँच प्याक',
      version: '1.0.0',
      slot: 'INVOICE_VALIDATOR',
      capabilities: ['verify:pre-issue'],
      rules: [
        {
          kind: 'REQUIRE_BUYER_PAN',
          code: 'PAN-10K',
          thresholdNpr: 10000,
          requireVat: true,
          severity: 'BLOCK',
          title: 'Buyer PAN required above NPR 10,000',
        },
      ],
    },
    canonicalPayload: '',
  },
  null,
  2
);

const SAMPLE_DRAFT_JSON = JSON.stringify(
  {
    fiscalYear: '2083/84',
    paymentMode: 'CASH',
    taxableAmount: 110000,
    vatAmount: 14300,
    totalAmount: 124300,
    buyerPan: '',
    itemCount: 2,
  },
  null,
  2
);

export interface SignedPackTesterSectionProps {
  language: 'en' | 'ne';
  readOnly: boolean;
  savedParsers: CustomBankParserSpec[];
  installedPacks?: InstalledSignedPackRecord[];
  trustedKeys?: TrustedPublisherKeyRecord[];
  onSaveCustomBankParser?: (spec: CustomBankParserSpec) => void;
  onRemoveCustomBankParser?: (parserId: string) => void;
  onInstallSignedPack?: (verified: VerifyPluginPackResult) => void;
  onRemoveSignedPack?: (packId: string) => void;
  onPinPublisherKey?: (input: { keyId: string; label: string; publicKeySpkiBase64: string }) => void;
  onRevokePublisherKey?: (keyId: string) => void;
}

type TesterMode = 'bank-parser' | 'signed-pack' | 'studio';

export const SignedPackTesterSection: React.FC<SignedPackTesterSectionProps> = ({
  language,
  readOnly,
  savedParsers,
  installedPacks = [],
  trustedKeys = [],
  onSaveCustomBankParser,
  onRemoveCustomBankParser,
  onInstallSignedPack,
  onRemoveSignedPack,
  onPinPublisherKey,
  onRevokePublisherKey,
}) => {
  const [mode, setMode] = useState<TesterMode>('bank-parser');

  const [customSpecText, setCustomSpecText] = useState(DEFAULT_CUSTOM_PLUG_JSON);
  const [sampleCsvText, setSampleCsvText] = useState(SAMPLE_BANK_CSV);
  const [sandboxStatus, setSandboxStatus] = useState<string>('');
  const [sandboxError, setSandboxError] = useState<string>('');
  const [sandboxRows, setSandboxRows] = useState<ParsedBankLineCandidate[]>([]);
  const [validatedSpec, setValidatedSpec] = useState<CustomBankParserSpec | null>(null);

  const [signedPackText, setSignedPackText] = useState(SAMPLE_SIGNED_PACK_JSON);
  const [sampleDraftText, setSampleDraftText] = useState(SAMPLE_DRAFT_JSON);
  const [packResult, setPackResult] = useState<VerifyPluginPackResult | null>(null);
  const [packUpgradeDiff, setPackUpgradeDiff] = useState<PackUpgradeDiff | null>(null);
  const [packRuleFindings, setPackRuleFindings] = useState<PreIssueFinding[]>([]);
  const [packError, setPackError] = useState<string>('');
  const [packWorkerNote, setPackWorkerNote] = useState<string>('');

  const handleRunSandboxTest = async () => {
    setSandboxError('');
    setSandboxStatus('');
    const check = validateCustomBankParserSpec(customSpecText);
    if (!check.valid || !check.spec) {
      setSandboxError(check.error || 'Invalid plug manifest.');
      setSandboxRows([]);
      setValidatedSpec(null);
      return;
    }
    const res = await runSandboxedBankParserSpec(check.spec, sampleCsvText);
    setValidatedSpec(check.spec);
    if (res.error) {
      setSandboxError(res.error);
      setSandboxRows([]);
      return;
    }
    setSandboxRows(res.rows);
    const rejectedNote =
      res.rejectedCount > 0
        ? tx(
            language,
            ` Rejected ${res.rejectedCount} malformed row(s).`,
            ` ${res.rejectedCount} अमान्य हरफ अस्वीकार गरियो।`
          )
        : '';
    setSandboxStatus(
      tx(
        language,
        `Parsed ${res.rows.length} row(s) safely (${res.executedInWorker ? 'isolated Web Worker' : 'deterministic pure sandbox'}).`,
        `${res.rows.length} हरफ सुरक्षित रूपमा पढियो (${res.executedInWorker ? 'Web Worker स्यान्डबक्स' : 'सुरक्षित स्यान्डबक्स'})।`
      ) + rejectedNote
    );
  };

  const handleSaveValidatedSpec = () => {
    if (!onSaveCustomBankParser) return;
    const check = validateCustomBankParserSpec(customSpecText);
    if (!check.valid || !check.spec) {
      setSandboxError(check.error || 'Invalid plug manifest.');
      return;
    }
    try {
      onSaveCustomBankParser(check.spec);
      setValidatedSpec(check.spec);
      setSandboxError('');
      setSandboxStatus(
        tx(
          language,
          `Saved "${check.spec.name}" — now selectable inside Bank CSV Reconciliation.`,
          `"${check.spec.name}" सुरक्षित भयो — अब बैंक CSV मिलानमा छान्न सकिन्छ।`
        )
      );
    } catch (err) {
      setSandboxError(err instanceof Error ? err.message : 'Failed to save parser.');
    }
  };

  const handleVerifySignedPack = async () => {
    setPackError('');
    setPackResult(null);
    setPackUpgradeDiff(null);
    setPackRuleFindings([]);
    setPackWorkerNote('');

    const verified = await verifyPluginPack(signedPackText, trustedKeys);
    setPackResult(verified);
    if (!verified.valid || !verified.envelope) {
      setPackError(verified.error || 'Signed pack verification failed.');
      return;
    }
    const existing = installedPacks.find((p) => p.id === verified.envelope!.manifest.id);
    const diff = buildPackUpgradeDiff(
      existing
        ? {
            id: existing.id,
            version: existing.version,
            capabilities: existing.capabilities,
            publisherKeyId: existing.publisherKeyId,
            ruleCount: existing.rules?.length ?? 0,
            footerLineCount: existing.footerLines?.length ?? 0,
          }
        : null,
      {
        id: verified.envelope.manifest.id,
        version: verified.envelope.manifest.version,
        capabilities: verified.envelope.manifest.capabilities,
        publisherKeyId: verified.envelope.publisherKeyId,
        ruleCount: verified.envelope.manifest.rules?.length ?? 0,
        footerLineCount: verified.envelope.manifest.footerLines?.length ?? 0,
      }
    );
    setPackUpgradeDiff(diff);

    const rules = verified.envelope.manifest.rules ?? [];
    if (rules.length === 0) {
      return;
    }
    try {
      const draftObj = JSON.parse(sampleDraftText);
      const run = await runSandboxedRuleValidator(rules, draftObj, verified.envelope.manifest.id);
      setPackRuleFindings(run.findings);
      setPackWorkerNote(
        tx(
          language,
          `Evaluated ${rules.length} declarative rule(s) in ${run.executedInWorker ? 'isolated Web Worker' : 'pure deterministic sandbox'}.`,
          `${rules.length} नियम ${run.executedInWorker ? 'Web Worker स्यान्डबक्स' : 'सुरक्षित स्यान्डबक्स'}मा परीक्षण गरियो।`
        )
      );
    } catch {
      setPackError(tx(language, 'Sample draft JSON is malformed.', 'नमूना ड्राफ्ट JSON अमान्य छ।'));
    }
  };

  const sandboxColumns: DataTableColumn<ParsedBankLineCandidate>[] = [
    {
      key: 'date',
      header: tx(language, 'Date', 'मिति'),
      cell: (r) => <span className="font-mono text-ink-secondary">{r.dateAd}</span>,
    },
    {
      key: 'ref',
      header: tx(language, 'Ref / PRN', 'रेफ नं'),
      primary: true,
      cell: (r) => (
        <span className="font-mono font-medium text-ink-primary">{r.referenceId}</span>
      ),
    },
    {
      key: 'desc',
      header: tx(language, 'Particulars', 'विवरण'),
      cell: (r) => <span className="text-ink-secondary">{r.description}</span>,
    },
    {
      key: 'credit',
      header: tx(language, 'Credit (NPR)', 'जम्मा'),
      align: 'right',
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-status-positive">{r.creditAmount.toFixed(2)}</span>
      ),
    },
    {
      key: 'debit',
      header: tx(language, 'Debit (NPR)', 'खर्च'),
      align: 'right',
      numeric: true,
      cell: (r) => <span className="font-mono text-ink-secondary">{r.debitAmount.toFixed(2)}</span>,
    },
  ];

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {mode === 'bank-parser' ? (
            <FileCode2 className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          )}
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(
                language,
                'Sandboxed Extension Tester (Web Worker)',
                'स्यान्डबक्स एक्सटेन्सन परीक्षण (Web Worker)'
              )}
            </h3>
            <p className="text-xs text-ink-muted">
              {tx(
                language,
                'Test bank CSV adapters or verify Ed25519 signed declarative rule packs with zero DOM, eval, or database access.',
                'DOM, eval वा डेटाबेसमा पहुँच नदिई बैंक CSV एड्याप्टर वा Ed25519 हस्ताक्षरित नियम प्याक जाँच्नुहोस्।'
              )}
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto overflow-x-auto kosh-scrollbar-hidden">
          <SegmentedTabs
            value={mode}
            onChange={(v) => setMode(v as TesterMode)}
            ariaLabel={tx(language, 'Sandbox tester mode', 'स्यान्डबक्स परीक्षण प्रकार')}
            items={[
              { id: 'bank-parser', label: tx(language, 'Bank CSV Parser', 'बैंक CSV पार्सर') },
              { id: 'signed-pack', label: tx(language, 'Verify Pack', 'प्याक जाँच') },
              { id: 'studio', label: tx(language, 'Pack Studio', 'प्याक स्टुडियो') },
            ]}
          />
        </div>
      </div>

      {mode === 'studio' ? (
        <Suspense fallback={<Skeleton className="h-48 m-5" />}>
          <PackStudioSection
            language={language}
            readOnly={readOnly}
            installedPacks={installedPacks}
            trustedKeys={trustedKeys}
            onInstallSignedPack={onInstallSignedPack}
            onRemoveSignedPack={onRemoveSignedPack}
            onPinPublisherKey={onPinPublisherKey}
            onRevokePublisherKey={onRevokePublisherKey}
          />
        </Suspense>
      ) : mode === 'bank-parser' ? (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={handleRunSandboxTest}>
              <Play className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              {tx(language, 'Test in Sandbox', 'स्यान्डबक्समा चलाउनुहोस्')}
            </Button>
            {onSaveCustomBankParser && (
              <Button
                size="sm"
                variant="primary"
                disabled={readOnly || !validatedSpec}
                onClick={handleSaveValidatedSpec}
              >
                {tx(language, 'Save to Bank Recon', 'बैंक मिलानमा जोड्नुहोस्')}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <TextareaField
              id="custom-plug-json"
              label={tx(language, 'Declarative Plug Manifest JSON', 'प्लग म्यानिफेस्ट JSON')}
              rows={8}
              value={customSpecText}
              onChange={(e) => setCustomSpecText(e.target.value)}
              className="font-mono text-xs bg-surface-muted"
            />
            <TextareaField
              id="custom-plug-csv"
              label={tx(language, 'Sample Bank Statement CSV', 'नमूना बैंक स्टेटमेन्ट CSV')}
              rows={8}
              value={sampleCsvText}
              onChange={(e) => setSampleCsvText(e.target.value)}
              className="font-mono text-xs bg-surface-muted"
            />
          </div>

          {sandboxError && (
            <p className="p-2.5 bg-status-critical-soft border border-status-critical-border text-status-critical rounded text-xs">
              {sandboxError}
            </p>
          )}
          {sandboxStatus && (
            <p className="p-2.5 bg-status-positive-soft border border-status-positive-border text-status-positive rounded text-xs">
              {sandboxStatus}
            </p>
          )}

          {sandboxRows.length > 0 && (
            <DataTable
              size="xs"
              rows={sandboxRows}
              columns={sandboxColumns}
              rowKey={(r) => `${r.dateAd}-${r.referenceId}`}
              caption={tx(language, 'Sandboxed bank parser output', 'स्यान्डबक्स बैंक पार्सर नतिजा')}
            />
          )}

          {savedParsers.length > 0 && (
            <div className="pt-4 border-t border-border-hairline space-y-2">
              <p className="text-xs font-semibold text-ink-primary">
                {tx(language, 'Saved Custom Bank Parsers', 'सुरक्षित कस्टम बैंक पार्सरहरू')}
              </p>
              <div className="divide-y divide-border-hairline">
                {savedParsers.map((parser) => (
                  <div
                    key={parser.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink-primary">{parser.name}</p>
                      <p className="font-mono text-ink-muted">
                        {parser.id} · v{parser.version} · {parser.defaultChannel ?? 'BANK_TRANSFER'}
                      </p>
                    </div>
                    {onRemoveCustomBankParser && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={readOnly}
                        onClick={() => onRemoveCustomBankParser(parser.id)}
                      >
                        {tx(language, 'Remove', 'हटाउनुहोस्')}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-secondary">
              {tx(
                language,
                'Uses native WebCrypto Ed25519 verification. Unknown publisher keys remain marked CUSTOM_UNVERIFIED.',
                'ब्राउजरको WebCrypto Ed25519 प्रयोग गर्छ। अपरिचित पब्लिसर कुञ्जी CUSTOM_UNVERIFIED मानिन्छ।'
              )}
            </p>
            <Button size="sm" variant="primary" onClick={handleVerifySignedPack}>
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Verify & Test Pack', 'प्याक जाँच र परीक्षण')}
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <TextareaField
              id="signed-pack-json"
              label={tx(language, 'Signed KOSH_PLUGIN_PACK Envelope JSON', 'हस्ताक्षरित प्लगइन प्याक JSON')}
              rows={8}
              value={signedPackText}
              onChange={(e) => setSignedPackText(e.target.value)}
              className="font-mono text-xs bg-surface-muted"
            />
            <TextareaField
              id="signed-pack-draft"
              label={tx(language, 'Sample Invoice Draft JSON', 'नमूना बीजक ड्राफ्ट JSON')}
              rows={8}
              value={sampleDraftText}
              onChange={(e) => setSampleDraftText(e.target.value)}
              className="font-mono text-xs bg-surface-muted"
            />
          </div>

          {packError && (
            <p className="p-2.5 bg-status-critical-soft border border-status-critical-border text-status-critical rounded text-xs">
              {packError}
            </p>
          )}

          {packResult && (
            <div className="p-3.5 border border-border-hairline rounded-md bg-surface-muted space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusLabel
                  tone={
                    packResult.trustTier === 'SIGNED_COMMUNITY'
                      ? 'positive'
                      : packResult.valid
                        ? 'caution'
                        : 'critical'
                  }
                >
                  {packResult.trustTier}
                </StatusLabel>
                <span className="font-mono text-ink-secondary">
                  {packResult.signatureStatus}
                </span>
                {packResult.valid && onInstallSignedPack && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={readOnly}
                    className="ml-auto"
                    onClick={() => onInstallSignedPack(packResult)}
                  >
                    {tx(language, 'Install to Workspace', 'स्थापना गर्नुहोस्')}
                  </Button>
                )}
              </div>
              {packUpgradeDiff && (
                <div className="p-2.5 rounded border border-border-hairline bg-surface-panel space-y-1">
                  <p className="font-mono text-ink-primary">
                    {packUpgradeDiff.kind} · v{packUpgradeDiff.nextVersion}
                    {packUpgradeDiff.previousVersion ? ` (from v${packUpgradeDiff.previousVersion})` : ''}
                    {packUpgradeDiff.ruleCountDelta !== 0
                      ? ` · rules ${packUpgradeDiff.ruleCountDelta > 0 ? `+${packUpgradeDiff.ruleCountDelta}` : packUpgradeDiff.ruleCountDelta}`
                      : ''}
                    {packUpgradeDiff.footerLineDelta !== 0
                      ? ` · footers ${packUpgradeDiff.footerLineDelta > 0 ? `+${packUpgradeDiff.footerLineDelta}` : packUpgradeDiff.footerLineDelta}`
                      : ''}
                  </p>
                  {packUpgradeDiff.warnings.map((w, i) => (
                    <p key={i} className="text-status-caution">
                      {w}
                    </p>
                  ))}
                </div>
              )}
              {packWorkerNote && (
                <p className="text-ink-secondary">{packWorkerNote}</p>
              )}
              {packRuleFindings.length > 0 && (
                <div className="divide-y divide-border-hairline pt-1">
                  {packRuleFindings.map((f, idx) => (
                    <div key={`${f.code}-${idx}`} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-ink-primary">{f.title}</p>
                        <p className="text-ink-secondary mt-0.5">{f.detail}</p>
                      </div>
                      <StatusLabel tone={f.severity === 'BLOCK' ? 'critical' : 'caution'} showIcon={false}>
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
    </section>
  );
};
