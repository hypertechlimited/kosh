import type {
  Account,
  AdvanceDepositRecord,
  BankReconEntry,
  ChequePdcRecord,
  CrmFollowUpEntry,
  GodownDefinition,
  InventoryItem,
  MerchantQrChannel,
  Party,
  PaymentChannel,
  StockMovement,
  TaxSlabScheme,
  UdharoSettlement,
  JournalEntry,
} from './accounting';
import type { CreditNote, ProformaQuotation, TaxInvoice } from './billing';
import type { DeliveryChallan, GatePass, StockTransferVoucher, VehicleEntry } from './logistics';
import type { VerticalOpsStore } from './verticalOps';
import type {
  ClosedFiscalYearRecord,
  FixedAsset,
  GrnRecord,
  PayrollRecord,
  PurchaseBill,
  PurchaseDebitNote,
  PurchaseOrder,
  TaxRulePack,
  TdsCategoryCode,
} from './purchasesTax';

export type PrintFormatPreset = '80mm' | '58mm' | 'a5' | 'a4';

export type BusinessModePreset =
  | 'ALL'
  | 'KIRANA_RETAIL'
  | 'PHARMACY'
  | 'WHOLESALE_HARDWARE'
  | 'SERVICE_CONTRACTOR'
  | 'PETROL_PUMP'
  | 'CONSTRUCTION'
  | 'RESTAURANT_CAFE'
  | 'DAIRY_AGRO'
  | 'AUTO_WORKSHOP'
  | 'CLINIC_DIAGNOSTIC'
  | 'HOTEL_LODGE';

export type InvoiceAccentTone = 'teal' | 'slate' | 'indigo' | 'amber' | 'rose';
export type InvoiceFontScale = 'compact' | 'normal' | 'large';
export type InvoicePrintLanguage = 'en' | 'ne' | 'bilingual';

export interface InvoicePrintColumnsConfig {
  showSku: boolean;
  showHsCode: boolean;
  showBatchExpiry: boolean;
  showDiscount: boolean;
  showUnit: boolean;
  showAmountInWords: boolean;
  showQr: boolean;
  showStamp: boolean;
  showBankDetails: boolean;
}

export interface InvoiceDesignConfig {
  ecoBwMode: boolean;
  printLanguage: InvoicePrintLanguage;
  accentTone: InvoiceAccentTone;
  fontScale: InvoiceFontScale;
  columns: InvoicePrintColumnsConfig;
  headerTagline?: string;
  footerTerms?: string;
}

export type CustomFieldEntity = 'INVOICE' | 'PARTY' | 'INVENTORY';

export interface CustomFieldDefinition {
  id: string;
  entity: CustomFieldEntity;
  label: string;
  labelNe?: string;
  placeholder?: string;
  showOnPrint?: boolean;
}

export interface ShareTemplateConfig {
  invoiceEn?: string;
  invoiceNe?: string;
  udharoEn?: string;
  udharoNe?: string;
}

export interface StaffGuardrailsConfig {
  maxCashierDiscountPercent?: number;
  hideCostAndMarginFromCashier?: boolean;
  blockCashierBackdate?: boolean;
}

export type FiscalYearMode = 'AUTO' | 'MANUAL';

export type PosTileTone = 'slate' | 'emerald' | 'amber' | 'indigo' | 'rose';

export interface PosQuickTileConfig {
  itemId: string;
  category?: string;
  tone?: PosTileTone;
  hotkeyIndex?: number; // 1..9 for Alt+1..Alt+9
  pinnedOrder: number;
}

export interface PosQuickGridConfig {
  showQuickGrid: boolean;
  autoIncludeTopSellers: boolean;
  tiles: PosQuickTileConfig[];
}

export type PosHotkeyAction =
  | 'focusLookup'
  | 'qtyIncrement'
  | 'qtyDecrement'
  | 'tenderCash'
  | 'tenderBankQr'
  | 'tenderUdharo'
  | 'tenderSplit'
  | 'completeBill'
  | 'parkCart';

export type PosHotkeyConfig = Record<PosHotkeyAction, string>;

export interface ParkedPosCartLine {
  itemId?: string;
  itemCode: string;
  hsCode?: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  isVatExempt?: boolean;
}

export interface ParkedPosCart {
  id: string;
  label: string;
  createdAtIso: string;
  partyId: string;
  godownId?: string;
  paymentMode: TaxInvoice['paymentMode'];
  lines: ParkedPosCartLine[];
}

