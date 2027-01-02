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
  | 'AUDIT_CHECK'
  | 'INVOICE_VALIDATOR'
  | 'REPORT_EXTENSION'
  | 'LABEL_TEMPLATE'
  | 'THERMAL_PRINT_TEMPLATE'
  | 'CONNECTOR_WEBHOOK'
  | 'ERP_IMPORTER';

export type PluginCapability =
  | 'read:ledger'
  | 'propose:draft'
  | 'parse:bank-statement'
  | 'render:print-footer'
  | 'verify:audit'
  | 'configure:preset'
  | 'verify:pre-issue'
  | 'read:gl-summary'
  | 'render:label'
  | 'render:thermal-receipt'
  | 'dispatch:webhook'
  | 'import:erp-data';

export const ALLOWED_PLUGIN_CAPABILITIES: readonly PluginCapability[] = [
  'read:ledger',
  'propose:draft',
  'parse:bank-statement',
  'render:print-footer',
  'verify:audit',
  'configure:preset',
  'verify:pre-issue',
  'read:gl-summary',
  'render:label',
  'render:thermal-receipt',
  'dispatch:webhook',
  'import:erp-data',
];

export type PluginTrustTier =
  | 'VERIFIED_BUILTIN'
  | 'SIGNED_COMMUNITY'
  | 'CUSTOM_UNVERIFIED';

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

export interface PluginInvoiceSummary {
  readonly billNo: string;
  readonly dateBs: string;
  readonly fiscalYear: string;
  readonly taxableAmount: number;
  readonly nonTaxableAmount: number;
  readonly vatAmount: number;
  readonly totalAmount: number;
  readonly paymentMode: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT' | 'SPLIT';
  readonly hasBuyerPan: boolean;
  readonly buyerPanValid?: boolean;
  readonly status: 'ISSUED' | 'PARTIALLY_REVERSED' | 'REVERSED';
}

export interface PluginPurchaseHeader {
  readonly billRefNo: string;
  readonly supplierInvoiceNo: string;
  readonly partyId: string;
  readonly fiscalYear: string;
  readonly grossAmount: number;
  readonly vatAmount: number;
  readonly hasVatInvoice: boolean;
  readonly hasSupplierPan: boolean;
  readonly paymentStatus: 'PAID' | 'PAYABLE';
}

