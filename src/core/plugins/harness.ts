import { adToBs } from '../bikramSambat';
import { computeTrialBalance } from '../doubleEntry';
import { appendAuditLog } from '../ird/auditAndSeq';
import { getGodownList } from '../ird/inventoryOps';
import type { CompanyProfile, KoshLedgerState } from '../types';
import { BUILT_IN_KOSH_PLUGINS } from './builtInPlugs';
import {
  ALLOWED_PLUGIN_CAPABILITIES,
  type KoshPluginDefinition,
  type ParsedBankLineCandidate,
  type PluginAuditFinding,
  type PluginReadSnapshot,
} from './types';

export const DEFAULT_ENABLED_PLUGIN_IDS: readonly string[] = [
  'plug-nepal-qr-settlements',
  'plug-wholesale-godown-audit',
  'plug-fy2083-salary-guard',
];

export function getRegisteredPlugins(
  extraPlugins: readonly KoshPluginDefinition[] = []
): KoshPluginDefinition[] {
  return [...BUILT_IN_KOSH_PLUGINS, ...extraPlugins];
}

export function getEnabledPluginIds(company: CompanyProfile): string[] {
  if (Array.isArray(company.enabledPluginIds)) {
    return company.enabledPluginIds;
  }
  return [...DEFAULT_ENABLED_PLUGIN_IDS];
}

export function buildPluginReadSnapshot(state: Readonly<KoshLedgerState>): PluginReadSnapshot {
  const activeDateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);
  return Object.freeze({
    legalName: state.company.legalName,
    panVatNo: state.company.panVatNo,
    fiscalYear: state.company.fiscalYear,
    activeDateAd,
    isVatRegistered: state.company.isVatRegistered !== false,
    businessMode: state.company.businessMode ?? 'ALL',
    invoiceCount: state.invoices.length,
    partyCount: state.parties.length,
    inventoryCount: state.inventory.length,
    godownCount: getGodownList(state).length,
  });
}

export function togglePluginInLedger(
  state: KoshLedgerState,
  pluginId: string,
  enabled: boolean,
  actor = state.company.operatorName
): KoshLedgerState {
  const plug = BUILT_IN_KOSH_PLUGINS.find((p) => p.manifest.id === pluginId);
  if (!plug) {
    throw new Error(`Unknown plugin "${pluginId}".`);
  }
  for (const cap of plug.manifest.capabilities) {
    if (!ALLOWED_PLUGIN_CAPABILITIES.includes(cap)) {
      throw new Error(`Plugin "${pluginId}" requests disallowed capability "${cap}".`);
    }
  }

  const current = new Set(getEnabledPluginIds(state.company));
  if (enabled) current.add(pluginId);
  else current.delete(pluginId);

  const nextIds = Array.from(current);
  const dateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: 'PLUGIN_TOGGLED',
    entityType: 'PLUGIN',
    entityRef: pluginId,
    actor,
    summary: `${enabled ? 'Enabled' : 'Disabled'} plugin "${plug.manifest.name}" (${plug.manifest.slot})`,
    payloadSnapshot: JSON.stringify({
      pluginId,
      enabled,
      capabilities: plug.manifest.capabilities,
      enabledCount: nextIds.length,
    }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      enabledPluginIds: nextIds,
    },
    auditLogs,
  };
}

/**
 * Fault-isolated execution of all enabled audit plugs.
 * A failing plugin produces a WARN finding instead of crashing Kosh.
 */
export function executeEnabledAuditPlugs(
  state: Readonly<KoshLedgerState>,
  extraPlugins: readonly KoshPluginDefinition[] = []
): PluginAuditFinding[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  const snapshot = buildPluginReadSnapshot(state);
  const registry = getRegisteredPlugins(extraPlugins);
  const findings: PluginAuditFinding[] = [];

  for (const plug of registry) {
    if (!enabledSet.has(plug.manifest.id)) continue;
    if (!plug.manifest.capabilities.includes('verify:audit') || !plug.runAuditCheck) continue;
    try {
      const items = plug.runAuditCheck(snapshot, state);
      for (const item of items) {
        findings.push({
          pluginId: plug.manifest.id,
          ...item,
        });
      }
    } catch (err) {
      findings.push({
        pluginId: plug.manifest.id,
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
  const plug = getRegisteredPlugins(extraPlugins).find((p) => p.manifest.id === pluginId);
  if (!plug || !plug.manifest.capabilities.includes('parse:bank-statement') || !plug.parseBankCsv) {
    throw new Error(`Plugin "${pluginId}" does not hold parse:bank-statement capability.`);
  }
  return plug.parseBankCsv(csvText);
}

export function getEnabledPrintFooterLines(state: Readonly<KoshLedgerState>): string[] {
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  const snapshot = buildPluginReadSnapshot(state);
  const lines: string[] = [];
  for (const plug of BUILT_IN_KOSH_PLUGINS) {
    if (!enabledSet.has(plug.manifest.id)) continue;
    if (!plug.manifest.capabilities.includes('render:print-footer') || !plug.getPrintFooterLines) continue;
    try {
      lines.push(...plug.getPrintFooterLines(snapshot));
    } catch {
      // Fault-isolated print footer
    }
  }
  return lines;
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
  const snapshot = buildPluginReadSnapshot(state);
  const registry = getRegisteredPlugins(extraPlugins);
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
        const res = plug.runAuditCheck(snapshot, state);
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
    !('cbmsToken' in snapshot);

  const hasFail = findings.some((f) => f.severity === 'FAIL');
  return {
    passed: sealedCoreVerified && !hasFail,
    checkedPlugins: registry.length,
    findings,
    sealedCoreVerified,
  };
}
