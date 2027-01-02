import { computeTrialBalance } from '../doubleEntry';
import type { KoshLedgerState } from '../types';
import {
  defaultPluginCircuitBreaker,
  MAX_FINDINGS_PER_PLUGIN,
  MAX_REPORT_METRICS_PER_PLUGIN,
  measureNowMs,
  scopeProjectionForCapabilities,
  type PluginCircuitSnapshot,
} from './sandboxRuntime';
import {
  ALLOWED_PLUGIN_CAPABILITIES,
  type ErpImportPreview,
  type KoshPluginDefinition,
  type LabelSpec,
  type LabelSpecInput,
  type ParsedBankLineCandidate,
  type PluginAuditFinding,
  type PluginReadSnapshot,
  type PluginReportMetric,
  type PreIssueDraft,
  type PreIssueFinding,
  type ThermalReceiptInput,
  type ThermalReceiptLine,
  type WebhookEnvelope,
  type WebhookEnvelopeInput,
} from './types';
import {
  buildPluginAuditProjection,
  buildPluginReadSnapshot,
  getEnabledPluginIds,
  getRegisteredPlugins,
  sanitizePrintFooterLine,
} from './harness';
import { MAX_PRINT_FOOTER_LINES } from './types';

export function getPluginCircuitHealth(pluginId: string): PluginCircuitSnapshot {
  return defaultPluginCircuitBreaker.getSnapshot(pluginId);
}

export function resetPluginCircuit(pluginId?: string): void {
  defaultPluginCircuitBreaker.reset(pluginId);
}

export function getPluginRuntimeTelemetry(): {
  totalExecutions: number;
  totalFailures: number;
  slowPlugins: number;
  trippedCircuits: number;
  maxDurationMs: number;
  plugins: PluginCircuitSnapshot[];
} {
  const plugins = defaultPluginCircuitBreaker.getAllSnapshots();
  let totalExecutions = 0;
  let totalFailures = 0;
  let slowPlugins = 0;
  let trippedCircuits = 0;
  let maxDurationMs = 0;
  for (const p of plugins) {
    totalExecutions += p.totalExecutions;
    totalFailures += p.totalFailures;
    if (p.slowExecutions > 0) slowPlugins += 1;
    if (p.state !== 'CLOSED') trippedCircuits += 1;
    if (p.maxDurationMs > maxDurationMs) maxDurationMs = p.maxDurationMs;
  }
  return { totalExecutions, totalFailures, slowPlugins, trippedCircuits, maxDurationMs, plugins };
}

/**
 * Fault-isolated execution of all enabled audit plugs in deterministic manifest-id order.
 * Plugins receive only redacted, frozen projections — never raw state or secrets.
 */
export function executeEnabledAuditPlugs(
  state: Readonly<KoshLedgerState>,
  extraPlugins: readonly KoshPluginDefinition[] = []
): PluginAuditFinding[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  const snapshot = buildPluginReadSnapshot(state);
  const baseProjection = buildPluginAuditProjection(state);
  const registry = getRegisteredPlugins(extraPlugins, state.company);
  const findings: PluginAuditFinding[] = [];

  for (const plug of registry) {
    const id = plug.manifest.id;
    if (!enabledSet.has(id)) continue;
    if (!plug.manifest.capabilities.includes('verify:audit') || !plug.runAuditCheck) continue;
    if (!defaultPluginCircuitBreaker.canExecute(id)) {
      findings.push({
        pluginId: id,
        code: 'PLUG-CIRCUIT-OPEN',
        severity: 'WARN',
        title: `Circuit open for ${plug.manifest.name}`,
        detail: 'Temporarily bypassed after repeated faults. Reset in Plugin Catalog.',
      });
      continue;
    }
    const scoped = scopeProjectionForCapabilities(baseProjection, plug.manifest.capabilities);
    const t0 = measureNowMs();
    try {
      const items = plug.runAuditCheck(snapshot, scoped).slice(0, MAX_FINDINGS_PER_PLUGIN);
      defaultPluginCircuitBreaker.recordSuccess(id, measureNowMs() - t0);
      for (const item of items) findings.push({ pluginId: id, ...item });
    } catch (err) {
      defaultPluginCircuitBreaker.recordFailure(id, err, measureNowMs() - t0);
      findings.push({
        pluginId: id,
        code: 'PLUG-ISOLATED-ERR',
        severity: 'WARN',
        title: `Isolated plugin fault in ${plug.manifest.name}`,
        detail: err instanceof Error ? err.message : 'Unexpected plugin runtime error.',
      });
    }
  }
  return findings;
}