/**
 * Minimal, frozen, secret-free audit projection handed to AUDIT_CHECK / RULE_PACK /
 * INVOICE_VALIDATOR / REPORT_EXTENSION plugins.
 * Replaces passing raw `KoshLedgerState` so no plugin can inspect tokens, phones, addresses,
 * or mutate state.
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
    stockByGodown?: Readonly<Record<string, number>> | undefined;
    batches?: readonly Readonly<{
      id: string;
      batchNo: string;
      expiryDateAd?: string | undefined;
      qty: number;
      unitCost: number;
      godownId?: string | undefined;
    }>[] | undefined;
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
  readonly invoiceSummaries: readonly Readonly<PluginInvoiceSummary>[];
  readonly purchaseHeaders: readonly Readonly<PluginPurchaseHeader>[];
  readonly verticalSummary?: Readonly<PluginVerticalSummary> | undefined;
}

export interface PluginVerticalSummary {
  readonly fuelShiftCount: number;
  readonly totalFuelLitersSold: number;
  readonly totalFuelGrossSales: number;
  readonly fuelShrinkageAlerts: number;
  readonly fleetLogCount: number;
  readonly totalFleetLiters: number;
  readonly avgFleetKmPerL: number;
  readonly projectCount: number;
  readonly overBudgetProjects: number;
  readonly nearBudgetProjects: number;
  readonly totalProjectSpent: number;
  readonly restaurantOrderCount: number;
  readonly openKotCount: number;
  readonly restaurantRevenue: number;
  readonly batchLotCount: number;
  readonly expiredBatchLots: number;
  readonly criticalBatchLots: number;
  readonly negativeBatchLots: number;
  readonly dailyRecordCounts: Readonly<Record<string, number>>;
  readonly dailyOpenCounts: Readonly<Record<string, number>>;
  readonly dailyRevenueTotal: number;
}

export interface PluginAuditFinding {
  pluginId: string;
  code: string;
  severity: 'PASS' | 'WARN' | 'FAIL';
  title: string;
  detail: string;
}

export interface PreIssueDraft {
  readonly fiscalYear: string;
  readonly paymentMode: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT' | 'SPLIT';
  readonly taxableAmount: number;
  readonly vatAmount: number;
  readonly totalAmount: number;
  readonly buyerPan: string;
  readonly itemCount: number;
  readonly hasBatchExpiryMissing?: boolean;
}

export interface PreIssueFinding {
  pluginId: string;
  code: string;
  severity: 'INFO' | 'WARN' | 'BLOCK';
  title: string;
  detail: string;
}

export interface PluginReportMetric {
  pluginId: string;
  id: string;
  label: string;
  value: number;
  formattedValue: string;
  unit?: 'NPR' | 'PERCENT' | 'COUNT';
  tone?: 'neutral' | 'positive' | 'caution';
}

export type DeclarativeValidatorRule =
  | {
      kind: 'CASH_LIMIT';
      code: string;
      thresholdNpr: number;
      severity: 'WARN' | 'BLOCK';
      title: string;
    }
  | {
      kind: 'REQUIRE_BUYER_PAN';
      code: string;
      thresholdNpr: number;
      requireVat?: boolean;
      severity: 'WARN' | 'BLOCK';
      title: string;
    }
  | {
      kind: 'REQUIRE_BATCH_EXPIRY';
      code: string;
      severity: 'WARN' | 'BLOCK';
      title: string;
    }
  | {
      kind: 'MIN_ITEM_COUNT';
      code: string;
      minCount: number;
      severity: 'WARN' | 'BLOCK';
      title: string;
    };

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
    }
  | {
      kind: 'JOURNAL_DRAFT_PROPOSAL';
      id: string;
      sourcePluginId: string;
      sourceEntityType:
        | 'FUEL_SHIFT'
        | 'RESTAURANT_ORDER'
        | 'PROJECT_COST'
        | 'PROJECT_MUSTER'
        | 'DAILY_SERVICE';
      sourceEntityRef: string;
      dateAd: string;
      dateBs: string;
      narration: string;
      totalAmount: number;
      lines: Array<{ accountCode: string; debit: number; credit: number; narration?: string }>;
      status: 'PENDING' | 'POSTED' | 'DISMISSED';
      postedVoucherNo?: string;
      reviewedBy?: string;
      reviewedAtIso?: string;
      createdAtIso: string;
    };

export interface LabelSpecInput {
  size?: '50x25mm' | '40x30mm';
  sku: string;
  barcode?: string;
  name: string;
  priceNpr: number;
}

export interface LabelSpec {
  size: '50x25mm' | '40x30mm';
  title: string;
  subtitle: string;
  sku: string;
  barcodeValue: string;
  priceText: string;
  lines: string[];
}

export interface ThermalReceiptInput {
  width?: '58mm' | '80mm';
  billNo: string;
  dateBs: string;
  buyerName: string;
  vatAmount: number;
  totalAmount: number;
}

export interface ThermalReceiptLine {
  align: 'left' | 'center' | 'right';
  bold?: boolean;
  text: string;
}

export interface WebhookEnvelopeInput {
  targetUrl: string;
  event: string;
  entityRef: string;
  summary?: string;
  timestampIso?: string;
}

export interface WebhookEnvelope {
  event: string;
  targetUrl: string;
  idempotencyKey: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export interface ErpImportPreview {
  format: 'JSON' | 'CSV' | 'UNKNOWN';
  validCount: number;
  rejectedCount: number;
  records: Array<{ code: string; name: string; kind: 'SKU' | 'PARTY'; amount: number }>;
  errors: string[];
}

export interface KoshPluginDefinition {
  manifest: KoshPluginManifest;
  trustTier?: PluginTrustTier;
  runAuditCheck?: (
    snapshot: PluginReadSnapshot,
    projection: PluginAuditProjection
  ) => Omit<PluginAuditFinding, 'pluginId'>[];
  parseBankCsv?: (csvText: string) => ParsedBankLineCandidate[];
  getPrintFooterLines?: (snapshot: PluginReadSnapshot) => string[];
  validateInvoiceDraft?: (
    snapshot: PluginReadSnapshot,
    draft: PreIssueDraft
  ) => Omit<PreIssueFinding, 'pluginId'>[];
  computeReportMetrics?: (
    snapshot: PluginReadSnapshot,
    projection: PluginAuditProjection
  ) => Omit<PluginReportMetric, 'pluginId'>[];
  renderLabelSpec?: (snapshot: PluginReadSnapshot, input: LabelSpecInput) => LabelSpec;
  renderThermalReceipt?: (
    snapshot: PluginReadSnapshot,
    input: ThermalReceiptInput
  ) => ThermalReceiptLine[];
  buildWebhookEnvelope?: (
    snapshot: PluginReadSnapshot,
    input: WebhookEnvelopeInput
  ) => WebhookEnvelope;
  parseErpImport?: (rawText: string) => ErpImportPreview;
}
