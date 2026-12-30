export type FuelProductType = 'PETROL' | 'DIESEL' | 'LPG' | 'LUBRICANT' | 'EV_KWH';

export interface FuelPumpShiftRecord {
  id: string;
  shiftNo: string;
  dateAd: string;
  dateBs: string;
  shiftLabel: 'MORNING' | 'EVENING' | 'NIGHT';
  nozzleCode: string;
  fuelType: FuelProductType;
  operatorName: string;
  openingMeter: number;
  closingMeter: number;
  testingLiters: number;
  soldLiters: number;
  ratePerLiter: number;
  grossAmount: number;
  creditFleetAmount: number;
  digitalQrAmount: number;
  cashCollected: number;
  varianceAmount: number;
  tankDipLiters?: number;
  bookStockLiters?: number;
  shrinkageLiters?: number;
  note?: string;
  createdAtIso: string;
}

export interface FleetFuelLogEntry {
  id: string;
  logNo: string;
  dateAd: string;
  dateBs: string;
  vehicleNo: string;
  driverName: string;
  fuelType: FuelProductType;
  liters: number;
  ratePerLiter: number;
  totalCost: number;
  odometerStartKm?: number;
  odometerEndKm?: number;
  distanceKm?: number;
  efficiencyKmPerL?: number;
  linkedProjectId?: string;
  purpose: string;
  createdAtIso: string;
}

export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
export type ProjectCostCategory =
  | 'MATERIAL'
  | 'FUEL'
  | 'LABOR'
  | 'EQUIPMENT'
  | 'SUBCONTRACT'
  | 'OVERHEAD';

export interface ProjectBoqLine {
  id: string;
  code: string;
  description: string;
  unit: string;
  plannedQty: number;
  completedQty: number;
  unitRate: number;
}

export interface ConstructionProject {
  id: string;
  code: string;
  name: string;
  clientName: string;
  location: string;
  contractValue: number;
  budgetAmount: number;
  billedAmount: number;
  startDateBs: string;
  targetEndDateBs?: string;
  status: ProjectStatus;
  boqLines: ProjectBoqLine[];
  createdAtIso: string;
}

export interface ProjectCostEntry {
  id: string;
  projectId: string;
  entryNo: string;
  dateAd: string;
  dateBs: string;
  category: ProjectCostCategory;
  description: string;
  vendorOrParty?: string;
  quantity: number;
  unit: string;
  unitRate: number;
  totalCost: number;
  batchNo?: string;
  billRef?: string;
  createdAtIso: string;
}

export interface ProjectMusterEntry {
  id: string;
  projectId: string;
  dateAd: string;
  dateBs: string;
  crewLabel: string;
  workerCount: number;
  dailyWageRate: number;
  overtimeAmount: number;
  totalWage: number;
  paidStatus: 'PAID' | 'PAYABLE';
  createdAtIso: string;
}

export type RestaurantOrderChannel = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type RestaurantOrderStatus =
  | 'OPEN'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'BILLED'
  | 'CANCELLED';

export interface RestaurantOrderItem {
  id: string;
  name: string;
  category: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  note?: string;
  batchNo?: string;
}

export interface RestaurantOrder {
  id: string;
  orderNo: string;
  kotNo: string;
  dateAd: string;
  dateBs: string;
  channel: RestaurantOrderChannel;
  tableLabel: string;
  customerName?: string;
  status: RestaurantOrderStatus;
  items: RestaurantOrderItem[];
  subtotal: number;
  serviceCharge: number;
  vatAmount: number;
  totalAmount: number;
  paymentMode?: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT';
  createdAtIso: string;
  updatedAtIso: string;
}

export type BatchTraceEventType =
  | 'PROCURED'
  | 'PRODUCED'
  | 'TRANSFERRED'
  | 'CONSUMED'
  | 'SOLD'
  | 'EXPIRED'
  | 'WRITTEN_OFF';

export interface BatchTraceRecord {
  id: string;
  eventNo: string;
  dateAd: string;
  dateBs: string;
  batchNo: string;
  sku: string;
  itemName: string;
  eventType: BatchTraceEventType;
  qtyDelta: number;
  unit: string;
  unitCost: number;
  expiryDateAd?: string;
  sourceOrParty?: string;
  godownOrLocation?: string;
  linkedRef?: string;
  note?: string;
  createdAtIso: string;
}

export type DailyVerticalKind =
  | 'DAIRY_COLLECTION'
  | 'AUTO_WORKSHOP'
  | 'CLINIC_TOKEN'
  | 'HOTEL_FOLIO'
  | 'BAKERY_BATCH'
  | 'SCHOOL_FEE'
  | 'SALON_BOOKING';

export type DailyVerticalStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'SETTLED';

export interface DailyServiceRecord {
  id: string;
  recordNo: string;
  kind: DailyVerticalKind;
  dateAd: string;
  dateBs: string;
  partyOrCustomer: string;
  subject: string;
  quantity: number;
  unit: string;
  unitRate: number;
  amount: number;
  status: DailyVerticalStatus;
  referenceCode?: string;
  metricA?: number;
  metricB?: number;
  note?: string;
  createdAtIso: string;
}

export type VerticalVoucherSourceType =
  | 'FUEL_SHIFT'
  | 'RESTAURANT_ORDER'
  | 'PROJECT_COST'
  | 'PROJECT_MUSTER'
  | 'DAILY_SERVICE';

export type VerticalVoucherDraftStatus = 'PENDING' | 'POSTED' | 'DISMISSED';

export interface VerticalVoucherDraftLine {
  accountCode: string;
  debit: number;
  credit: number;
  narration?: string;
}

export interface VerticalVoucherDraft {
  id: string;
  draftNo: string;
  sourcePluginId: string;
  sourceEntityType: VerticalVoucherSourceType;
  sourceEntityRef: string;
  dateAd: string;
  dateBs: string;
  narration: string;
  totalAmount: number;
  lines: VerticalVoucherDraftLine[];
  status: VerticalVoucherDraftStatus;
  postedVoucherNo?: string;
  reviewedBy?: string;
  reviewedAtIso?: string;
  dismissReason?: string;
  createdAtIso: string;
}

export interface VerticalOpsStore {
  fuelShifts: FuelPumpShiftRecord[];
  fleetFuelLogs: FleetFuelLogEntry[];
  projects: ConstructionProject[];
  projectCosts: ProjectCostEntry[];
  projectMusters: ProjectMusterEntry[];
  restaurantOrders: RestaurantOrder[];
  batchTraces: BatchTraceRecord[];
  dailyRecords: DailyServiceRecord[];
  voucherDrafts?: VerticalVoucherDraft[];
  nextSeq: Record<string, number>;
}