export type AuditAction =
  | 'CREATE_INVOICE'
  | 'ISSUE_CREDIT_NOTE'
  | 'ISSUE_DEBIT_NOTE'
  | 'REPRINT_INVOICE'
  | 'SYNC_CBMS'
  | 'RECORD_PURCHASE_TDS'
  | 'DEPOSIT_TDS'
  | 'DEPOSIT_PAYROLL_STATUTORY'
  | 'SETTLE_UDHARO'
  | 'RECORD_PDC'
  | 'UPDATE_PDC_STATUS'
  | 'RECORD_ADVANCE'
  | 'APPLY_ADVANCE'
  | 'STOCK_ADJUSTMENT'
  | 'POST_PAYROLL'
  | 'ADD_FIXED_ASSET'
  | 'POST_DEPRECIATION'
  | 'DISPOSE_FIXED_ASSET'
  | 'BANK_RECON'
  | 'RECONCILE_CASH'
  | 'POST_MANUAL_JOURNAL'
  | 'CREATE_ACCOUNT'
  | 'UPDATE_COMPANY'
  | 'UPDATE_PARTY'
  | 'CLOSE_FISCAL_YEAR'
  | 'ADD_INVENTORY_SKU'
  | 'CREATE_QUOTATION'
  | 'CONVERT_QUOTATION'
  | 'CANCEL_QUOTATION'
  | 'BULK_IMPORT'
  | 'TALLY_IMPORT'
  | 'POST_RECURRING'
  | 'CLOSE_DAYBOOK'
  | 'DAYBOOK_OVERRIDE'
  | 'BATCH_BANK_RECON'
  | 'EXPIRY_WRITEOFF'
  | 'START_FRESH_LEDGER'
  | 'RESTORE_BACKUP'
  | 'CREATE_PO'
  | 'RECEIVE_GRN'
  | 'CONVERT_GRN'
  | 'CANCEL_PO'
  | 'GODOWN_TRANSFER'
  | 'ISSUE_CHALLAN'
  | 'UPDATE_CHALLAN_STATUS'
  | 'ISSUE_GATEPASS'
  | 'UPDATE_GATEPASS_STATUS'
  | 'LOG_VEHICLE_ENTRY'
  | 'LOG_VEHICLE_EXIT'
  | 'UPDATE_VCTS_STATUS'
  | 'CONVERT_CHALLAN_TO_INVOICE'
  | 'UPDATE_ROLE_MATRIX'
  | 'OVERRIDE_FISCAL_YEAR'
  | 'UPDATE_TAX_RULE_PACK'
  | 'PLUGIN_TOGGLED'
  | 'PLUGIN_SAVED'
  | 'PLUGIN_UPDATED'
  | 'PLUGIN_REMOVED'
  | 'PLUGIN_KEY_PINNED'
  | 'PLUGIN_KEY_REVOKED'
  | 'BUSINESS_MODE_PLUGIN_SYNC'
  | 'CA_AUDIT_VERIFIED'
  | 'SEED_LEDGER'
  | 'ONBOARDING_COMPLETED'
  | 'STAFF_ADDED'
  | 'STAFF_UPDATED'
  | 'STAFF_REMOVED'
  | 'STAFF_PIN_CHANGED'
  | 'SESSION_UNLOCKED'
  | 'CRM_FOLLOW_UP'
  | 'CRM_FOLLOW_UP_RESOLVED'
  | 'DISPATCH_TRANSFER_VOUCHER'
  | 'RECEIVE_TRANSFER_VOUCHER'
  | 'CANCEL_TRANSFER_VOUCHER'
  | 'UPDATE_POS_GRID'
  | 'UPDATE_POS_HOTKEYS'
  | 'VERTICAL_OPS_RECORD';

export interface AuditLogEntry {
  seq: number;
  id: string;
  timestampIso: string;
  dateBs: string;
  action: AuditAction;
  entityType:
    | 'TAX_INVOICE'
    | 'CREDIT_NOTE'
    | 'DEBIT_NOTE'
    | 'QUOTATION'
    | 'CHALLAN'
    | 'GATEPASS'
    | 'VEHICLE_ENTRY'
    | 'PURCHASE_BILL'
    | 'UDHARO'
    | 'PDC'
    | 'ADVANCE'
    | 'JOURNAL'
    | 'CBMS'
    | 'INVENTORY'
    | 'PAYROLL'
    | 'FIXED_ASSET'
    | 'BANK'
    | 'PARTY'
    | 'ACCOUNT'
    | 'COMPANY'
    | 'FISCAL_YEAR'
    | 'RECURRING'
    | 'DAYBOOK'
    | 'PURCHASE_ORDER'
    | 'GRN'
    | 'TRANSFER_VOUCHER'
    | 'PLUGIN'
    | 'VERTICAL_OPS'
    | 'SYSTEM';
  entityRef: string;
  actor: string;
  summary: string;
  payloadSnapshot: string;
  prevHash: string;
  entryHash: string;
}

