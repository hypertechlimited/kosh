import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  Printer,
  Puzzle,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { runCaAuditVerification, type CaAuditVerificationReport } from '../../core/auditPack';
import { tx } from '../../core/i18n';
import {
  executeEnabledReportExtensions,
  getEnabledPluginIds,
  getInstalledSignedPacks,
  getPluginCircuitHealth,
  getRegisteredPlugins,
  getSavedCustomBankParsers,
  getTrustedPublisherKeys,
  resetPluginCircuit,
  runPluginConformanceSuite,
} from '../../core/plugins/harness';
import type { VerifyPluginPackResult } from '../../core/plugins/signedPacks';
import type { CustomBankParserSpec, PluginSlot } from '../../core/plugins/types';
import type { OutboxItemKind } from '../../core/offlineOutbox';
import { isReadOnlyRole, StaffRole } from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, SelectField, StatusLabel, TextField, Tooltip } from '../ui';
import { PluginHealthStrip } from '../operations/PluginHealthStrip';
import { HybridErpWorkbenchSection } from './HybridErpWorkbenchSection';
import { SignedPackTesterSection } from './SignedPackTesterSection';

interface PlugHarnessPanelProps {
  state: KoshLedgerState;
  language: Language;
  activeStaffRole?: StaffRole | null;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void;
  onSaveCustomBankParser?: (spec: CustomBankParserSpec) => void;
  onRemoveCustomBankParser?: (parserId: string) => void;
  onInstallSignedPack?: (verified: VerifyPluginPackResult) => void;
  onRemoveSignedPack?: (packId: string) => void;
  onPinPublisherKey?: (input: { keyId: string; label: string; publicKeySpkiBase64: string }) => void;
  onRevokePublisherKey?: (keyId: string) => void;
  onOpenAuditReport?: () => void;
  onEnqueueOutbox?: (input: {
    idempotencyKey: string;
    kind: OutboxItemKind;
    label: string;
    targetUrl?: string;
    payload: unknown;
  }) => { enqueued: boolean; reason?: string };
}

const SLOT_LABELS: Record<PluginSlot, string> = {
  BANK_PARSER: 'Bank & Wallet Parser',
  INDUSTRY_PACK: 'Industry Pack',
  AUDIT_CHECK: 'Audit Verifier',
  PRINT_TEMPLATE: 'Print Output Hook',
  RULE_PACK: 'Statutory Rule Pack',
  INVOICE_VALIDATOR: 'Pre-Issue Validator',
  REPORT_EXTENSION: 'Report Extension',
  LABEL_TEMPLATE: 'Label Template',
  THERMAL_PRINT_TEMPLATE: 'Thermal Receipt',
  CONNECTOR_WEBHOOK: 'Webhook Connector',
  ERP_IMPORTER: 'ERP Importer',
};

const ALL_SLOTS = Object.keys(SLOT_LABELS) as PluginSlot[];

