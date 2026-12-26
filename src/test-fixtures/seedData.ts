import { DEFAULT_NEPAL_ACCOUNTS } from '../core/doubleEntry';
import {
  appendAuditLog,
  issueCreditNote,
  issueTaxInvoice,
  recordInvoicePrint,
  recordPurchaseWithTds,
  settleUdharo,
} from '../core/irdEngine';
import { postPayrollRecord, recordBankRecon } from '../core/nepalTaxSuite';
import { FixedAsset, InventoryItem, KoshLedgerState, StockMovement } from '../core/types';

const OPENING_INVENTORY: InventoryItem[] = [
  {
    id: 'sku_rice_25',
    sku: 'RICE-25',
    name: 'Thakali Long Grain Basmati 25kg',
    unit: 'Sack',
    altUnit: 'Bora-5',
    conversionFactor: 5,
    stockQty: 40, // 40 * 2400 = 96,000
    reorderLevel: 10,
    weightedAvgCost: 2400,
    sellingPrice: 3100,
    isVatExempt: false,
  },
  {
    id: 'sku_oil_15',
    sku: 'OIL-15',
    name: 'Refined Sunflower Oil 15L Tin',
    unit: 'Tin',
    stockQty: 25, // 25 * 2800 = 70,000
    reorderLevel: 8,
    weightedAvgCost: 2800,
    sellingPrice: 3450,
    isVatExempt: false,
    batches: [
      { id: 'b_oil_1', batchNo: 'LOT-OIL-83A', expiryDateAd: '2027-01-10', qty: 10, unitCost: 2800 },
      { id: 'b_oil_2', batchNo: 'LOT-OIL-83B', expiryDateAd: '2027-01-12', qty: 15, unitCost: 2800 },
    ],
  },
  {
    id: 'sku_lentil_05',
    sku: 'LENTIL-05',
    name: 'Mustang Organic Dal 5kg',
    unit: 'Pack',
    altUnit: 'Bale',
    conversionFactor: 6,
    stockQty: 50, // 50 * 720 = 36,000
    reorderLevel: 12,
    weightedAvgCost: 720,
    sellingPrice: 920,
    isVatExempt: true,
  },
  {
    id: 'sku_tea_01',
    sku: 'TEA-01',
    name: 'Ilam Orthodox Tea Box',
    unit: 'Box',
    altUnit: 'Carton',
    conversionFactor: 10,
    stockQty: 20, // 20 * 1850 = 37,000
    reorderLevel: 5,
    weightedAvgCost: 1850,
    sellingPrice: 2400,
    isVatExempt: false,
  },
  {
    id: 'sku_flour_50',
    sku: 'FLOUR-50',
    name: 'Maida Refined Flour 50kg',
    unit: 'Sack',
    stockQty: 15, // 15 * 2200 = 33,000
    reorderLevel: 10,
    weightedAvgCost: 2200,
    sellingPrice: 2850,
    isVatExempt: false,
  },
  {
    id: 'sku_sugar_50',
    sku: 'SUGAR-50',
    name: 'Refined Cane Sugar 50kg',
    unit: 'Sack',
    stockQty: 10, // 10 * 3500 = 35,000
    reorderLevel: 6,
    weightedAvgCost: 3500,
    sellingPrice: 4400,
    isVatExempt: false,
  },
  {
    id: 'sku_ghee_01',
    sku: 'GHEE-01',
    name: 'DDC Cow Ghee 1L Jar',
    unit: 'Jar',
    altUnit: 'Case',
    conversionFactor: 12,
    stockQty: 33, // 33 * 1000 = 33,000 -> Total opening stock = 3,40,000
    reorderLevel: 10,
    weightedAvgCost: 1000,
    sellingPrice: 1250,
    isVatExempt: false,
    batches: [
      { id: 'b_ghee_1', batchNo: 'LOT-GH-01', expiryDateAd: '2026-12-28', qty: 12, unitCost: 1000 },
      { id: 'b_ghee_2', batchNo: 'LOT-GH-02', expiryDateAd: '2027-07-15', qty: 21, unitCost: 1000 },
    ],
  },
];