export interface SavedCustomBankParserSpec {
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
  mdrColumn?: string;
  netColumn?: string;
  defaultChannel?: PaymentChannel;
}

export interface TrustedPublisherKeyRecord {
  keyId: string;
  label: string;
  publicKeySpkiBase64: string;
  addedAtAd?: string;
}

export interface InstalledSignedPackRule {
  kind: 'CASH_LIMIT' | 'REQUIRE_BUYER_PAN' | 'REQUIRE_BATCH_EXPIRY' | 'MIN_ITEM_COUNT';
  code: string;
  title: string;
  severity: 'WARN' | 'BLOCK';
  thresholdNpr?: number;
  requireVat?: boolean;
  minCount?: number;
}

export interface InstalledSignedPackRecord {
  id: string;
  name: string;
  nameNe: string;
  version: string;
  slot:
    | 'INVOICE_VALIDATOR'
    | 'PRINT_TEMPLATE'
    | 'BANK_PARSER'
    | 'RULE_PACK'
    | 'LABEL_TEMPLATE'
    | 'ERP_IMPORTER';
  capabilities: string[];
  description?: string;
  descriptionNe?: string;
  publisherKeyId: string;
  publicKeySpkiBase64: string;
  signatureBase64: string;
  canonicalPayload: string;
  signatureVerified: boolean;
  installedAtAd: string;
  rules?: InstalledSignedPackRule[];
  footerLines?: string[];
}

export interface CompanyProfile {
  legalName: string;
  tradeName: string;
  branchName?: string;
  panVatNo: string;
  address: string;
  phone: string;
  fiscalYear: string;
  fiscalYearMode?: FiscalYearMode;
  manualFiscalYear?: string;
  activeDateAd?: string;
  irdAuthorizationRef: string;
  operatorName: string;
  terminalId?: string;
  cbmsApiUrl?: string;
  cbmsToken?: string;
  taxSlabScheme?: TaxSlabScheme;
  blockOverCreditLimit?: boolean;
  isVatRegistered?: boolean; // undefined/true = 13% VAT business; false = PAN-only (non-VAT)
  useWalletClearingAccount?: boolean; // optional GL 1025 transit clearing for QR/wallet settlements
  merchantQrImages?: Partial<Record<MerchantQrChannel, string>>;
  merchantEmvCoPayloads?: Partial<Record<MerchantQrChannel, string>>;
  defaultPrintFormat?: PrintFormatPreset;
  businessMode?: BusinessModePreset;
  invoiceDesign?: InvoiceDesignConfig;
  customFields?: CustomFieldDefinition[];
  shareTemplates?: ShareTemplateConfig;
  staffGuardrails?: StaffGuardrailsConfig;
  enabledPluginIds?: string[];
  customBankParsers?: SavedCustomBankParserSpec[];
  installedSignedPacks?: InstalledSignedPackRecord[];
  trustedPublisherKeys?: TrustedPublisherKeyRecord[];
  bankDetailsText?: string; // free-text bank account line used on share messages and printouts
  logoDataUrl?: string; // validated PNG/JPEG/WebP data URL (<= 250 KB)
  stampSignatureDataUrl?: string; // validated PNG/JPEG/WebP data URL (<= 250 KB)
  posQuickGrid?: PosQuickGridConfig;
  posHotkeys?: PosHotkeyConfig;
  lastBackupExportIso?: string;
}

export type RecurringCadence = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';
export type RecurringKind = 'TAX_INVOICE' | 'PURCHASE_TDS' | 'MANUAL_JOURNAL';

export interface RecurringInvoiceLineTemplate {
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  isVatExempt: boolean;
}

export interface RecurringJournalLineTemplate {
  accountCode: string;
  debit: number;
  credit: number;
  narration?: string;
}

