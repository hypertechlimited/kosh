import { adToBs, resolveActiveDateAd } from '../bikramSambat';
import { computePartyBalances, computeTrialBalance } from '../doubleEntry';
import { appendAuditLog } from '../ird/auditAndSeq';
import { getGodownList } from '../ird/inventoryOps';
import { getDefaultTaxRulePack } from '../tax/taxRulePack';
import type {
  BusinessModePreset,
  CompanyProfile,
  InstalledSignedPackRecord,
  KoshLedgerState,
  TrustedPublisherKeyRecord,
} from '../types';
import { BUILT_IN_KOSH_PLUGINS } from './builtInPlugs';
import { HYBRID_ERP_PLUGINS } from './hybridErpPlugs';
import { buildVerticalAuditSummary, VERTICAL_KOSH_PLUGINS } from './verticalPlugs';
import { evaluateDeclarativeRulesCore } from './ruleSandbox';
import {
  defaultPluginCircuitBreaker,
  MAX_FINDINGS_PER_PLUGIN,
  MAX_REPORT_METRICS_PER_PLUGIN,
  measureNowMs,
  scopeProjectionForCapabilities,
  type PluginCircuitSnapshot,
} from './sandboxRuntime';
import {
  classifyPackTrust,
  DEFAULT_TRUSTED_PUBLISHER_KEYS,
  type SignedPluginPackEnvelope,
  type VerifyPluginPackResult,
} from './signedPacks';
import {
  ALLOWED_PLUGIN_CAPABILITIES,
  MAX_CUSTOM_BANK_PARSERS,
  MAX_PRINT_FOOTER_LINE_CHARS,
  MAX_PRINT_FOOTER_LINES,
  type CustomBankParserSpec,
  type DeclarativeValidatorRule,
  type ErpImportPreview,
  type KoshPluginDefinition,
  type LabelSpec,
  type LabelSpecInput,
  type ParsedBankLineCandidate,
  type PluginAuditFinding,
  type PluginAuditProjection,
  type PluginCapability,
  type PluginReadSnapshot,
  type PluginReportMetric,
  type PreIssueDraft,
  type PreIssueFinding,
  type ThermalReceiptInput,
  type ThermalReceiptLine,
  type WebhookEnvelope,
  type WebhookEnvelopeInput,
} from './types';

export const MAX_INSTALLED_SIGNED_PACKS = 12;

export const DEFAULT_ENABLED_PLUGIN_IDS: readonly string[] = [
  'plug-nepal-qr-settlements',
  'plug-wholesale-godown-audit',
  'plug-fy2083-salary-guard',
  'plug-ird-forensic-checks',
  'plug-ird-cbms-readiness',
  'plug-crm-receivables-pulse',
  'plug-management-ratios',
  'plug-bs-calendar-integrity',
  'plug-thermal-label-50x25',
  'plug-thermal-receipt-80mm',
  'plug-petrol-pump-ops',
  'plug-fleet-fuel-log',
  'plug-construction-project-track',
  'plug-restaurant-kot-ops',
  'plug-batch-traceability-guard',
];

function sortByManifestId(plugins: readonly KoshPluginDefinition[]): KoshPluginDefinition[] {
  return [...plugins].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
}

export function getInstalledSignedPacks(company: CompanyProfile): InstalledSignedPackRecord[] {
  return Array.isArray(company.installedSignedPacks) ? company.installedSignedPacks : [];
}

export function getTrustedPublisherKeys(company: CompanyProfile): TrustedPublisherKeyRecord[] {
  return Array.isArray(company.trustedPublisherKeys) ? company.trustedPublisherKeys : [];
}

export function getEffectiveTrustedKeys(company: CompanyProfile): TrustedPublisherKeyRecord[] {
  const pinned = getTrustedPublisherKeys(company);
  const seen = new Set(pinned.map((k) => k.keyId));
  return [
    ...DEFAULT_TRUSTED_PUBLISHER_KEYS.filter((k) => !seen.has(k.keyId)),
    ...pinned,
  ];
}

