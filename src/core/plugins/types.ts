import type { BusinessModePreset, KoshLedgerState, PaymentChannel } from '../types';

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
 * Secrets like cbmsToken and raw PIN hashes are never exposed.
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
  channelHint?: PaymentChannel;
}

export interface CustomBankParserSpec {
  id: string;
  name: string;
  version: string;
  slot: 'BANK_PARSER';
  capabilities: ['parse:bank-statement'];
  delimiter?: ',' | ';';
  dateColumn: string;
  referenceColumn: string;
  descriptionColumn?: string;
  creditColumn: string;
  debitColumn?: string;
  defaultChannel?: PaymentChannel;
}

export interface KoshPluginDefinition {
  manifest: KoshPluginManifest;
  runAuditCheck?: (
    snapshot: PluginReadSnapshot,
    state: Readonly<KoshLedgerState>
  ) => Omit<PluginAuditFinding, 'pluginId'>[];
  parseBankCsv?: (csvText: string) => ParsedBankLineCandidate[];
  getPrintFooterLines?: (snapshot: PluginReadSnapshot) => string[];
  proposeInvoiceDefaults?: (snapshot: PluginReadSnapshot) => {
    defaultTaxMode?: 'VAT13' | 'HST5' | 'ESF' | 'EXPORT0' | 'EXEMPT';
    notes?: string;
  };
}
