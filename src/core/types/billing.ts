import type { PaymentChannel, PaymentVerificationStatus } from './accounting';
import type { DeliveryInfo } from './logistics';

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