/**
 * Compiles persisted signed declarative packs into frozen runtime plugin definitions.
 * Built-in manifest IDs can never be shadowed by an installed pack.
 */
export function compileInstalledSignedPlugins(company: CompanyProfile): KoshPluginDefinition[] {
  const builtInIds = new Set([
    ...BUILT_IN_KOSH_PLUGINS.map((p) => p.manifest.id),
    ...VERTICAL_KOSH_PLUGINS.map((p) => p.manifest.id),
  ]);
  const trusted = getEffectiveTrustedKeys(company);
  const out: KoshPluginDefinition[] = [];

  for (const pack of getInstalledSignedPacks(company)) {
    if (!pack || builtInIds.has(pack.id)) continue;
    const caps = pack.capabilities.filter((c): c is PluginCapability =>
      ALLOWED_PLUGIN_CAPABILITIES.includes(c as PluginCapability)
    );
    if (caps.length === 0) continue;

    const trustTier = classifyPackTrust(
      pack.publisherKeyId,
      pack.publicKeySpkiBase64,
      pack.signatureVerified,
      trusted
    );

    const def: KoshPluginDefinition = {
      manifest: {
        id: pack.id,
        name: pack.name,
        nameNe: pack.nameNe || pack.name,
        version: pack.version,
        slot: pack.slot,
        capabilities: caps,
        description: pack.description || `Signed declarative ${pack.slot} pack (${pack.publisherKeyId}).`,
        descriptionNe: pack.descriptionNe || pack.description || `हस्ताक्षरित प्याक (${pack.publisherKeyId})।`,
        sandboxed: true,
      },
      trustTier,
    };

    if (pack.slot === 'INVOICE_VALIDATOR' && Array.isArray(pack.rules) && pack.rules.length > 0) {
      const rules = pack.rules as DeclarativeValidatorRule[];
      def.validateInvoiceDraft = (_snapshot, draft) =>
        evaluateDeclarativeRulesCore(rules, draft, pack.id).findings.map(({ pluginId: _pid, ...rest }) => rest);
    }

    if (pack.slot === 'PRINT_TEMPLATE' && Array.isArray(pack.footerLines) && pack.footerLines.length > 0) {
      const lines = pack.footerLines.slice(0, MAX_PRINT_FOOTER_LINES);
      def.getPrintFooterLines = () => lines;
    }

    out.push(def);
  }
  return out;
}

export function getRegisteredPlugins(
  extraPlugins: readonly KoshPluginDefinition[] = [],
  company?: CompanyProfile
): KoshPluginDefinition[] {
  const seen = new Set<string>();
  const combined: KoshPluginDefinition[] = [];
  const sources = [
    BUILT_IN_KOSH_PLUGINS,
    HYBRID_ERP_PLUGINS,
    VERTICAL_KOSH_PLUGINS,
    company ? compileInstalledSignedPlugins(company) : [],
    extraPlugins,
  ];
  for (const list of sources) {
    for (const p of list) {
      if (seen.has(p.manifest.id)) continue;
      seen.add(p.manifest.id);
      combined.push(p);
    }
  }
  return sortByManifestId(combined);
}

export function getEnabledPluginIds(company: CompanyProfile): string[] {
  if (Array.isArray(company.enabledPluginIds)) {
    return company.enabledPluginIds;
  }
  return [...DEFAULT_ENABLED_PLUGIN_IDS];
}

export function getSavedCustomBankParsers(company: CompanyProfile): CustomBankParserSpec[] {
  return Array.isArray(company.customBankParsers) ? company.customBankParsers : [];
}

