export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';
export type Language = 'en' | 'ne';
export type TaxSlabScheme = 'FY_2083_84_UNIFIED' | 'FY_2082_83_CLASSIC';

export interface Account {
  code: string;
  name: string;
  nameNe: string;
  type: AccountType;
  normalBalance: 'DEBIT' | 'CREDIT';
  isSystem?: boolean;
}

export interface JournalLine {
  accountCode: string;
  debit: number; // NPR (2 decimal precision)
  credit: number; // NPR (2 decimal precision)
  partyId?: string;
  narration?: string;
}

export interface JournalEntry {
  id: string;
  voucherNo: string;
  dateAd: string; // YYYY-MM-DD
  dateBs: string; // YYYY-MM-DD (BS)
  fiscalYear: string; // e.g. '2083/84'
  sourceType:
    | 'OPENING'
    | 'TAX_INVOICE'
    | 'CREDIT_NOTE'
    | 'PURCHASE_TDS'
    | 'DEBIT_NOTE'
    | 'UDHARO_SETTLEMENT'
    | 'STOCK_ADJUSTMENT'
    | 'PAYROLL'
    | 'STATUTORY_DEPOSIT'
    | 'DEPRECIATION'
    | 'BANK_RECON'
    | 'CASH_RECON'
    | 'PDC_CHEQUE'
    | 'ADVANCE_DEPOSIT'
    | 'MANUAL_JOURNAL'
    | 'FISCAL_CLOSING';
  sourceId: string;
  referenceNo?: string;
  narration: string;
  lines: JournalLine[];
  createdAtIso: string;
  createdBy: string;
}

export type PartyRole = 'CUSTOMER' | 'SUPPLIER' | 'BOTH';

export type PriceTier = 'MRP' | 'RETAIL' | 'WHOLESALE' | 'DEALER' | 'VIP';

export interface Party {
  id: string;
  name: string;
  panVatNo: string; // 9-digit Nepal PAN/VAT or empty for retail cash
  isVatRegistered: boolean;
  role: PartyRole;
  phone: string;
  address: string;
  creditLimitNpr: number;
  priceTier?: PriceTier;
  salesman?: string;
  area?: string;
  customFields?: Record<string, string>;
}

export interface StockBatch {
  id: string;
  batchNo: string;
  expiryDateAd?: string; // YYYY-MM-DD
  qty: number; // in SKU base unit
  unitCost: number; // cost per base unit
  godownId?: string; // optional godown affinity for per-godown FEFO
}

export interface InventoryItem {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  unit: string; // base unit (e.g. Kg, Pcs, Sack)
  altUnit?: string; // bulk unit (e.g. Sack, Carton)
  conversionFactor?: number; // 1 altUnit = conversionFactor base units
  stockQty: number; // always tracked in base unit
  reorderLevel: number;
  weightedAvgCost: number; // NPR per base unit
  sellingPrice: number; // NPR per base unit (excl. VAT)
  tierPrices?: Partial<Record<PriceTier, number>>;
  hsCode?: string;
  rackLocation?: string;
  genericName?: string;
  customFields?: Record<string, string>;
  isVatExempt: boolean;
  preferredSupplierId?: string;
  batches?: StockBatch[];
  stockByGodown?: Record<string, number>;
}

export type GodownKind = 'RETAIL_STORE' | 'MAIN_GODOWN' | 'BRANCH_DEPOT' | 'TRANSIT_HOLD';

export interface GodownDefinition {
  id: string;
  name: string;
  location?: string;
  code?: string;
  kind?: GodownKind;
  managerName?: string;
  phone?: string;
  capacityNote?: string;
}

export interface StockMovement {
  id: string;
  dateAd: string;
  dateBs: string;
  itemId: string;
  sku: string;
  itemName: string;
  movementType:
    | 'OPENING'
    | 'PURCHASE_IN'
    | 'SALE_OUT'
    | 'CREDIT_NOTE_IN'
    | 'DEBIT_NOTE_OUT'
    | 'ADJUSTMENT_IN'
    | 'ADJUSTMENT_OUT'
    | 'GODOWN_TRANSFER';
  qtyDelta: number;
  unitCost: number;
  totalCost: number;
  referenceNo: string;
  batchNo?: string;
  godownId?: string;
  toGodownId?: string;
}