const OPENING_FIXED_ASSETS: FixedAsset[] = [
  {
    id: 'fa_pos_terminal',
    assetCode: 'FA-B-001',
    name: 'POS Terminal, Thermal Printer & Server',
    pool: 'B',
    ratePercent: 25,
    acquiredDateAd: '2026-07-17',
    acquiredDateBs: '2083-04-01',
    costBasis: 85000,
    accumulatedDepreciation: 0,
  },
  {
    id: 'fa_delivery_van',
    assetCode: 'FA-C-002',
    name: 'Kirana Delivery Mini-Van',
    pool: 'C',
    ratePercent: 20,
    acquiredDateAd: '2026-07-17',
    acquiredDateBs: '2083-04-01',
    costBasis: 450000,
    accumulatedDepreciation: 0,
  },
];

export function createInitialKoshState(): KoshLedgerState {
  const openingDateAd = '2026-07-17'; // Shrawan 1, 2083 (FY Start)
  const openingDateBs = '2083-04-01';

  const openingMovements: StockMovement[] = OPENING_INVENTORY.map((item, i) => ({
    id: `mov_open_${i + 1}`,
    dateAd: openingDateAd,
    dateBs: openingDateBs,
    itemId: item.id,
    sku: item.sku,
    itemName: item.name,
    movementType: 'OPENING',
    qtyDelta: item.stockQty,
    unitCost: item.weightedAvgCost,
    totalCost: item.stockQty * item.weightedAvgCost,
    referenceNo: 'OP-2083/84-0001',
  }));

  let state: KoshLedgerState = {
    version: 3,
    company: {
      legalName: 'Himalayan Kirana & Traders Pvt. Ltd.',
      tradeName: 'Himalayan Traders',
      panVatNo: '604829135',
      address: 'New Road-22, Kathmandu, Nepal',
      phone: '+977-01-4228910',
      fiscalYear: '2083/84',
      activeDateAd: '2026-12-17',
      irdAuthorizationRef: 'IRD-CBMS-LOCAL-2083',
      operatorName: 'Suman Adhikari',
      terminalId: '',
      taxSlabScheme: 'FY_2083_84_UNIFIED',
      blockOverCreditLimit: false,
    },
    accounts: DEFAULT_NEPAL_ACCOUNTS,
    parties: [
      {
        id: 'p_sagarmatha',
        name: 'Sagarmatha Mart Pvt. Ltd.',
        panVatNo: '601928374',
        isVatRegistered: true,
        role: 'CUSTOMER',
        phone: '9851120490',
        address: 'Baneshwor, Kathmandu',
        creditLimitNpr: 250000,
      },
      {
        id: 'p_pokhara_agro',
        name: 'Pokhara Agro Distributors',
        panVatNo: '302849102',
        isVatRegistered: true,
        role: 'BOTH',
        phone: '9846019283',
        address: 'Prithvi Chowk, Pokhara',
        creditLimitNpr: 180000,
      },
      {
        id: 'p_walkin',
        name: 'Retail Walk-in Customer',
        panVatNo: '',
        isVatRegistered: false,
        role: 'CUSTOMER',
        phone: '-',
        address: 'Counter Sales',
        creditLimitNpr: 0,
      },
      {
        id: 'p_ktm_plaza',
        name: 'Kathmandu Plaza Realty',
        panVatNo: '600491823',
        isVatRegistered: false,
        role: 'SUPPLIER',
        phone: '9801122334',
        address: 'New Road, Kathmandu',
        creditLimitNpr: 0,
      },
      {
        id: 'p_everest_audit',
        name: 'Everest Tax & Advisory Associates',
        panVatNo: '605129048',
        isVatRegistered: true,
        role: 'SUPPLIER',
        phone: '9851099887',
        address: 'Putalisadak, Kathmandu',
        creditLimitNpr: 0,
      },
    ],
    inventory: OPENING_INVENTORY.map((i) => ({
      ...i,
      batches: i.batches ? i.batches.map((b) => ({ ...b })) : undefined,
    })),
    stockMovements: openingMovements,
    invoices: [],
    creditNotes: [],
    purchases: [],
    debitNotes: [],
    udharoSettlements: [],
    fixedAssets: OPENING_FIXED_ASSETS.map((fa) => ({ ...fa })),
    payrollRecords: [],
    bankReconEntries: [],
    journalEntries: [
      {
        id: 'je_opening_2083',
        voucherNo: 'OP-2083/84-0001',
        dateAd: openingDateAd,
        dateBs: openingDateBs,
        fiscalYear: '2083/84',
        sourceType: 'OPENING',
        sourceId: 'opening',
        narration: 'Opening Balance Shrawan 1, 2083 BS',
        lines: [
          { accountCode: '1010', debit: 85000, credit: 0, narration: 'Opening Cash' },
          { accountCode: '1020', debit: 425000, credit: 0, narration: 'Opening Bank (Nabil)' },
          { accountCode: '1300', debit: 340000, credit: 0, narration: 'Opening Stock (7 SKUs)' },
          { accountCode: '1400', debit: 535000, credit: 0, narration: 'Opening Fixed Assets (Pools B & C)' },
          { accountCode: '3010', debit: 0, credit: 1385000, narration: 'Owner Capital' },
        ],
        createdAtIso: '2026-07-17T09:00:00.000Z',
        createdBy: 'Suman Adhikari',
      },
    ],
    auditLogs: [],
    nextInvoiceSeqByFy: { '2083/84': 1 },
    nextCreditNoteSeqByFy: { '2083/84': 1 },
    nextDebitNoteSeqByFy: { '2083/84': 1 },
    nextVoucherSeqByFy: { '2083/84': 1 },
  };

  state.auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: '2026-07-17T09:00:00.000Z',
    dateBs: openingDateBs,
    action: 'SEED_LEDGER',
    entityType: 'SYSTEM',
    entityRef: 'OP-2083/84-0001',
    actor: 'Suman Adhikari',
    summary: 'Initialized FY 2083/84 opening ledger for Himalayan Kirana & Traders Pvt. Ltd.',
    payloadSnapshot: JSON.stringify({ capital: 1385000, pan: '604829135' }),
  });

  // Restock purchase from Pokhara Agro Distributors (adds Flour 50 sacks + NPR 3,500 landed freight)
  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-05',
    partyId: 'p_pokhara_agro',
    supplierInvoiceNo: 'PAD-83-419',
    expenseAccountCode: '1300',
    inventoryItemId: 'sku_flour_50',
    inventoryQty: 50,
    landedCostAmount: 3500,
    baseAmount: 145000,
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
    timestampIso: '2026-12-05T12:00:00.000Z',
  }).state;

  // Invoice 1 (Synced to CBMS, Printed once as Original; FEFO uses LOT-OIL-83A first)
  const r1 = issueTaxInvoice(state, {
    dateAd: '2026-12-08',
    partyId: 'p_sagarmatha',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: true,
    timestampIso: '2026-12-08T10:15:00.000Z',
    lines: [
      { itemId: 'sku_rice_25', itemCode: 'RICE-25', description: 'Thakali Long Grain Basmati 25kg', unit: 'Sack', quantity: 20, unitPrice: 3100, discountAmount: 1000 },
      { itemId: 'sku_oil_15', itemCode: 'OIL-15', description: 'Refined Sunflower Oil 15L Tin', unit: 'Tin', quantity: 10, unitPrice: 3450 },
    ],
  });
  state = recordInvoicePrint(r1.state, r1.invoice.id, '2026-12-08T10:16:00.000Z').state;

  // Invoice 2 (Cash/QR retail, Synced)
  const r2 = issueTaxInvoice(state, {
    dateAd: '2026-12-11',
    partyId: 'p_walkin',
    paymentMode: 'BANK_QR',
    isOnline: true,
    timestampIso: '2026-12-11T14:22:00.000Z',
    lines: [
      { itemId: 'sku_lentil_05', itemCode: 'LENTIL-05', description: 'Mustang Organic Dal 5kg', unit: 'Pack', quantity: 15, unitPrice: 920, isVatExempt: true },
      { itemId: 'sku_tea_01', itemCode: 'TEA-01', description: 'Ilam Orthodox Tea Box', unit: 'Box', quantity: 8, unitPrice: 2400 },
    ],
  });
  state = recordInvoicePrint(r2.state, r2.invoice.id, '2026-12-11T14:23:00.000Z').state;

  // Invoice 3 (Reversed by Credit Note 1 to demonstrate IRD no-delete compliance & exact COGS restoration)
  const r3 = issueTaxInvoice(state, {
    dateAd: '2026-12-12',
    partyId: 'p_pokhara_agro',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: true,
    timestampIso: '2026-12-12T11:05:00.000Z',
    lines: [
      { itemId: 'sku_flour_50', itemCode: 'FLOUR-50', description: 'Maida Refined Flour 50kg', unit: 'Sack', quantity: 12, unitPrice: 2950 },
    ],
  });
  state = issueCreditNote(r3.state, {
    originalInvoiceId: r3.invoice.id,
    dateAd: '2026-12-13',
    reasonCode: 'BILLING_ERROR',
    reasonDetail: 'Wrong party rate applied; re-billed on INV-0004',
    isOnline: true,
    timestampIso: '2026-12-13T09:40:00.000Z',
  }).state;

  // Invoice 4 (Corrected bill, Pending CBMS Sync)
  const r4 = issueTaxInvoice(state, {
    dateAd: '2026-12-15',
    partyId: 'p_pokhara_agro',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: false,
    timestampIso: '2026-12-15T16:10:00.000Z',
    lines: [
      { itemId: 'sku_flour_50', itemCode: 'FLOUR-50', description: 'Maida Refined Flour 50kg', unit: 'Sack', quantity: 12, unitPrice: 2850 },
      { itemId: 'sku_sugar_50', itemCode: 'SUGAR-50', description: 'Refined Cane Sugar 50kg', unit: 'Sack', quantity: 6, unitPrice: 4400 },
    ],
  });
  state = recordInvoicePrint(r4.state, r4.invoice.id, '2026-12-15T16:11:00.000Z').state;

  // Invoice 5 (Pending CBMS Sync today 2083-09-02; FEFO depletes LOT-GH-01 and takes 12 from LOT-GH-02)
  const r5 = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_sagarmatha',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: false,
    timestampIso: '2026-12-17T10:30:00.000Z',
    lines: [
      { itemId: 'sku_ghee_01', itemCode: 'GHEE-01', description: 'DDC Cow Ghee 1L Jar', unit: 'Jar', quantity: 24, unitPrice: 1250 },
    ],
  });
  state = r5.state;

  // Overhead bills with TDS
  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-10',
    partyId: 'p_ktm_plaza',
    supplierInvoiceNo: 'RENT-MANGSIR-83',
    expenseAccountCode: '5020',
    baseAmount: 55000,
    hasVatInvoice: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAID',
    timestampIso: '2026-12-10T15:00:00.000Z',
  }).state;

  state = recordPurchaseWithTds(state, {
    dateAd: '2026-12-14',
    partyId: 'p_everest_audit',
    supplierInvoiceNo: 'ETA-2083-092',
    expenseAccountCode: '5030',
    baseAmount: 30000,
    hasVatInvoice: true,
    tdsCategory: 'SERVICE_VAT_1_5',
    paymentStatus: 'PAID',
    timestampIso: '2026-12-14T16:45:00.000Z',
  }).state;

  // Partial Udharo collection from Sagarmatha Mart + Fonepay Bank Recon
  state = settleUdharo(state, {
    dateAd: '2026-12-16',
    partyId: 'p_sagarmatha',
    direction: 'RECEIPT_FROM_CUSTOMER',
    amount: 50000,
    method: 'BANK_QR',
    referenceNote: 'Fonepay settlement against INV-0001',
    timestampIso: '2026-12-16T11:20:00.000Z',
  }).state;

  state = recordBankRecon(state, {
    dateAd: '2026-12-16',
    channel: 'FONEPAY_QR',
    referenceId: 'FP-830901-882',
    grossSettlement: 50000,
    mdrFee: 250,
    timestampIso: '2026-12-16T18:00:00.000Z',
  }).state;

  // Sample Mangsir 2083 Payroll (SSF Enrolled)
  state = postPayrollRecord(state, {
    dateAd: '2026-12-15',
    employeeName: 'Bikash Tamang (Store Supervisor)',
    panNo: '108492014',
    isMarriedCouple: false,
    isSsfEnrolled: true,
    isFemaleResident: false,
    annualGrossSalary: 840000, // NPR 70,000/month
    annualRetirementContribution: 186000, // 31% on basic
    annualLifeInsurancePremium: 25000,
    annualHealthInsurancePremium: 0,
    timestampIso: '2026-12-15T17:30:00.000Z',
  }).state;

  return state;
}