export function buildPluginReadSnapshot(state: Readonly<KoshLedgerState>): PluginReadSnapshot {
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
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

/**
 * Builds a minimal, frozen, secret-free audit projection for AUDIT_CHECK & RULE_PACK plugins.
 * Secrets (cbmsToken, cbmsApiUrl, PIN hashes) and raw mutable ledger arrays are never exposed.
 */
export function buildPluginAuditProjection(state: Readonly<KoshLedgerState>): PluginAuditProjection {
  const balances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes,
    state.pdcCheques ?? [],
    state.advances ?? []
  );

  const activePack = state.taxRulePack ?? getDefaultTaxRulePack(state.company.fiscalYear);

  const inventory = Object.freeze(
    state.inventory.map((item) =>
      Object.freeze({
        id: item.id,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        stockQty: item.stockQty,
        reorderLevel: item.reorderLevel,
        weightedAvgCost: item.weightedAvgCost,
        sellingPrice: item.sellingPrice,
        isVatExempt: item.isVatExempt,
        stockByGodown: item.stockByGodown ? Object.freeze({ ...item.stockByGodown }) : undefined,
        batches: item.batches
          ? Object.freeze(item.batches.map((b) => Object.freeze({ ...b })))
          : undefined,
      })
    )
  );

  const godowns = Object.freeze(
    getGodownList(state).map((g) =>
      Object.freeze({
        id: g.id,
        name: g.name,
        code: g.code,
        kind: g.kind,
      })
    )
  );

  const creditExposure = Object.freeze(
    balances.map((b) =>
      Object.freeze({
        partyId: b.party.id,
        partyName: b.party.name,
        creditLimitNpr: b.party.creditLimitNpr,
        receivableBalance: b.receivableBalance,
      })
    )
  );

  const taxRulePackMeta = Object.freeze({
    packId: activePack.packId,
    title: activePack.title,
    effectiveFy: activePack.effectiveFy,
    trustLevel: activePack.trustLevel ?? (state.taxRulePack ? 'CUSTOM_UNVERIFIED' : 'VERIFIED_BUILTIN'),
  });

  const invoiceSummaries = Object.freeze(
    state.invoices.map((inv) =>
      Object.freeze({
        billNo: inv.billNo,
        dateBs: inv.dateBs,
        fiscalYear: inv.fiscalYear,
        taxableAmount: inv.taxableAmount,
        nonTaxableAmount: inv.nonTaxableAmount,
        vatAmount: inv.vatAmount,
        totalAmount: inv.totalAmount,
        paymentMode: inv.paymentMode,
        hasBuyerPan: Boolean(inv.customerPan && inv.customerPan.trim()),
        buyerPanValid: /^\d{9}$/.test((inv.customerPan ?? '').trim()),
        status: inv.status,
      })
    )
  );

  const purchaseHeaders = Object.freeze(
    state.purchases.map((p) =>
      Object.freeze({
        billRefNo: p.billRefNo,
        supplierInvoiceNo: p.supplierInvoiceNo,
        partyId: p.partyId,
        fiscalYear: p.fiscalYear,
        grossAmount: p.grossAmount,
        vatAmount: p.vatAmount,
        hasVatInvoice: p.vatAmount > 0,
        hasSupplierPan: Boolean(p.supplierPan && p.supplierPan.trim()),
        paymentStatus: p.paymentStatus,
      })
    )
  );

  const verticalSummary = buildVerticalAuditSummary(state);

  return Object.freeze({
    inventory,
    godowns,
    creditExposure,
    taxRulePackMeta,
    invoiceSummaries,
    purchaseHeaders,
    verticalSummary,
  });
}

export function sanitizePrintFooterLine(raw: string): string {
  const src = String(raw ?? '');
  let cleaned = '';
  for (let i = 0; i < src.length; i += 1) {
    const code = src.charCodeAt(i);
    cleaned += code <= 0x1f || code === 0x7f ? ' ' : src[i];
  }
  return cleaned
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PRINT_FOOTER_LINE_CHARS);
}