export interface InvoiceLine {
  id: string;
  itemId?: string;
  itemCode: string;
  hsCode?: string;
  description: string;
  unit: string; // billed unit (base or altUnit)
  quantity: number; // billed quantity
  baseQuantity?: number; // converted quantity in base unit
  unitPrice: number;
  discountAmount: number;
  isVatExempt: boolean;
  exciseRatePercent?: number;
  exciseAmount?: number;
  isHstApplicable?: boolean;
  hstAmount?: number;
  esfRatePercent?: number;
  esfAmount?: number;
  isExportSale?: boolean;
  taxableAmount: number;
  vatAmount: number;
  lineTotal: number;
  cogsUnitCost?: number; // exact weighted avg unit cost at time of sale
  cogsTotal?: number; // exact COGS posted for this line
  batchNo?: string;
  batchExpiryAd?: string;
}

export type CbmsSyncStatus = 'PENDING_SYNC' | 'SYNCED';

/** Portion of an invoice total settled as cash + bank/QR + udharo credit. */
export interface SplitPaymentBreakdown {
  cash: number;
  bankQr: number;
  udharo: number;
}

export type PaymentChannel =
  | 'CASH'
  | 'FONEPAY_QR'
  | 'ESEWA'
  | 'KHALTI'
  | 'IME_PAY'
  | 'CONNECTIPS'
  | 'CARD_POS'
  | 'BANK_TRANSFER'
  | 'CHEQUE';

export type MerchantQrChannel =
  | 'FONEPAY_QR'
  | 'ESEWA'
  | 'KHALTI'
  | 'IME_PAY'
  | 'CONNECTIPS'
  | 'BANK_TRANSFER';

export type PaymentVerificationStatus =
  | 'CAPTURED_LOCAL'
  | 'STATEMENT_MATCHED'
  | 'VERIFIED_BRIDGE';

export type ChequePdcStatus = 'IN_HAND' | 'DEPOSITED' | 'CLEARED' | 'BOUNCED';

