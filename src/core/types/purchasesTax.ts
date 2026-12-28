import type { TaxSlabScheme } from './accounting';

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