export function togglePluginInLedger(
  state: KoshLedgerState,
  pluginId: string,
  enabled: boolean,
  actor = state.company.operatorName
): KoshLedgerState {
  const plug = getRegisteredPlugins([], state.company).find((p) => p.manifest.id === pluginId);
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

  const nextIds = Array.from(current).sort();
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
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
 * Syncs enabled plugins to the recommended plugin list for a business mode preset,
 * preserving unrelated plugins (like print footers or bank parsers) and logging the change.
 */
export function syncPluginsForBusinessMode(
  state: KoshLedgerState,
  mode: BusinessModePreset,
  recommendedPluginIds: readonly string[],
  actor = state.company.operatorName
): { state: KoshLedgerState; enabledAdded: string[]; disabledRemoved: string[] } {
  const modeAwarePlugins = [...BUILT_IN_KOSH_PLUGINS, ...VERTICAL_KOSH_PLUGINS];
  const validRec = new Set(
    recommendedPluginIds.filter((id) => modeAwarePlugins.some((p) => p.manifest.id === id))
  );
  const current = new Set(getEnabledPluginIds(state.company));
  const enabledAdded: string[] = [];
  const disabledRemoved: string[] = [];

  for (const plug of modeAwarePlugins) {
    if (!plug.manifest.businessModes || plug.manifest.businessModes.length === 0) continue;
    const id = plug.manifest.id;
    const shouldBeOn = validRec.has(id);
    if (shouldBeOn && !current.has(id)) {
      current.add(id);
      enabledAdded.push(id);
    } else if (!shouldBeOn && current.has(id)) {
      current.delete(id);
      disabledRemoved.push(id);
    }
  }
  for (const id of validRec) {
    if (!current.has(id)) {
      current.add(id);
      enabledAdded.push(id);
    }
  }

  const nextIds = Array.from(current).sort();
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: 'BUSINESS_MODE_PLUGIN_SYNC',
    entityType: 'PLUGIN',
    entityRef: mode,
    actor,
    summary: `Synced plugins for mode ${mode} (+${enabledAdded.length} / -${disabledRemoved.length})`,
    payloadSnapshot: JSON.stringify({
      mode,
      enabledAdded,
      disabledRemoved,
      enabledIds: nextIds,
    }),
  });

  return {
    enabledAdded,
    disabledRemoved,
    state: {
      ...state,
      company: {
        ...state.company,
        businessMode: mode,
        enabledPluginIds: nextIds,
      },
      auditLogs,
    },
  };
}

export function saveCustomBankParserInLedger(
  state: KoshLedgerState,
  spec: CustomBankParserSpec,
  actor = state.company.operatorName
): KoshLedgerState {
  const existing = getSavedCustomBankParsers(state.company);
  const idx = existing.findIndex((s) => s.id === spec.id);
  if (idx === -1 && existing.length >= MAX_CUSTOM_BANK_PARSERS) {
    throw new Error(`Maximum of ${MAX_CUSTOM_BANK_PARSERS} custom bank parsers reached.`);
  }
  const nextList =
    idx === -1 ? [...existing, spec] : existing.map((item, i) => (i === idx ? spec : item));

  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: idx === -1 ? 'PLUGIN_SAVED' : 'PLUGIN_UPDATED',
    entityType: 'PLUGIN',
    entityRef: spec.id,
    actor,
    summary: `${idx === -1 ? 'Saved' : 'Updated'} sandboxed bank parser "${spec.name}" (${spec.id})`,
    payloadSnapshot: JSON.stringify({
      id: spec.id,
      version: spec.version,
      capabilities: spec.capabilities,
      defaultChannel: spec.defaultChannel,
    }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      customBankParsers: nextList,
    },
    auditLogs,
  };
}

export function removeCustomBankParserInLedger(
  state: KoshLedgerState,
  parserId: string,
  actor = state.company.operatorName
): KoshLedgerState {
  const existing = getSavedCustomBankParsers(state.company);
  const target = existing.find((s) => s.id === parserId);
  if (!target) {
    return state;
  }
  const nextList = existing.filter((s) => s.id !== parserId);
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: 'PLUGIN_REMOVED',
    entityType: 'PLUGIN',
    entityRef: parserId,
    actor,
    summary: `Removed sandboxed bank parser "${target.name}" (${parserId})`,
    payloadSnapshot: JSON.stringify({ id: parserId }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      customBankParsers: nextList,
    },
    auditLogs,
  };
}

