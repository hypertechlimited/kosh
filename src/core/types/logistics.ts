export type DeliveryStatus = 'PENDING' | 'DISPATCHED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';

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

export type StockTransferStatus =
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'PARTIAL_RECEIVED'
  | 'CANCELLED';

export interface StockTransferLine {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  damagedShortQty: number;
  unitCost: number;
  batchNo?: string;
  batchExpiryAd?: string;
}

export interface StockTransferVoucher {
  id: string;
  transferNo: string; // e.g. STV-2083/84-0001
  fiscalYear: string;
  dateAd: string;
  dateBs: string;
  fromGodownId: string;
  fromGodownName: string;
  toGodownId: string;
  toGodownName: string;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  note?: string;
  status: StockTransferStatus;
  lines: StockTransferLine[];
  totalQty: number;
  totalEstimatedValue: number;
  dispatchedBy: string;
  dispatchedAtIso: string;
  receivedBy?: string;
  receivedAtIso?: string;
  receiveNote?: string;
  varianceVoucherNo?: string;
  cancelledBy?: string;
  cancelledAtIso?: string;
}

