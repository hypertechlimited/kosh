import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  Lock,
  Play,
  Printer,
  Puzzle,
  ShieldCheck,
} from 'lucide-react';
import { runCaAuditVerification, type CaAuditVerificationReport } from '../../core/auditPack';
import { tx } from '../../core/i18n';
import {
  getEnabledPluginIds,
  getRegisteredPlugins,
  getSavedCustomBankParsers,
  runPluginConformanceSuite,
} from '../../core/plugins/harness';
import type { CustomBankParserSpec, ParsedBankLineCandidate, PluginSlot } from '../../core/plugins/types';
import {
  runSandboxedBankParserSpec,
  validateCustomBankParserSpec,
} from '../../core/plugins/workerSandbox';
import { isReadOnlyRole, StaffRole } from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, DataTable, StatusLabel, type DataTableColumn } from '../ui';

interface PlugHarnessPanelProps {
  state: KoshLedgerState;
  language: Language;
  activeStaffRole?: StaffRole | null;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void;
  onSaveCustomBankParser?: (spec: CustomBankParserSpec) => void;
  onRemoveCustomBankParser?: (parserId: string) => void;
  onOpenAuditReport?: () => void;
}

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

function slotLabel(slot: PluginSlot, language: Language): string {
  switch (slot) {
    case 'BANK_PARSER':
      return tx(language, 'Bank & Wallet Parser', 'बैंक र वालेट पार्सर');
    case 'INDUSTRY_PACK':
      return tx(language, 'Industry Pack', 'व्यवसाय प्याक');
    case 'AUDIT_CHECK':
      return tx(language, 'Audit Verifier', 'अडिट जाँचक');
    case 'PRINT_TEMPLATE':
      return tx(language, 'Print Output Hook', 'प्रिन्ट टेम्प्लेट');
    case 'RULE_PACK':
      return tx(language, 'Statutory Rule Pack', 'कर नियम प्याक');
  }
}