export function installSignedPackInLedger(
  state: KoshLedgerState,
  verified: VerifyPluginPackResult,
  actor = state.company.operatorName
): KoshLedgerState {
  if (!verified.valid || !verified.envelope) {
    throw new Error(verified.error || 'Only valid verified plugin packs can be installed.');
  }
  const env: SignedPluginPackEnvelope = verified.envelope;
  const manifest = env.manifest;
  if (BUILT_IN_KOSH_PLUGINS.some((p) => p.manifest.id === manifest.id)) {
    throw new Error(`Pack id "${manifest.id}" conflicts with a built-in plugin.`);
  }
  const existing = getInstalledSignedPacks(state.company);
  const idx = existing.findIndex((p) => p.id === manifest.id);
  if (idx === -1 && existing.length >= MAX_INSTALLED_SIGNED_PACKS) {
    throw new Error(`Maximum of ${MAX_INSTALLED_SIGNED_PACKS} installed signed packs reached.`);
  }
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const record: InstalledSignedPackRecord = {
    id: manifest.id,
    name: manifest.name,
    nameNe: manifest.nameNe || manifest.name,
    version: manifest.version,
    slot: manifest.slot,
    capabilities: [...manifest.capabilities],
    ...(manifest.description ? { description: manifest.description } : {}),
    ...(manifest.descriptionNe ? { descriptionNe: manifest.descriptionNe } : {}),
    publisherKeyId: env.publisherKeyId,
    publicKeySpkiBase64: env.publicKeySpkiBase64,
    signatureBase64: env.signatureBase64,
    canonicalPayload: env.canonicalPayload,
    signatureVerified: verified.signatureVerified,
    installedAtAd: dateAd,
    ...(manifest.rules ? { rules: manifest.rules.map((r) => ({ ...r })) } : {}),
    ...(manifest.footerLines ? { footerLines: [...manifest.footerLines] } : {}),
  };

  const nextPacks =
    idx === -1 ? [...existing, record] : existing.map((item, i) => (i === idx ? record : item));
  const enabledSet = new Set(getEnabledPluginIds(state.company));
  enabledSet.add(manifest.id);

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: idx === -1 ? 'PLUGIN_SAVED' : 'PLUGIN_UPDATED',
    entityType: 'PLUGIN',
    entityRef: manifest.id,
    actor,
    summary: `${idx === -1 ? 'Installed' : 'Updated'} signed pack "${manifest.name}" (${env.publisherKeyId})`,
    payloadSnapshot: JSON.stringify({
      id: manifest.id,
      version: manifest.version,
      slot: manifest.slot,
      publisherKeyId: env.publisherKeyId,
      signatureVerified: verified.signatureVerified,
    }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      installedSignedPacks: nextPacks,
      enabledPluginIds: Array.from(enabledSet).sort(),
    },
    auditLogs,
  };
}

export function removeSignedPackInLedger(
  state: KoshLedgerState,
  packId: string,
  actor = state.company.operatorName
): KoshLedgerState {
  const existing = getInstalledSignedPacks(state.company);
  const target = existing.find((p) => p.id === packId);
  if (!target) return state;

  const nextPacks = existing.filter((p) => p.id !== packId);
  const nextEnabled = getEnabledPluginIds(state.company).filter((id) => id !== packId);
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: 'PLUGIN_REMOVED',
    entityType: 'PLUGIN',
    entityRef: packId,
    actor,
    summary: `Removed signed pack "${target.name}" (${packId})`,
    payloadSnapshot: JSON.stringify({ id: packId }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      installedSignedPacks: nextPacks,
      enabledPluginIds: nextEnabled,
    },
    auditLogs,
  };
}