export interface RecurringTemplate {
  id: string;
  name: string;
  kind: RecurringKind;
  cadence: RecurringCadence;
  dayOfMonth?: number;
  enabled: boolean;
  autoRemind: boolean;
  autoPostOnOpen?: boolean;
  nextDueDateAd: string;
  nextDueDateBs: string;
  lastPostedPeriodKey?: string;
  lastPostedAtIso?: string;
  lastPostedRef?: string;
  partyId?: string;
  paymentMode?: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT';
  invoiceLines?: RecurringInvoiceLineTemplate[];
  expenseAccountCode?: string;
  baseAmount?: number;
  vatApplicable?: boolean;
  tdsCategory?: TdsCategoryCode | 'NONE';
  paymentStatus?: 'PAID' | 'PAYABLE';
  journalNarration?: string;
  journalLines?: RecurringJournalLineTemplate[];
  createdAtIso: string;
}

export interface DaybookClosingRecord {
  id: string;
  dateAd: string;
  dateBs: string;
  fiscalYear: string;
  openingCash: number;
  cashSales: number;
  qrCollections: number;
  creditSales: number;
  cashPurchases: number;
  udharoReceipts: number;
  udharoPayments: number;
  expectedDrawerCash: number;
  countedDrawerCash: number;
  variance: number;
  varianceVoucherNo?: string;
  snapshotId?: string;
  note?: string;
  closedBy: string;
  closedAtIso: string;
}

export type AutoBackupSchedule = 'MANUAL' | 'ON_DAYBOOK_CLOSE' | 'DAILY' | 'EVERY_N_VOUCHERS';

export interface AutoBackupPolicy {
  schedule: AutoBackupSchedule;
  everyNVouchers?: number;
  maxSnapshots: number;
  lastAutoBackupIso?: string;
  vouchersSinceLastSnapshot?: number;
}

export interface KoshLedgerState {
  version: number;
  company: CompanyProfile;
  accounts: Account[];
  parties: Party[];
  inventory: InventoryItem[];
  godowns?: GodownDefinition[];
  stockTransferVouchers?: StockTransferVoucher[];
  parkedPosCarts?: ParkedPosCart[];
  taxRulePack?: TaxRulePack;
  stockMovements: StockMovement[];
  invoices: TaxInvoice[];
  quotations?: ProformaQuotation[];
  challans?: DeliveryChallan[];
  gatePasses?: GatePass[];
  vehicleEntries?: VehicleEntry[];
  creditNotes: CreditNote[];
  purchases: PurchaseBill[];
  purchaseOrders?: PurchaseOrder[];
  grnRecords?: GrnRecord[];
  debitNotes: PurchaseDebitNote[];
  udharoSettlements: UdharoSettlement[];
  crmFollowUps?: CrmFollowUpEntry[];
  pdcCheques?: ChequePdcRecord[];
  advances?: AdvanceDepositRecord[];
  fixedAssets: FixedAsset[];
  payrollRecords: PayrollRecord[];
  bankReconEntries: BankReconEntry[];
  journalEntries: JournalEntry[];
  closedFiscalYears?: ClosedFiscalYearRecord[];
  recurringTemplates?: RecurringTemplate[];
  daybookClosings?: DaybookClosingRecord[];
  autoBackupPolicy?: AutoBackupPolicy;
  importedBankRefs?: string[];
  verticalOps?: VerticalOpsStore;
  auditLogs: AuditLogEntry[];
  nextInvoiceSeqByFy: Record<string, number>;
  nextQuotationSeqByFy?: Record<string, number>;
  nextChallanSeqByFy?: Record<string, number>;
  nextGatePassSeqByFy?: Record<string, number>;
  nextVehicleEntrySeqByFy?: Record<string, number>;
  nextCreditNoteSeqByFy: Record<string, number>;
  nextDebitNoteSeqByFy: Record<string, number>;
  nextVoucherSeqByFy: Record<string, number>;
  nextPurchaseSeqByFy?: Record<string, number>;
  nextPoSeqByFy?: Record<string, number>;
  nextGrnSeqByFy?: Record<string, number>;
  nextUdharoSeqByFy?: Record<string, number>;
  nextAdvanceSeqByFy?: Record<string, number>;
  nextPayrollSeqByFy?: Record<string, number>;
  nextStockAdjSeqByFy?: Record<string, number>;
  nextTransferSeqByFy?: Record<string, number>;
  nextStockTransferVoucherSeqByFy?: Record<string, number>;
  nextPdcSeqByFy?: Record<string, number>;
  nextBankReconSeqByFy?: Record<string, number>;
  nextSkuSeq?: number;
  nextMovementSeq?: number;
  nextBatchSeq?: number;
  nextPartySeq?: number;
  nextAssetSeq?: number;
}