export function executeEnabledBankParserPlug(
  state: Readonly<KoshLedgerState>,
  pluginId: string,
  csvText: string,
  extraPlugins: readonly KoshPluginDefinition[] = []
): ParsedBankLineCandidate[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  if (!enabledSet.has(pluginId)) {
    throw new Error(`Bank parser plug "${pluginId}" is not enabled.`);
  }
  const plug = getRegisteredPlugins(extraPlugins, state.company).find((p) => p.manifest.id === pluginId);
  if (!plug || !plug.manifest.capabilities.includes('parse:bank-statement') || !plug.parseBankCsv) {
    throw new Error(`Plugin "${pluginId}" does not hold parse:bank-statement capability.`);
  }
  if (!defaultPluginCircuitBreaker.canExecute(pluginId)) return [];
  const t0 = measureNowMs();
  try {
    const rows = plug.parseBankCsv(csvText);
    defaultPluginCircuitBreaker.recordSuccess(pluginId, measureNowMs() - t0);
    return rows;
  } catch (err) {
    defaultPluginCircuitBreaker.recordFailure(pluginId, err, measureNowMs() - t0);
    return [];
  }
}

export function getEnabledPrintFooterLines(
  state: Readonly<KoshLedgerState>,
  extraPlugins: readonly KoshPluginDefinition[] = []
): string[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  const snapshot = buildPluginReadSnapshot(state);
  const registry = getRegisteredPlugins(extraPlugins, state.company);
  const lines: string[] = [];
  for (const plug of registry) {
    const id = plug.manifest.id;
    if (!enabledSet.has(id)) continue;
    if (!plug.manifest.capabilities.includes('render:print-footer') || !plug.getPrintFooterLines) continue;
    if (!defaultPluginCircuitBreaker.canExecute(id)) continue;
    const t0 = measureNowMs();
    try {
      const rawLines = plug.getPrintFooterLines(snapshot);
      defaultPluginCircuitBreaker.recordSuccess(id, measureNowMs() - t0);
      for (const raw of rawLines) {
        const clean = sanitizePrintFooterLine(raw);
        if (clean && lines.length < MAX_PRINT_FOOTER_LINES) {
          lines.push(clean);
        }
      }
    } catch (err) {
      defaultPluginCircuitBreaker.recordFailure(id, err, measureNowMs() - t0);
    }
  }
  return lines;
}

/**
 * Runs all enabled INVOICE_VALIDATOR plugs holding `verify:pre-issue` capability
 * against a redacted invoice draft. Thrown errors are isolated as WARN findings and trip the circuit breaker.
 */
export function runPreIssueValidators(
  state: Readonly<KoshLedgerState>,
  draft: PreIssueDraft,
  extraPlugins: readonly KoshPluginDefinition[] = []
): PreIssueFinding[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  const snapshot = buildPluginReadSnapshot(state);
  const frozenDraft = Object.freeze({ ...draft });
  const registry = getRegisteredPlugins(extraPlugins, state.company);
  const findings: PreIssueFinding[] = [];

  for (const plug of registry) {
    const id = plug.manifest.id;
    if (!enabledSet.has(id)) continue;
    if (!plug.manifest.capabilities.includes('verify:pre-issue') || !plug.validateInvoiceDraft) continue;
    if (!defaultPluginCircuitBreaker.canExecute(id)) {
      findings.push({
        pluginId: id,
        code: 'PLUG-CIRCUIT-OPEN',
        severity: 'WARN',
        title: `Circuit open for ${plug.manifest.name}`,
        detail: 'Validator temporarily bypassed after repeated faults. Reset in Plugin Catalog.',
      });
      continue;
    }
    const t0 = measureNowMs();
    try {
      const items = plug.validateInvoiceDraft(snapshot, frozenDraft).slice(0, MAX_FINDINGS_PER_PLUGIN);
      defaultPluginCircuitBreaker.recordSuccess(id, measureNowMs() - t0);
      for (const item of items) findings.push({ pluginId: id, ...item });
    } catch (err) {
      defaultPluginCircuitBreaker.recordFailure(id, err, measureNowMs() - t0);
      findings.push({
        pluginId: id,
        code: 'PRE-ISOLATED-ERR',
        severity: 'WARN',
        title: `Isolated validator fault in ${plug.manifest.name}`,
        detail: err instanceof Error ? err.message : 'Unexpected validator error.',
      });
    }
  }
  return findings;
}

/**
 * Executes enabled REPORT_EXTENSION plugs holding `read:gl-summary` capability
 * against the frozen, secret-free audit projection.
 */
export function executeEnabledReportExtensions(
  state: Readonly<KoshLedgerState>,
  extraPlugins: readonly KoshPluginDefinition[] = []
): PluginReportMetric[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  const snapshot = buildPluginReadSnapshot(state);
  const projection = buildPluginAuditProjection(state);
  const registry = getRegisteredPlugins(extraPlugins, state.company);
  const metrics: PluginReportMetric[] = [];

  for (const plug of registry) {
    const id = plug.manifest.id;
    if (!enabledSet.has(id)) continue;
    if (!plug.manifest.capabilities.includes('read:gl-summary') || !plug.computeReportMetrics) continue;
    if (!defaultPluginCircuitBreaker.canExecute(id)) continue;
    const scoped = scopeProjectionForCapabilities(projection, plug.manifest.capabilities);
    const t0 = measureNowMs();
    try {
      const items = plug.computeReportMetrics(snapshot, scoped).slice(0, MAX_REPORT_METRICS_PER_PLUGIN);
      defaultPluginCircuitBreaker.recordSuccess(id, measureNowMs() - t0);
      for (const item of items) metrics.push({ pluginId: id, ...item });
    } catch (err) {
      defaultPluginCircuitBreaker.recordFailure(id, err, measureNowMs() - t0);
    }
  }
  return metrics;
}

