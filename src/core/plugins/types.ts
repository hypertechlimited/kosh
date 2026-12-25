import type {
  BusinessModePreset,
  GodownDefinition,
  PaymentChannel,
  SavedCustomBankParserSpec,
  TaxRulePackTrustLevel,
} from '../types';

export type PluginSlot =
  | 'INDUSTRY_PACK'
  | 'BANK_PARSER'
  | 'PRINT_TEMPLATE'
  | 'RULE_PACK'
  | 'AUDIT_CHECK';

export type PluginCapability =
  | 'read:ledger'
  | 'propose:draft'
  | 'parse:bank-statement'
  | 'render:print-footer'
  | 'verify:audit'
  | 'configure:preset';

export const ALLOWED_PLUGIN_CAPABILITIES: readonly PluginCapability[] = [
  'read:ledger',
  'propose:draft',
  'parse:bank-statement',
  'render:print-footer',
  'verify:audit',
  'configure:preset',
];

export const MAX_CUSTOM_BANK_PARSERS = 12;
export const MAX_PRINT_FOOTER_LINES = 4;
export const MAX_PRINT_FOOTER_LINE_CHARS = 120;

export interface KoshPluginManifest {
  id: string;
  name: string;
  nameNe: string;
  version: string;
  slot: PluginSlot;
  capabilities: PluginCapability[];
  description: string;
  descriptionNe: string;
  sandboxed: boolean;
  businessModes?: BusinessModePreset[];
}

/**
 * Redacted, strictly read-only projection exposed to plugins.
 * Secrets like cbmsToken, cbmsApiUrl, staff PIN hashes, and raw CompanyProfile are never exposed.
 */
export interface PluginReadSnapshot {
  readonly legalName: string;
  readonly panVatNo: string;
  readonly fiscalYear: string;
  readonly activeDateAd: string;
  readonly isVatRegistered: boolean;
  readonly businessMode: BusinessModePreset;
  readonly invoiceCount: number;
  readonly partyCount: number;
  readonly inventoryCount: number;
  readonly godownCount: number;
}

/**
 * Minimal, frozen, secret-free audit projection handed to AUDIT_CHECK / RULE_PACK plugins.
 * Replaces passing raw `KoshLedgerState` so no plugin can ever inspect tokens or mutate state.
 */
export interface PluginAuditProjection {
  readonly inventory: readonly Readonly<{
    id: string;
    sku: string;
    name: string;
    unit: string;
    stockQty: number;
    reorderLevel: number;
    weightedAvgCost: number;
    sellingPrice: number;
    isVatExempt: boolean;
    stockByGodown?: Readonly<Record<string, number>>;
    batches?: readonly Readonly<{
      id: string;
      batchNo: string;
      expiryDateAd?: string;
      qty: number;
      unitCost: number;
      godownId?: string;
    }>[];
  }>[];
  readonly godowns: readonly Readonly<Pick<GodownDefinition, 'id' | 'name' | 'code' | 'kind'>>[];
  readonly creditExposure: readonly Readonly<{
    partyId: string;
    partyName: string;
    creditLimitNpr: number;
    receivableBalance: number;
  }>[];
  readonly taxRulePackMeta: Readonly<{
    packId: string;
    title: string;
    effectiveFy: string;
    trustLevel: TaxRulePackTrustLevel;
  }>;
}

export interface PluginAuditFinding {
  pluginId: string;
  code: string;
  severity: 'PASS' | 'WARN' | 'FAIL';
  title: string;
  detail: string;
}

export interface ParsedBankLineCandidate {
  dateAd: string;
  referenceId: string;
  description: string;
  creditAmount: number;
  debitAmount: number;
  mdrFee?: number;
  netAmount?: number;
  channelHint?: PaymentChannel;
}

export type CustomBankParserSpec = SavedCustomBankParserSpec;

/**
 * Minimal, strictly typed draft proposal union (no speculative draft kinds).
 * Proposals are never auto-posted; an operator reviews them inside existing Kosh panels.
 */
export type DraftProposal =
  | {
      kind: 'BANK_RECON_CANDIDATE';
      sourcePluginId: string;
      row: ParsedBankLineCandidate;
    }
  | {
      kind: 'AUDIT_ACTION_HINT';
      sourcePluginId: string;
      code: string;
      severity: 'PASS' | 'WARN' | 'FAIL';
      title: string;
      detail: string;
    };

export interface KoshPluginDefinition {
  manifest: KoshPluginManifest;
  runAuditCheck?: (
    snapshot: PluginReadSnapshot,
    projection: PluginAuditProjection
  ) => Omit<PluginAuditFinding, 'pluginId'>[];
  parseBankCsv?: (csvText: string) => ParsedBankLineCandidate[];
  getPrintFooterLines?: (snapshot: PluginReadSnapshot) => string[];
  proposeInvoiceDefaults?: (snapshot: PluginReadSnapshot) => {
    defaultTaxMode?: 'VAT13' | 'HST5' | 'ESF' | 'EXPORT0' | 'EXEMPT';
    notes?: string;
  };
}
