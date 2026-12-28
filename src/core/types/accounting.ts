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