export function runPluginConformanceSuite(
  state: Readonly<KoshLedgerState>,
  extraPlugins: readonly KoshPluginDefinition[] = []
): {
  passed: boolean;
  checkedPlugins: number;
  findings: PluginAuditFinding[];
  sealedCoreVerified: boolean;
} {
  const tbBefore = computeTrialBalance(state.accounts, state.journalEntries);
  const snapshot: PluginReadSnapshot = buildPluginReadSnapshot(state);
  const projection = buildPluginAuditProjection(state);
  const registry = getRegisteredPlugins(extraPlugins, state.company);
  const findings: PluginAuditFinding[] = [];

  for (const plug of registry) {
    const unknownCap = plug.manifest.capabilities.find((c) => !ALLOWED_PLUGIN_CAPABILITIES.includes(c));
    if (unknownCap) {
      findings.push({
        pluginId: plug.manifest.id,
        code: 'CAP-REJECTED',
        severity: 'FAIL',
        title: `Disallowed capability "${unknownCap}"`,
        detail: 'Plugin rejected by sealed core capability guard.',
      });
      continue;
    }
    if (plug.runAuditCheck) {
      try {
        const res = plug.runAuditCheck(snapshot, projection);
        res.forEach((f) => findings.push({ pluginId: plug.manifest.id, ...f }));
      } catch (err) {
        findings.push({
          pluginId: plug.manifest.id,
          code: 'CONFORMANCE-ERR',
          severity: 'FAIL',
          title: `Plugin "${plug.manifest.id}" threw during conformance`,
          detail: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }
  }

  const tbAfter = computeTrialBalance(state.accounts, state.journalEntries);
  const sealedCoreVerified =
    tbBefore.isBalanced &&
    tbAfter.isBalanced &&
    tbBefore.totalDebit === tbAfter.totalDebit &&
    !('cbmsToken' in snapshot) &&
    !('cbmsToken' in projection) &&
    Object.isFrozen(snapshot) &&
    Object.isFrozen(projection);

  const hasFail = findings.some((f) => f.severity === 'FAIL');
  return {
    passed: sealedCoreVerified && !hasFail,
    checkedPlugins: registry.length,
    findings,
    sealedCoreVerified,
  };
}

export function renderLabelFromPlugin(
  state: Readonly<KoshLedgerState>,
  input: LabelSpecInput,
  pluginId = 'plug-thermal-label-50x25'
): LabelSpec | null {
  const plug = getRegisteredPlugins([], state.company).find((p) => p.manifest.id === pluginId);
  if (!plug || !plug.manifest.capabilities.includes('render:label') || !plug.renderLabelSpec) {
    return null;
  }
  return plug.renderLabelSpec(buildPluginReadSnapshot(state), input);
}

export function renderThermalReceiptFromPlugin(
  state: Readonly<KoshLedgerState>,
  input: ThermalReceiptInput,
  pluginId = 'plug-thermal-receipt-80mm'
): ThermalReceiptLine[] {
  const plug = getRegisteredPlugins([], state.company).find((p) => p.manifest.id === pluginId);
  if (!plug || !plug.manifest.capabilities.includes('render:thermal-receipt') || !plug.renderThermalReceipt) {
    return [];
  }
  return plug.renderThermalReceipt(buildPluginReadSnapshot(state), input);
}

export function buildWebhookFromPlugin(
  state: Readonly<KoshLedgerState>,
  input: WebhookEnvelopeInput,
  pluginId = 'plug-webhook-erp-connector'
): WebhookEnvelope {
  const plug = getRegisteredPlugins([], state.company).find((p) => p.manifest.id === pluginId);
  if (!plug || !plug.manifest.capabilities.includes('dispatch:webhook') || !plug.buildWebhookEnvelope) {
    throw new Error(`Webhook plugin "${pluginId}" is unavailable.`);
  }
  return plug.buildWebhookEnvelope(buildPluginReadSnapshot(state), input);
}

export function previewErpImportFromPlugin(
  state: Readonly<KoshLedgerState>,
  rawText: string,
  pluginId = 'plug-erp-canonical-importer'
): ErpImportPreview {
  const plug = getRegisteredPlugins([], state.company).find((p) => p.manifest.id === pluginId);
  if (!plug || !plug.manifest.capabilities.includes('import:erp-data') || !plug.parseErpImport) {
    return { format: 'UNKNOWN', validCount: 0, rejectedCount: 0, records: [], errors: ['ERP importer plugin unavailable.'] };
  }
  return plug.parseErpImport(rawText);
}