export interface ChequePdcRecord {
  id: string;
  chequeNo: string;
  bankName: string;
  partyId: string;
  partyName: string;
  direction: 'RECEIVED' | 'ISSUED';
  issueDateAd: string;
  issueDateBs: string;
  maturityDateAd: string;
  maturityDateBs: string;
  fiscalYear: string;
  amount: number;
  status: ChequePdcStatus;
  linkedRef?: string;
  note?: string;
  bouncePenaltyNpr?: number;
  voucherNo?: string;
  clearedVoucherNo?: string;
  bouncedVoucherNo?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AdvanceDepositRecord {
  id: string;
  advanceNo: string;
  direction: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE';
  partyId: string;
  partyName: string;
  dateAd: string;
  dateBs: string;
  fiscalYear: string;
  amount: number;
  appliedAmount: number;
  remainingAmount: number;
  channel: PaymentChannel;
  referenceId?: string;
  note?: string;
  status: 'OPEN' | 'PARTIALLY_APPLIED' | 'APPLIED';
  voucherNo?: string;
  createdAtIso: string;
}

export type PrintFormatPreset = '80mm' | '58mm' | 'a5' | 'a4';

export type BusinessModePreset =
  | 'ALL'
  | 'KIRANA_RETAIL'
  | 'PHARMACY'
  | 'WHOLESALE_HARDWARE'
  | 'SERVICE_CONTRACTOR';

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

export type DeliveryStatus = 'PENDING' | 'DISPATCHED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';

export type FiscalYearMode = 'AUTO' | 'MANUAL';

export type VctsDocumentType =
  | 'TAX_INVOICE'
  | 'DELIVERY_CHALLAN'
  | 'STOCK_TRANSFER'
  | 'CUSTOMS_DECLARATION';

export type VctsStatus = 'DRAFT' | 'VCTS_READY' | 'IN_TRANSIT' | 'DELIVERED' | 'CLOSED';

export interface VctsMeta {
  docType: VctsDocumentType;
  trackingCode?: string;
  status: VctsStatus;
  transporterName?: string;
  transporterPan?: string;
  originAddress?: string;
  /** DRI multi-drop rule: list final destination FIRST, then preceding stops. */
  destinations: string[];
  vehicleType?: string;
  driverLicenseNo?: string;
  customsRefNo?: string;
  submittedAtIso?: string;
  closedAtIso?: string;
}

export type VehicleDirection = 'INWARD' | 'OUTWARD';

export type VehicleEntryStatus = 'INSIDE' | 'EXITED' | 'CANCELLED';

export interface VehicleEntry {
  id: string;
  entryNo: string; // e.g. VE-2083/84-0001
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  direction: VehicleDirection;
  status: VehicleEntryStatus;
  vehicleNo: string;
  vehicleType?: string;
  driverName?: string;
  driverPhone?: string;
  driverLicenseNo?: string;
  transporterName?: string;
  transporterPan?: string;
  partyId?: string;
  partyName: string;
  purpose: string;
  grossWeightKg?: number;
  tareWeightKg?: number;
  netWeightKg?: number;
  packageCount?: number;
  entryTimeIso: string;
  exitTimeIso?: string;
  linkedPoId?: string;
  linkedPoNo?: string;
  linkedGrnId?: string;
  linkedGrnNo?: string;
  linkedChallanId?: string;
  linkedChallanNo?: string;
  linkedGatePassId?: string;
  linkedGatePassNo?: string;
  linkedInvoiceId?: string;
  linkedBillNo?: string;
  remarks?: string;
  recordedBy: string;
  createdAtIso: string;
}

export interface DeliveryInfo {
  dispatchDateAd?: string;
  dispatchDateBs?: string;
  dispatchGodownId?: string;
  dispatchGodownName?: string;
  destinationAddress?: string;
  receiverName?: string;
  receiverPhone?: string;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  transporterName?: string;
  packageCount?: number;
  weightNote?: string;
  ewayOrRefNo?: string;
  deliveryNote?: string;
  status?: DeliveryStatus;
  deliveredAtIso?: string;
}

export type ChallanPurpose = 'SALES_DISPATCH' | 'STOCK_TRANSFER' | 'RETURNABLE_SAMPLE' | 'JOB_WORK';

export interface ChallanLine {
  id: string;
  itemId?: string;
  itemCode: string;
  hsCode?: string;
  description: string;
  unit: string;
  quantity: number;
  batchNo?: string;
  estimatedValue?: number;
}

export interface DeliveryChallan {
  id: string;
  challanNo: string; // e.g. DC-2083/84-0001
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  purpose: ChallanPurpose;
  linkedInvoiceId?: string;
  linkedBillNo?: string;
  partyId?: string;
  partyName: string;
  partyPan?: string;
  partyAddress?: string;
  partyPhone?: string;
  fromGodownId?: string;
  fromGodownName?: string;
  toGodownId?: string;
  toGodownName?: string;
  lines: ChallanLine[];
  totalPackages?: number;
  totalEstimatedValue: number;
  deliveryInfo: DeliveryInfo;
  status: 'DISPATCHED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';
  receivedByName?: string;
  receivedNote?: string;
  deliveredDateBs?: string;
  gatePassId?: string;
  gatePassNo?: string;
  vehicleEntryId?: string;
  vehicleEntryNo?: string;
  vcts?: VctsMeta;
  issuedBy: string;
  createdAtIso: string;
}

export interface GatePass {
  id: string;
  gatePassNo: string; // e.g. GP-2083/84-0001
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  exitTime?: string;
  exitTimeIso?: string;
  returnedAtIso?: string;
  receivedBackBy?: string;
  purpose: ChallanPurpose;
  returnable: boolean;
  expectedReturnDateBs?: string;
  linkedInvoiceId?: string;
  linkedBillNo?: string;
  linkedChallanId?: string;
  linkedChallanNo?: string;
  vehicleEntryId?: string;
  vehicleEntryNo?: string;
  partyName: string;
  fromGodownId?: string;
  fromGodownName?: string;
  destination: string;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  totalPackages?: number;
  lines: ChallanLine[];
  authorizedBy: string;
  securityRemark?: string;
  status: 'ISSUED' | 'EXITED' | 'RETURNED' | 'CANCELLED';
  createdAtIso: string;
}

export interface TaxInvoice {
  id: string;
  billNo: string; // e.g. INV-2083/84-0001 or T1-INV-2083/84-0001
  terminalId?: string;
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  partyId: string;
  customerName: string;
  customerPan: string;
  customerAddress?: string;
  paymentMode: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT' | 'SPLIT';
  paymentChannel?: PaymentChannel;
  paymentReferenceId?: string; // PRN / Txn ID / UTR / Card last-4
  paymentVerificationStatus?: PaymentVerificationStatus;
  qrClearingUsed?: boolean; // true when routed through GL 1025 Digital Wallet/QR Clearing
  isPanOnlyBill?: boolean;
  isAbbreviatedTaxInvoice?: boolean;
  splitBreakdown?: SplitPaymentBreakdown; // required when paymentMode === 'SPLIT'
  lines: InvoiceLine[];
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  nonTaxableAmount: number;
  vatAmount: number; // 13%
  excisableAmount?: number;
  exciseAmount?: number;
  hstTaxableAmount?: number;
  hstAmount?: number;
  esfBaseAmount?: number;
  esfAmount?: number;
  exportSalesAmount?: number;
  totalAmount: number;
  cogsAmount?: number;
  salesman?: string;
  area?: string;
  projectTag?: string;
  dispatchGodownId?: string;
  deliveryInfo?: DeliveryInfo;
  challanNo?: string;
  gatePassNo?: string;
  customFields?: Record<string, string>;
  status: 'ISSUED' | 'PARTIALLY_REVERSED' | 'REVERSED';
  reversedByCreditNoteId?: string;
  creditNoteIds?: string[];
  printCount: number; // 0 = never printed, 1 = original printed, 2+ = Copy of Original - (printCount - 1)
  lastPrintedIso?: string;
  cbmsStatus: CbmsSyncStatus;
  cbmsAckId?: string;
  cbmsSyncedAtIso?: string;
  enteredBy: string;
  createdAtIso: string;
}

export interface ProformaQuotation {
  id: string;
  quotationNo: string; // e.g. QT-2083/84-0001
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  validUntilAd?: string;
  validUntilBs?: string;
  partyId: string;
  customerName: string;
  customerPan: string;
  lines: InvoiceLine[];
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  nonTaxableAmount: number;
  vatAmount: number;
  totalAmount: number;
  note?: string;
  status: 'OPEN' | 'CONVERTED' | 'CANCELLED';
  convertedInvoiceId?: string;
  convertedBillNo?: string;
  convertedAtIso?: string;
  enteredBy: string;
  createdAtIso: string;
}

export interface CreditNoteLine {
  originalLineId: string;
  itemId?: string;
  itemCode: string;
  description: string;
  unit: string;
  quantity: number; // billed unit quantity returned
  baseQuantity?: number;
  unitPrice: number;
  discountAmount: number;
  isVatExempt: boolean;
  exciseAmount?: number;
  hstTaxableAmount?: number;
  hstAmount?: number;
  esfBaseAmount?: number;
  esfAmount?: number;
  isExportSale?: boolean;
  taxableAmount: number;
  vatAmount: number;
  lineTotal: number;
  cogsRestored: number;
}

export interface CreditNote {
  id: string;
  creditNoteNo: string; // e.g. CN-2083/84-0001
  fiscalYear: string;
  originalInvoiceId: string;
  originalBillNo: string;
  dateAd: string;
  dateBs: string;
  partyId: string;
  customerName: string;
  customerPan: string;
  reasonCode: 'GOODS_RETURNED' | 'DAMAGED_GOODS' | 'BILLING_ERROR' | 'PRICE_ADJUSTMENT';
  reasonDetail: string;
  isPartial?: boolean;
  lines?: CreditNoteLine[];
  taxableAmount: number;
  nonTaxableAmount: number;
  vatAmount: number;
  excisableAmount?: number;
  exciseAmount?: number;
  hstTaxableAmount?: number;
  hstAmount?: number;
  esfBaseAmount?: number;
  esfAmount?: number;
  exportSalesAmount?: number;
  totalAmount: number;
  cogsReversed?: number;
  cbmsStatus: CbmsSyncStatus;
  cbmsAckId?: string;
  cbmsSyncedAtIso?: string;
  enteredBy: string;
  createdAtIso: string;
}

export type TdsCategoryCode =
  | 'RENT_10'
  | 'SERVICE_VAT_1_5'
  | 'SERVICE_NON_VAT_15'
  | 'CONTRACT_1_5'
  | 'TRANSPORT_VAT_1_5'
  | 'TRANSPORT_NON_VAT_2_5'
  | 'DIVIDEND_5'
  | 'WINDFALL_25';

export interface TdsRule {
  code: TdsCategoryCode;
  label: string;
  ratePercent: number;
  headingCode: string; // IRD e-TDS Revenue Heading
  description: string;
}

export interface PurchaseBillLine {
  itemId?: string;
  sku?: string;
  description?: string;
  unit?: string;
  qty?: number;
  baseQty?: number;
  baseAmount: number;
  expenseAccountCode?: string;
  landedCostAmount?: number;
  batchNo?: string;
  expiryDateAd?: string;
  godownId?: string;
  isVatApplicable?: boolean;
}

export interface PurchaseBill {
  id: string;
  billRefNo: string;
  supplierInvoiceNo: string;
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  partyId: string;
  supplierName: string;
  supplierPan: string;
  expenseAccountCode: string;
  inventoryItemId?: string;
  inventoryQty?: number;
  inventoryQtyReturned?: number;
  landedCostAmount?: number;
  landedCostAccountCode?: '1010' | '1020';
  godownId?: string;
  lines?: PurchaseBillLine[];
  baseAmount: number;
  vatAmount: number; // 13% if VAT bill, 0 otherwise
  grossAmount: number;
  tdsCategory: TdsCategoryCode | 'NONE';
  tdsRatePercent: number;
  tdsAmount: number;
  tdsReversedAmount?: number;
  netPayable: number;
  returnedAmount?: number;
  debitNoteIds?: string[];
  tdsDueDateBs: string;
  paymentStatus: 'PAID' | 'PAYABLE';
  paymentMethod?: 'CASH' | 'BANK' | 'PAYABLE';
  tdsDeposited: boolean;
  enteredBy: string;
  createdAtIso: string;
}

export interface PurchaseDebitNote {
  id: string;
  debitNoteNo: string; // DN-2083/84-0001
  fiscalYear: string;
  originalPurchaseId: string;
  originalBillRefNo: string;
  dateAd: string;
  dateBs: string;
  partyId: string;
  supplierName: string;
  supplierPan: string;
  reasonDetail: string;
  baseAmount: number;
  vatAmount: number;
  totalAmount: number;
  reversedTdsAmount?: number;
  tdsCreditAdjustmentNote?: string;
  inventoryItemId?: string;
  inventoryQtyReturned?: number;
  godownId?: string;
  enteredBy: string;
  createdAtIso: string;
}

export interface UdharoSettlement {
  id: string;
  receiptNo: string;
  dateAd: string;
  dateBs: string;
  fiscalYear: string;
  partyId: string;
  partyName: string;
  direction: 'RECEIPT_FROM_CUSTOMER' | 'PAYMENT_TO_SUPPLIER';
  amount: number;
  method: 'CASH' | 'BANK_QR' | 'CHEQUE';
  paymentChannel?: PaymentChannel;
  referenceId?: string;
  referenceNote: string;
  enteredBy: string;
  createdAtIso: string;
}

export type TaxAssetPool = 'A' | 'B' | 'C' | 'D' | 'E';

export interface FixedAsset {
  id: string;
  assetCode: string;
  name: string;
  pool: TaxAssetPool;
  ratePercent: number;
  acquiredDateAd: string;
  acquiredDateBs: string;
  costBasis: number;
  accumulatedDepreciation: number;
  usefulLifeYears?: number; // for Pool E SLM
  isDisposed?: boolean;
  disposedDateAd?: string;
  disposedDateBs?: string;
  disposalProceeds?: number;
}

export interface PayrollRecord {
  id: string;
  payrollNo: string;
  dateAd: string;
  dateBs: string;
  fiscalYear: string;
  employeeName: string;
  panNo: string;
  isSsfEnrolled: boolean;
  isFemaleResident: boolean;
  taxSlabScheme?: TaxSlabScheme;
  annualGrossSalary: number;
  annualRetirementContribution: number;
  monthlyGross: number;
  monthlyRetirementEmployer: number;
  monthlyRetirementEmployee: number;
  monthlySalaryTds: number;
  monthlyNetPay: number;
  tdsDeposited?: boolean;
  tdsDepositedDateBs?: string;
  tdsChallanNo?: string;
  ssfDeposited?: boolean;
  ssfDepositedDateBs?: string;
  ssfChallanNo?: string;
}

export interface BankReconEntry {
  id: string;
  dateAd: string;
  dateBs: string;
  channel:
    | 'FONEPAY_QR'
    | 'ESEWA'
    | 'KHALTI'
    | 'IME_PAY'
    | 'CONNECTIPS'
    | 'CARD_POS'
    | 'BANK_TRANSFER'
    | 'BANK_DEPOSIT';
  referenceId: string;
  grossSettlement: number;
  mdrFee: number;
  netCredited: number;
  matchedVoucherNo?: string;
  linkedDocNo?: string;
}

export interface CbmPayloadPreview {
  username: string;
  password: string;
  seller_pan: string;
  buyer_pan: string;
  buyer_name: string;
  fiscal_year: string;
  invoice_number: string;
  invoice_date: string;
  total_sales: number;
  taxable_sales_vat: number;
  vat: number;
  excisable_amount: number;
  excise: number;
  taxable_sales_hst: number;
  hst: number;
  amount_for_esf: number;
  esf: number;
  export_sales: number;
  tax_exempted_sales: number;
  isrealtime: boolean;
  datetimeClient: string;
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
  | 'CRM_FOLLOW_UP_RESOLVED';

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
    | 'PLUGIN'
    | 'SYSTEM';
  entityRef: string;
  actor: string;
  summary: string;
  payloadSnapshot: string;
  prevHash: string;
  entryHash: string;
}

export interface MaterializedViewRow {
  fiscalYear: string;
  billNo: string;
  documentType: 'TAX_INVOICE' | 'CREDIT_NOTE';
  customerName: string;
  customerPan: string;
  billDateAd: string;
  billDateBs: string;
  amount: number;
  discount: number;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
  syncedWithIrd: boolean;
  isPrinted: boolean;
  isActive: boolean;
  printedTime: string;
  enteredBy: string;
}

export interface ClosedFiscalYearRecord {
  fiscalYear: string;
  nextFiscalYear: string;
  closedDateBs: string;
  closedDateAd: string;
  closingVoucherNo: string;
  netProfitTransferred: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  closedBy: string;
  closedAtIso: string;
  appliedTaxRulePack?: {
    packId: string;
    effectiveFy: string;
    trustLevel: TaxRulePackTrustLevel;
  };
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
  lastBackupExportIso?: string;
}

export interface PurchaseOrderLine {
  id: string;
  itemId?: string;
  sku: string;
  description: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
  isVatApplicable: boolean;
}

export type PurchaseOrderStatus = 'OPEN' | 'PARTIAL_GRN' | 'RECEIVED' | 'BILLED' | 'CANCELLED';

export interface PurchaseOrder {
  id: string;
  poNo: string;
  dateAd: string;
  dateBs: string;
  expectedDateAd?: string;
  fiscalYear: string;
  partyId: string;
  supplierName: string;
  supplierPan: string;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  estimatedSubtotal: number;
  estimatedVat: number;
  estimatedTotal: number;
  note?: string;
  createdBy: string;
  createdAtIso: string;
}

export interface GrnLine {
  poLineId: string;
  itemId?: string;
  sku: string;
  description: string;
  unit: string;
  receivedQty: number;
  unitCost: number;
  isVatApplicable: boolean;
}

export interface GrnRecord {
  id: string;
  grnNo: string;
  poId: string;
  poNo: string;
  dateAd: string;
  dateBs: string;
  fiscalYear: string;
  partyId: string;
  supplierName: string;
  lines: GrnLine[];
  totalValue: number;
  billedPurchaseId?: string;
  billedRefNo?: string;
  note?: string;
  receivedBy: string;
  createdAtIso: string;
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

export interface TaxSlabRuleEntry {
  /** Maximum NPR width of this income band, or null for unlimited top bracket. */
  limitWidthNpr: number | null;
  rate: number; // e.g. 0.01, 0.1, 0.2, 0.27, 0.29
}

export type TaxRulePackTrustLevel = 'VERIFIED_BUILTIN' | 'CUSTOM_UNVERIFIED';

export interface TaxRuleVerificationVector {
  label: string;
  annualGrossSalary: number;
  isMarriedCouple?: boolean;
  isSsfEnrolled?: boolean;
  isFemaleResident?: boolean;
  annualRetirementContribution?: number;
  taxSlabScheme?: TaxSlabScheme;
  expectedNetAnnualTax: number;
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
  slot: 'INVOICE_VALIDATOR' | 'PRINT_TEMPLATE' | 'BANK_PARSER';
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

export interface TaxRulePack {
  version: 1;
  packId: string;
  title: string;
  effectiveFy: string;
  updatedAtIso: string;
  trustLevel?: TaxRulePackTrustLevel;
  verificationVectors?: TaxRuleVerificationVector[];
  unifiedSalarySlabs: TaxSlabRuleEntry[];
  classicSingleSlabs: TaxSlabRuleEntry[];
  classicMarriedSlabs: TaxSlabRuleEntry[];
  femaleRebateRate: number;
  tdsRates: Partial<Record<TdsCategoryCode, number>>;
}

export type CrmFollowUpChannel = 'PHONE' | 'WHATSAPP' | 'VISIT' | 'EMAIL';

export type CrmFollowUpOutcome = 'PROMISED' | 'NO_ANSWER' | 'DISPUTED' | 'PAID' | 'FOLLOW_UP';

export interface CrmFollowUpEntry {
  id: string;
  partyId: string;
  partyName: string;
  dateAd: string;
  dateBs: string;
  channel: CrmFollowUpChannel;
  outcome: CrmFollowUpOutcome;
  summary: string;
  promisedAmountNpr?: number;
  nextFollowUpDateAd?: string;
  resolved: boolean;
  actor: string;
  createdAtIso: string;
}

export interface KoshLedgerState {
  version: number;
  company: CompanyProfile;
  accounts: Account[];
  parties: Party[];
  inventory: InventoryItem[];
  godowns?: GodownDefinition[];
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
  nextPdcSeqByFy?: Record<string, number>;
  nextBankReconSeqByFy?: Record<string, number>;
  nextSkuSeq?: number;
  nextMovementSeq?: number;
  nextBatchSeq?: number;
  nextPartySeq?: number;
  nextAssetSeq?: number;
}