export function pinPublisherKeyInLedger(
  state: KoshLedgerState,
  input: { keyId: string; label: string; publicKeySpkiBase64: string },
  actor = state.company.operatorName
): KoshLedgerState {
  const keyId = input.keyId.trim();
  const label = input.label.trim().slice(0, 64);
  const spki = input.publicKeySpkiBase64.trim();
  if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(keyId) || !label || !spki) {
    throw new Error('Publisher key requires kebab-case keyId, label, and public key.');
  }
  const existing = getTrustedPublisherKeys(state.company);
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const record: TrustedPublisherKeyRecord = {
    keyId,
    label,
    publicKeySpkiBase64: spki,
    addedAtAd: dateAd,
  };
  const idx = existing.findIndex((k) => k.keyId === keyId);
  const nextKeys =
    idx === -1 ? [...existing, record] : existing.map((k, i) => (i === idx ? record : k));
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: 'PLUGIN_KEY_PINNED',
    entityType: 'PLUGIN',
    entityRef: keyId,
    actor,
    summary: `Pinned trusted publisher key "${label}" (${keyId})`,
    payloadSnapshot: JSON.stringify({ keyId, label }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      trustedPublisherKeys: nextKeys,
    },
    auditLogs,
  };
}

export function revokePublisherKeyInLedger(
  state: KoshLedgerState,
  keyId: string,
  actor = state.company.operatorName
): KoshLedgerState {
  const existing = getTrustedPublisherKeys(state.company);
  const target = existing.find((k) => k.keyId === keyId);
  if (!target) return state;

  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: new Date().toISOString(),
    dateBs: adToBs(dateAd).formatted,
    action: 'PLUGIN_KEY_REVOKED',
    entityType: 'PLUGIN',
    entityRef: keyId,
    actor,
    summary: `Revoked trusted publisher key "${target.label}" (${keyId})`,
    payloadSnapshot: JSON.stringify({ keyId }),
  });

  return {
    ...state,
    company: {
      ...state.company,
      trustedPublisherKeys: existing.filter((k) => k.keyId !== keyId),
    },
    auditLogs,
  };
}

/**
 * Fault-isolated execution of all enabled audit plugs in deterministic manifest-id order.
 * Plugins receive only redacted, frozen projections — never raw state or secrets.
 */
export function getPluginCircuitHealth(pluginId: string): PluginCircuitSnapshot {
  return defaultPluginCircuitBreaker.getSnapshot(pluginId);
}

export function resetPluginCircuit(pluginId?: string): void {
  defaultPluginCircuitBreaker.reset(pluginId);
}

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
  try {
    return plug.parseBankCsv(csvText);
  } catch (err) {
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
    if (!enabledSet.has(plug.manifest.id)) continue;
    if (!plug.manifest.capabilities.includes('render:print-footer') || !plug.getPrintFooterLines) continue;
    try {
      const rawLines = plug.getPrintFooterLines(snapshot);
      for (const raw of rawLines) {
        const clean = sanitizePrintFooterLine(raw);
        if (clean && lines.length < MAX_PRINT_FOOTER_LINES) {
          lines.push(clean);
        }
      }
    } catch {
      // Fault-isolated print footer
    }
  }
  return lines;
}

/**
 * Runs all enabled INVOICE_VALIDATOR plugs holding `verify:pre-issue` capability
 * against a redacted invoice draft. Thrown errors are isolated as WARN findings.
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
    if (!enabledSet.has(plug.manifest.id)) continue;
    if (!plug.manifest.capabilities.includes('verify:pre-issue') || !plug.validateInvoiceDraft) continue;
    try {
      const items = plug.validateInvoiceDraft(snapshot, frozenDraft);
      for (const item of items) {
        findings.push({
          pluginId: plug.manifest.id,
          ...item,
        });
      }
    } catch (err) {
      findings.push({
        pluginId: plug.manifest.id,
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
  const snapshot = buildPluginReadSnapshot(state);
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