export const PlugHarnessPanel: React.FC<PlugHarnessPanelProps> = ({
  state,
  language,
  activeStaffRole,
  onTogglePlugin,
  onSaveCustomBankParser,
  onRemoveCustomBankParser,
  onInstallSignedPack,
  onRemoveSignedPack,
  onPinPublisherKey,
  onRevokePublisherKey,
  onOpenAuditReport,
  onEnqueueOutbox,
}) => {
  const readOnly = isReadOnlyRole(activeStaffRole);
  const plugins = useMemo(() => getRegisteredPlugins([], state.company), [state.company]);
  const enabledIds = useMemo(() => new Set(getEnabledPluginIds(state.company)), [state.company]);
  const savedParsers = useMemo(() => getSavedCustomBankParsers(state.company), [state.company]);
  const installedPacks = useMemo(() => getInstalledSignedPacks(state.company), [state.company]);
  const trustedKeys = useMemo(() => getTrustedPublisherKeys(state.company), [state.company]);
  const reportMetrics = useMemo(() => executeEnabledReportExtensions(state), [state]);

  const [query, setQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<'ALL' | PluginSlot>('ALL');
  const [circuitTick, setCircuitTick] = useState(0);
  const [auditReport, setAuditReport] = useState<CaAuditVerificationReport | null>(null);
  const [conformanceSummary, setConformanceSummary] = useState<{
    passed: boolean;
    checkedPlugins: number;
    sealedCoreVerified: boolean;
  } | null>(null);

  const filteredPlugins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plugins.filter((plug) => {
      if (slotFilter !== 'ALL' && plug.manifest.slot !== slotFilter) return false;
      if (!q) return true;
      return (
        plug.manifest.id.toLowerCase().includes(q) ||
        plug.manifest.name.toLowerCase().includes(q) ||
        plug.manifest.nameNe.toLowerCase().includes(q) ||
        plug.manifest.description.toLowerCase().includes(q) ||
        plug.manifest.capabilities.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [plugins, query, slotFilter]);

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

  void circuitTick;

  return (
    <div id="plug-harness-panel" className="space-y-6">
      <PluginHealthStrip
        language={language}
        registeredCount={plugins.length}
        enabledCount={enabledIds.size}
        signedCount={installedPacks.length}
        onResetCircuits={
          readOnly
            ? undefined
            : () => {
                resetPluginCircuit();
                setCircuitTick((t) => t + 1);
              }
        }
      />

      {/* 1. Sealed Core + Plug Slot Registry */}
      <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Puzzle className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Extensions & Hybrid ERP Plugs', 'एक्सटेन्सन र हाइब्रिड ERP प्लग')}
            </h3>
            <Tooltip
              label={tx(language, 'Plugin isolation details', 'प्लगइन सुरक्षा जानकारी')}
              text={tx(
                language,
                'Sandboxed slots extend parsers, labels, thermal receipts, webhooks, and validators without mutating IRD sequences or Dr = Cr ledger invariants.',
                'स्यान्डबक्स प्लगहरूले बिल क्रम वा दोहोरो प्रविष्टि नियम नखल्बल्याई प्रणाली विस्तार गर्छन्।'
              )}
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            <Lock className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
            <span>{tx(language, 'Sealed Double-Entry Core', 'सुरक्षित दोहोरो प्रविष्टि कोर')}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {enabledIds.size}/{plugins.length} {tx(language, 'Active', 'सक्रिय')}
            </span>
          </div>
        </div>

        {/* Adaptive Search & Slot Filters */}
        <div className="px-5 py-3 border-b border-border-hairline bg-surface-muted/40 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-3.5 pointer-events-none" aria-hidden="true" />
            <TextField
              id="harness-plugin-search"
              label={tx(language, 'Search plugins', 'प्लगइन खोज्नुहोस्')}
              hideLabel
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx(language, 'Search plugins...', 'प्लगइन खोज्नुहोस्...')}
              className="pl-9"
            />
          </div>
          <SelectField
            id="harness-slot-filter"
            label={tx(language, 'Slot', 'स्लट')}
            hideLabel
            value={slotFilter}
            onChange={(e) => setSlotFilter(e.target.value as 'ALL' | PluginSlot)}
          >
            <option value="ALL">{tx(language, 'All Slots', 'सबै स्लट')}</option>
            {ALL_SLOTS.map((slot) => (
              <option key={slot} value={slot}>
                {SLOT_LABELS[slot]}
              </option>
            ))}
          </SelectField>
        </div>

        {filteredPlugins.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs font-medium text-ink-secondary">
              {tx(language, 'No plugins match your filter.', 'कुनै प्लगइन भेटिएन।')}
            </p>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => {
                setQuery('');
                setSlotFilter('ALL');
              }}
            >
              {tx(language, 'Clear Filters', 'फिल्टर हटाउनुहोस्')}
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border-hairline">
            {filteredPlugins.map((plug) => {
              const active = enabledIds.has(plug.manifest.id);
              const health = getPluginCircuitHealth(plug.manifest.id);
              const tripped = health.state !== 'CLOSED' || health.consecutiveFailures > 0;
              return (
                <div
                  key={plug.manifest.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {language === 'ne' ? plug.manifest.nameNe : plug.manifest.name}
                      </span>
                      <StatusLabel
                        tone={health.state === 'OPEN' ? 'critical' : active ? 'positive' : 'neutral'}
                        showIcon={false}
                      >
                        {health.state === 'OPEN'
                          ? tx(language, 'Circuit Open', 'सर्किट बन्द')
                          : active
                            ? tx(language, 'Enabled', 'सक्रिय')
                            : tx(language, 'Off', 'बन्द')}
                      </StatusLabel>
                      {plug.trustTier && plug.trustTier !== 'VERIFIED_BUILTIN' ? (
                        <StatusLabel
                          tone={plug.trustTier === 'SIGNED_COMMUNITY' ? 'positive' : 'caution'}
                          showIcon={false}
                        >
                          {plug.trustTier}
                        </StatusLabel>
                      ) : null}
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {language === 'ne' ? plug.manifest.descriptionNe : plug.manifest.description}
                    </p>
                    <p className="text-xs text-ink-muted font-mono break-words">
                      {SLOT_LABELS[plug.manifest.slot]} · v{plug.manifest.version} ·{' '}
                      {plug.manifest.capabilities.join(' · ')}
                    </p>
                    {tripped ? (
                      <p className="text-xs text-status-caution font-mono">
                        {health.state} · {health.totalFailures} fault(s)
                        {health.lastError ? ` · ${health.lastError.slice(0, 72)}` : ''}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {tripped && !readOnly ? (
                      <Button
                        size="sm"
                        variant="subtle"
                        onClick={() => {
                          resetPluginCircuit(plug.manifest.id);
                          setCircuitTick((t) => t + 1);
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Reset Circuit', 'रिसेट')}
                      </Button>
                    ) : null}
                    {onTogglePlugin && (
                      <Button
                        size="sm"
                        variant={active ? 'secondary' : 'primary'}
                        disabled={readOnly}
                        onClick={() => onTogglePlugin(plug.manifest.id, !active)}
                        className="whitespace-nowrap"
                      >
                        {active
                          ? tx(language, 'Disable Plug', 'प्लग बन्द गर्नुहोस्')
                          : tx(language, 'Enable Plug', 'प्लग सक्रिय गर्नुहोस्')}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Read-Only Report Extension KPIs */}
      {reportMetrics.length > 0 && (
        <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-border-hairline flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink-secondary">
              {tx(language, 'Extension Management Ratios (Read-Only)', 'एक्सटेन्सन व्यवस्थापन अनुपात (हेर्ने मात्र)')}
            </h3>
            <span className="font-mono text-xs text-ink-muted">
              plug-management-ratios
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-hairline">
            {reportMetrics.map((metric) => (
              <div key={`${metric.pluginId}-${metric.id}`} className="px-5 py-4 space-y-1">
                <p className="text-xs text-ink-muted">{metric.label}</p>
                <p
                  className={`text-lg font-semibold font-mono tabular-nums ${
                    metric.tone === 'positive'
                      ? 'text-status-positive'
                      : metric.tone === 'caution'
                        ? 'text-status-caution'
                        : 'text-ink-primary'
                  }`}
                >
                  {metric.formattedValue}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. CA / IRD Statutory Self-Audit & Plug Conformance Runner */}
      <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-primary">
                {tx(
                  language,
                  'CA / IRD Self-Audit Tie-Out & Plug Conformance Pack',
                  'CA / IRD स्व-अडिट मिलान र प्लग परीक्षण'
                )}
              </h3>
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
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
                <Printer className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-border-hairline">
              <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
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
                <span className="tabular-nums">
                  {auditReport.metrics.invoiceCount} Invoices · {auditReport.metrics.journalEntryCount}{' '}
                  Vouchers · {auditReport.metrics.auditLogCount} Audit Links
                </span>
              </div>
              {conformanceSummary && (
                <span className="font-mono text-ink-secondary">
                  {conformanceSummary.checkedPlugins} Plugs Tested · Sealed Core:{' '}
                  {conformanceSummary.sealedCoreVerified ? 'Intact' : 'Alert'}
                </span>
              )}
            </div>

            <div className="divide-y divide-border-hairline">
              {auditReport.checks.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-primary">{item.title}</p>
                    <p className="text-ink-secondary mt-0.5">{item.detail}</p>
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
                    <p className="font-medium text-ink-primary">
                      {pf.title}{' '}
                      <span className="font-mono text-ink-muted">({pf.pluginId})</span>
                    </p>
                    <p className="text-ink-secondary mt-0.5">{pf.detail}</p>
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
          <div className="px-5 py-6 text-xs text-ink-muted">
            {tx(
              language,
              'Click "Run Full CA Verification" to test every subledger tie-out, bill sequence continuity, and active plugin invariants.',
              'सबै उप-खाता मिलान, बिल क्रम र सक्रिय प्लग जाँच गर्न माथिको बटन थिच्नुहोस्।'
            )}
          </div>
        )}
      </section>

      {/* 4. Hybrid ERP Interactive Workbench */}
      <HybridErpWorkbenchSection
        state={state}
        language={language}
        readOnly={readOnly}
        onEnqueueOutbox={onEnqueueOutbox}
      />

      {/* 5. Extracted Sandboxed Extension & Signed Pack Tester */}
      <SignedPackTesterSection
        language={language}
        readOnly={readOnly}
        savedParsers={savedParsers}
        installedPacks={installedPacks}
        trustedKeys={trustedKeys}
        onSaveCustomBankParser={onSaveCustomBankParser}
        onRemoveCustomBankParser={onRemoveCustomBankParser}
        onInstallSignedPack={onInstallSignedPack}
        onRemoveSignedPack={onRemoveSignedPack}
        onPinPublisherKey={onPinPublisherKey}
        onRevokePublisherKey={onRevokePublisherKey}
      />
    </div>
  );
};