export const PlugHarnessPanel: React.FC<PlugHarnessPanelProps> = ({
  state,
  language,
  activeStaffRole,
  onTogglePlugin,
  onSaveCustomBankParser,
  onRemoveCustomBankParser,
  onOpenAuditReport,
}) => {
  const readOnly = isReadOnlyRole(activeStaffRole);
  const plugins = useMemo(() => getRegisteredPlugins(), []);
  const enabledIds = useMemo(() => new Set(getEnabledPluginIds(state.company)), [state.company]);
  const savedParsers = useMemo(() => getSavedCustomBankParsers(state.company), [state.company]);

  const [auditReport, setAuditReport] = useState<CaAuditVerificationReport | null>(null);
  const [conformanceSummary, setConformanceSummary] = useState<{
    passed: boolean;
    checkedPlugins: number;
    sealedCoreVerified: boolean;
  } | null>(null);

  const [customSpecText, setCustomSpecText] = useState(DEFAULT_CUSTOM_PLUG_JSON);
  const [sampleCsvText, setSampleCsvText] = useState(SAMPLE_BANK_CSV);
  const [sandboxStatus, setSandboxStatus] = useState<string>('');
  const [sandboxError, setSandboxError] = useState<string>('');
  const [sandboxRows, setSandboxRows] = useState<ParsedBankLineCandidate[]>([]);
  const [validatedSpec, setValidatedSpec] = useState<CustomBankParserSpec | null>(null);

  const handleRunCaAudit = () => {
    const report = runCaAuditVerification(state);
    const conf = runPluginConformanceSuite(state);
    setAuditReport(report);
    setConformanceSummary({
      passed: conf.passed,
      checkedPlugins: conf.checkedPlugins,
      sealedCoreVerified: conf.sealedCoreVerified,
    });
  };

  const handleDownloadCaReport = () => {
    if (!auditReport) return;
    const blob = new Blob([JSON.stringify(auditReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-ca-audit-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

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

  const sandboxColumns: DataTableColumn<ParsedBankLineCandidate>[] = [
    {
      key: 'date',
      header: tx(language, 'Date', 'मिति'),
      cell: (r) => <span className="font-mono text-slate-700 dark:text-slate-300">{r.dateAd}</span>,
    },
    {
      key: 'ref',
      header: tx(language, 'Ref / PRN', 'रेफ नं'),
      primary: true,
      cell: (r) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{r.referenceId}</span>,
    },
    {
      key: 'desc',
      header: tx(language, 'Particulars', 'विवरण'),
      cell: (r) => <span className="text-slate-700 dark:text-slate-300">{r.description}</span>,
    },
    {
      key: 'credit',
      header: tx(language, 'Credit (NPR)', 'जम्मा'),
      align: 'right',
      numeric: true,
      cell: (r) => <span className="font-mono text-emerald-700 dark:text-emerald-400">{r.creditAmount.toFixed(2)}</span>,
    },
    {
      key: 'debit',
      header: tx(language, 'Debit (NPR)', 'खर्च'),
      align: 'right',
      numeric: true,
      cell: (r) => <span className="font-mono text-slate-700 dark:text-slate-300">{r.debitAmount.toFixed(2)}</span>,
    },
  ];

  return (
    <div id="plug-harness-panel" className="space-y-6">
      {/* 1. Sealed Core + Plug Slot Registry */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Puzzle className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  'Extensions & Bank Parsers',
                  'एक्सटेन्सन र बैंक पार्सर'
                )}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              {tx(
                language,
                'Extend bank parsers, vertical audits, and print footers without risking IRD billing sequences, SHA-256 audit chains, or Dr = Cr ledger invariants.',
                'बिल नम्बर, SHA-256 अडिट चेन वा दोहोरो प्रविष्टि नियम नखल्बल्याई बैंक पार्सर, अडिट जाँच र प्रिन्ट फुटर थप्नुहोस्।'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>{tx(language, 'Sealed Double-Entry Core', 'सुरक्षित दोहोरो प्रविष्टि कोर')}</span>
            <span aria-hidden="true">·</span>
            <span>
              {enabledIds.size}/{plugins.length} {tx(language, 'Active', 'सक्रिय')}
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {plugins.map((plug) => {
            const active = enabledIds.has(plug.manifest.id);
            return (
              <div
                key={plug.manifest.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'ne' ? plug.manifest.nameNe : plug.manifest.name}
                    </span>
                    <StatusLabel tone={active ? 'positive' : 'neutral'} showIcon={false}>
                      {active ? tx(language, 'Enabled', 'सक्रिय') : tx(language, 'Off', 'बन्द')}
                    </StatusLabel>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {language === 'ne' ? plug.manifest.descriptionNe : plug.manifest.description}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {slotLabel(plug.manifest.slot, language)} · v{plug.manifest.version} ·{' '}
                    {plug.manifest.capabilities.join(' · ')}
                  </p>
                </div>

                {onTogglePlugin && (
                  <Button
                    size="sm"
                    variant={active ? 'secondary' : 'primary'}
                    disabled={readOnly}
                    onClick={() => onTogglePlugin(plug.manifest.id, !active)}
                    className="shrink-0 whitespace-nowrap"
                  >
                    {active
                      ? tx(language, 'Disable Plug', 'प्लग बन्द गर्नुहोस्')
                      : tx(language, 'Enable Plug', 'प्लग सक्रिय गर्नुहोस्')}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. CA / IRD Statutory Self-Audit & Plug Conformance Runner */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  'CA / IRD Self-Audit Tie-Out & Plug Conformance Pack',
                  'CA / IRD स्व-अडिट मिलान र प्लग परीक्षण'
                )}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Verifies Trial Balance, AR/AP/Inventory GL 1300 tie-outs, GL 2100/2110/2120 tax controls, bill sequence continuity, and sealed core invariants.',
                'सन्तुलन परीक्षण, AR/AP/मौज्दात GL 1300, कर खाता GL 2100/2110/2120 र बिल नम्बर क्रम जाँच गर्छ।'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={handleRunCaAudit}>
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Run Full CA Verification', 'पूर्ण CA जाँच चलाउनुहोस्')}
            </Button>
            {onOpenAuditReport && (
              <Button size="sm" variant="secondary" onClick={onOpenAuditReport}>
                <Printer className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                {tx(language, 'Printable CA Report', 'प्रिन्ट योग्य CA रिपोर्ट')}
              </Button>
            )}
            {auditReport && (
              <Button size="sm" variant="secondary" onClick={handleDownloadCaReport}>
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Export Audit JSON', 'अडिट JSON डाउनलोड')}
              </Button>
            )}
          </div>
        </div>

        {auditReport ? (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                <StatusLabel
                  tone={
                    auditReport.overallStatus === 'VERIFIED'
                      ? 'positive'
                      : auditReport.overallStatus === 'ATTENTION'
                        ? 'caution'
                        : 'critical'
                  }
                >
                  {auditReport.overallStatus}
                </StatusLabel>
                <span>
                  {auditReport.metrics.invoiceCount} Invoices · {auditReport.metrics.journalEntryCount}{' '}
                  Vouchers · {auditReport.metrics.auditLogCount} Audit Links
                </span>
              </div>
              {conformanceSummary && (
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {conformanceSummary.checkedPlugins} Plugs Tested · Sealed Core:{' '}
                  {conformanceSummary.sealedCoreVerified ? 'Intact' : 'Alert'}
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditReport.checks.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{item.title}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{item.detail}</p>
                  </div>
                  <StatusLabel
                    tone={
                      item.status === 'PASS'
                        ? 'positive'
                        : item.status === 'WARN'
                          ? 'caution'
                          : 'critical'
                    }
                    showIcon={false}
                  >
                    {item.status}
                  </StatusLabel>
                </div>
              ))}
              {auditReport.pluginFindings.map((pf, idx) => (
                <div
                  key={`${pf.pluginId}-${pf.code}-${idx}`}
                  className="py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {pf.title}{' '}
                      <span className="font-mono text-slate-500 dark:text-slate-400">({pf.pluginId})</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{pf.detail}</p>
                  </div>
                  <StatusLabel
                    tone={
                      pf.severity === 'PASS'
                        ? 'positive'
                        : pf.severity === 'WARN'
                          ? 'caution'
                          : 'critical'
                    }
                    showIcon={false}
                  >
                    {pf.severity}
                  </StatusLabel>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
            {tx(
              language,
              'Click "Run Full CA Verification" to test every subledger tie-out, bill sequence continuity, and active plugin invariants.',
              'सबै उप-खाता मिलान, बिल क्रम र सक्रिय प्लग जाँच गर्न माथिको बटन थिच्नुहोस्।'
            )}
          </div>
        )}
      </section>

      {/* 3. Sandboxed Custom Bank Parser Manifest Tester */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  'Sandboxed Bank Parser Manifest Tester (Web Worker)',
                  'स्यान्डबक्स बैंक पार्सर परीक्षण (Web Worker)'
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  language,
                  'Test declarative JSON bank CSV adapters in an isolated Web Worker with zero DOM or database access.',
                  'ब्राउजर DOM वा डेटाबेसमा पहुँच नदिई सुरक्षित Web Worker मा बैंक CSV एड्याप्टर परीक्षण गर्नुहोस्।'
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleRunSandboxTest}>
              <Play className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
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
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div>
              <label htmlFor="custom-plug-json" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Declarative Plug Manifest JSON', 'प्लग म्यानिफेस्ट JSON')}
              </label>
              <textarea
                id="custom-plug-json"
                rows={8}
                value={customSpecText}
                onChange={(e) => setCustomSpecText(e.target.value)}
                className="w-full p-2.5 font-mono text-xs bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="custom-plug-csv" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Sample Bank Statement CSV', 'नमूना बैंक स्टेटमेन्ट CSV')}
              </label>
              <textarea
                id="custom-plug-csv"
                rows={8}
                value={sampleCsvText}
                onChange={(e) => setSampleCsvText(e.target.value)}
                className="w-full p-2.5 font-mono text-xs bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          {sandboxError && (
            <p className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded text-xs">
              {sandboxError}
            </p>
          )}
          {sandboxStatus && (
            <p className="p-2.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded text-xs">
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
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Saved Custom Bank Parsers', 'सुरक्षित कस्टम बैंक पार्सरहरू')}
              </p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {savedParsers.map((parser) => (
                  <div
                    key={parser.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{parser.name}</p>
                      <p className="font-mono text-slate-500 dark:text-slate-400">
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
      </section>
    </div>
  );
};
