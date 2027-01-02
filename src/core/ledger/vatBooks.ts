import type {
  CreditNote,
  KoshLedgerState,
  PurchaseBill,
  PurchaseDebitNote,
  TaxInvoice,
} from '../types';
import { roundPaisa } from './constantsAndGuards';

export interface MonthlyVatMaskebariReport {
  fiscalYear: string;
  bsMonthPrefix: string | 'ALL';
  salesTaxable: number;
  salesExempt: number;
  salesExport: number;
  exciseDutyNet: number;
  hstEsfNet: number;
  outputVatGross: number;
  creditNotesTaxable: number;
  creditNotesVat: number;
  netTaxableSales: number;
  netOutputVat: number;
  purchasesTaxable: number;
  purchasesNonVatOrExempt: number;
  inputVatGross: number;
  debitNotesBaseVat: number;
  debitNotesVat: number;
  netTaxablePurchases: number;
  netInputVat: number;
  netVatPayable: number;
  invoiceCount: number;
  creditNoteCount: number;
  purchaseCount: number;
  debitNoteCount: number;
}

export function computeMonthlyVatMaskebari(
  state: KoshLedgerState,
  fiscalYear: string,
  bsMonthPrefix?: string
): MonthlyVatMaskebariReport {
  const matchPeriod = (fy: string, dateBs: string) =>
    fy === fiscalYear && (!bsMonthPrefix || bsMonthPrefix === 'ALL' || dateBs.startsWith(bsMonthPrefix));

  const invs = state.invoices.filter((i) => matchPeriod(i.fiscalYear, i.dateBs));
  const cns = state.creditNotes.filter((c) => matchPeriod(c.fiscalYear, c.dateBs));
  const purs = state.purchases.filter((p) => matchPeriod(p.fiscalYear, p.dateBs));
  const dns = (state.debitNotes ?? []).filter((d) => matchPeriod(d.fiscalYear, d.dateBs));

  const salesTaxable = roundPaisa(invs.reduce((s, i) => s + i.taxableAmount, 0));
  const salesExemptGross = roundPaisa(
    invs.reduce(
      (s, i) => s + i.nonTaxableAmount + (i.hstTaxableAmount ?? 0) + (i.esfBaseAmount ?? 0),
      0
    )
  );
  const salesExportGross = roundPaisa(invs.reduce((s, i) => s + (i.exportSalesAmount ?? 0), 0));
  const outputVatGross = roundPaisa(invs.reduce((s, i) => s + i.vatAmount, 0));
  const exciseGross = roundPaisa(invs.reduce((s, i) => s + (i.exciseAmount ?? 0), 0));
  const hstEsfGross = roundPaisa(
    invs.reduce((s, i) => s + (i.hstAmount ?? 0) + (i.esfAmount ?? 0), 0)
  );

  const creditNotesTaxable = roundPaisa(cns.reduce((s, c) => s + c.taxableAmount, 0));
  const creditNotesExempt = roundPaisa(
    cns.reduce(
      (s, c) => s + c.nonTaxableAmount + (c.hstTaxableAmount ?? 0) + (c.esfBaseAmount ?? 0),
      0
    )
  );
  const creditNotesExport = roundPaisa(cns.reduce((s, c) => s + (c.exportSalesAmount ?? 0), 0));
  const creditNotesVat = roundPaisa(cns.reduce((s, c) => s + c.vatAmount, 0));
  const creditNotesExcise = roundPaisa(cns.reduce((s, c) => s + (c.exciseAmount ?? 0), 0));
  const creditNotesHstEsf = roundPaisa(
    cns.reduce((s, c) => s + (c.hstAmount ?? 0) + (c.esfAmount ?? 0), 0)
  );

  const netTaxableSales = roundPaisa(salesTaxable - creditNotesTaxable);
  const netOutputVat = roundPaisa(outputVatGross - creditNotesVat);

  const purchasesTaxable = roundPaisa(purs.filter((p) => p.vatAmount > 0).reduce((s, p) => s + p.baseAmount, 0));
  const purchasesNonVatOrExempt = roundPaisa(purs.filter((p) => p.vatAmount === 0).reduce((s, p) => s + p.baseAmount, 0));
  const inputVatGross = roundPaisa(purs.reduce((s, p) => s + p.vatAmount, 0));

  const debitNotesBaseVat = roundPaisa(dns.filter((d) => d.vatAmount > 0).reduce((s, d) => s + d.baseAmount, 0));
  const debitNotesVat = roundPaisa(dns.reduce((s, d) => s + d.vatAmount, 0));

  const netTaxablePurchases = roundPaisa(purchasesTaxable - debitNotesBaseVat);
  const netInputVat = roundPaisa(inputVatGross - debitNotesVat);
  const netVatPayable = roundPaisa(netOutputVat - netInputVat);

  return {
    fiscalYear,
    bsMonthPrefix: bsMonthPrefix || 'ALL',
    salesTaxable,
    salesExempt: roundPaisa(salesExemptGross - creditNotesExempt),
    salesExport: roundPaisa(salesExportGross - creditNotesExport),
    exciseDutyNet: roundPaisa(exciseGross - creditNotesExcise),
    hstEsfNet: roundPaisa(hstEsfGross - creditNotesHstEsf),
    outputVatGross,
    creditNotesTaxable,
    creditNotesVat,
    netTaxableSales,
    netOutputVat,
    purchasesTaxable,
    purchasesNonVatOrExempt,
    inputVatGross,
    debitNotesBaseVat,
    debitNotesVat,
    netTaxablePurchases,
    netInputVat,
    netVatPayable,
    invoiceCount: invs.length,
    creditNoteCount: cns.length,
    purchaseCount: purs.length,
    debitNoteCount: dns.length,
  };
}

export interface Annex13Row {
  panVatNo: string;
  partyName: string;
  type: 'CUSTOMER' | 'SUPPLIER';
  taxableSalesOrPurchase: number;
  exemptAmount: number;
  vatAmount: number;
  totalAmount: number;
  txCount: number;
}

/**
 * Unified Annex-13 aggregation bucket: one party within one fiscal year and
 * document family. This is the single aggregation loop behind both historic
 * public shapes:
 *  - `buildAnnex13Summary` below (all-FY collapse with taxable/exempt/VAT
 *    split, used by the Excel filing pack and Reports) and
 *  - `shareTemplates.buildAnnex13Summary` (per-FY net totals with the
 *    NPR 1,00,000 threshold, used by the Annex-13 filing CSV).
 * Party identity is the digit-cleaned PAN, falling back to partyId, then the
 * lower-cased trimmed name — so "60-000-1234" and "600001234" are one party.
 * Credit/debit notes subtract from their party bucket even when no matching
 * gross document exists; adapters decide whether return-only parties appear.
 */
export interface Annex13AggregateBucket {
  fiscalYear: string;
  type: 'CUSTOMER' | 'SUPPLIER';
  partyKey: string;
  partyPan: string;
  partyName: string;
  /** Net amounts (gross documents minus credit/debit notes), in paisa-rounded NPR. */
  taxableAmount: number;
  exemptAmount: number;
  vatAmount: number;
  totalAmount: number;
  grossCount: number;
  returnCount: number;
}

export function aggregateAnnex13(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = []
): Annex13AggregateBucket[] {
  const map = new Map<string, Annex13AggregateBucket>();

  const bucketFor = (
    source: { fiscalYear: string },
    type: 'CUSTOMER' | 'SUPPLIER',
    pan: string,
    partyId: string,
    partyName: string
  ): Annex13AggregateBucket => {
    const cleanPan = (pan ?? '').replace(/\D+/g, '');
    const partyKey = cleanPan || partyId || partyName.trim().toLowerCase();
    const key = `${source.fiscalYear}::${type}::${partyKey}`;
    const existing = map.get(key);
    if (existing) {
      if (!existing.partyPan && cleanPan) existing.partyPan = cleanPan;
      if (!existing.partyName && partyName) existing.partyName = partyName;
      return existing;
    }
    const fresh: Annex13AggregateBucket = {
      fiscalYear: source.fiscalYear,
      type,
      partyKey,
      partyPan: cleanPan,
      partyName,
      taxableAmount: 0,
      exemptAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      grossCount: 0,
      returnCount: 0,
    };
    map.set(key, fresh);
    return fresh;
  };

  for (const inv of invoices) {
    const b = bucketFor(inv, 'CUSTOMER', inv.customerPan, inv.partyId, inv.customerName);
    b.taxableAmount = roundPaisa(b.taxableAmount + inv.taxableAmount);
    b.exemptAmount = roundPaisa(b.exemptAmount + inv.nonTaxableAmount);
    b.vatAmount = roundPaisa(b.vatAmount + inv.vatAmount);
    b.totalAmount = roundPaisa(b.totalAmount + inv.totalAmount);
    b.grossCount += 1;
  }

  for (const cn of creditNotes) {
    const b = bucketFor(cn, 'CUSTOMER', cn.customerPan, cn.partyId, cn.customerName);
    b.taxableAmount = roundPaisa(b.taxableAmount - cn.taxableAmount);
    b.exemptAmount = roundPaisa(b.exemptAmount - cn.nonTaxableAmount);
    b.vatAmount = roundPaisa(b.vatAmount - cn.vatAmount);
    b.totalAmount = roundPaisa(b.totalAmount - cn.totalAmount);
    b.returnCount += 1;
  }

  for (const p of purchases) {
    const b = bucketFor(p, 'SUPPLIER', p.supplierPan, p.partyId, p.supplierName);
    if (p.vatAmount > 0) {
      b.taxableAmount = roundPaisa(b.taxableAmount + p.baseAmount);
      b.vatAmount = roundPaisa(b.vatAmount + p.vatAmount);
    } else {
      b.exemptAmount = roundPaisa(b.exemptAmount + p.baseAmount);
    }
    b.totalAmount = roundPaisa(b.totalAmount + p.grossAmount);
    b.grossCount += 1;
  }

  for (const dn of debitNotes) {
    const b = bucketFor(dn, 'SUPPLIER', dn.supplierPan, dn.partyId, dn.supplierName);
    if (dn.vatAmount > 0) {
      b.taxableAmount = roundPaisa(b.taxableAmount - dn.baseAmount);
      b.vatAmount = roundPaisa(b.vatAmount - dn.vatAmount);
    } else {
      b.exemptAmount = roundPaisa(b.exemptAmount - dn.baseAmount);
    }
    b.totalAmount = roundPaisa(b.totalAmount - dn.totalAmount);
    b.returnCount += 1;
  }

  return Array.from(map.values());
}

/**
 * All-FY Annex-13 rows with taxable/exempt/VAT split (Excel pack & Reports).
 * Adapter over `aggregateAnnex13`: collapses fiscal years per party and, as
 * before, omits parties that only have credit/debit notes and no gross
 * invoice/purchase. `txCount` counts gross documents only.
 */
export function summarizeAnnex13Buckets(
  buckets: readonly Annex13AggregateBucket[]
): Annex13Row[] {
  const map = new Map<string, Annex13Row>();
  for (const b of buckets) {
    if (b.grossCount === 0) continue;
    const key = `${b.type}::${b.partyKey}`;
    const row = map.get(key) ?? {
      panVatNo: b.partyPan || (b.type === 'CUSTOMER' ? 'Unregistered' : 'PAN-Only'),
      partyName: b.partyName,
      type: b.type,
      taxableSalesOrPurchase: 0,
      exemptAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      txCount: 0,
    };
    row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase + b.taxableAmount);
    row.exemptAmount = roundPaisa(row.exemptAmount + b.exemptAmount);
    row.vatAmount = roundPaisa(row.vatAmount + b.vatAmount);
    row.totalAmount = roundPaisa(row.totalAmount + b.totalAmount);
    row.txCount += b.grossCount;
    map.set(key, row);
  }
  return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
}

export function buildAnnex13Summary(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = []
): Annex13Row[] {
  return summarizeAnnex13Buckets(aggregateAnnex13(invoices, creditNotes, purchases, debitNotes));
}

export interface IrdSalesVatBookRow {
  id: string;
  dateBs: string;
  dateAd: string;
  documentType: 'TAX_INVOICE' | 'CREDIT_NOTE';
  billNo: string;
  customerName: string;
  customerPan: string;
  totalSales: number;
  nonTaxableSales: number;
  exportSales: number;
  taxableSales: number;
  vatAmount: number;
  exciseAmount: number;
  hstEsfAmount: number;
  originalRef?: string;
  status: string;
}

export interface IrdSalesVatBook {
  fiscalYear: string;
  bsMonthPrefix: string | 'ALL';
  rows: IrdSalesVatBookRow[];
  totals: {
    totalSales: number;
    nonTaxableSales: number;
    exportSales: number;
    taxableSales: number;
    vatAmount: number;
    exciseAmount: number;
    hstEsfAmount: number;
    invoiceCount: number;
    creditNoteCount: number;
  };
}

export function buildIrdSalesVatBook(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  fiscalYear?: string,
  bsMonthPrefix?: string
): IrdSalesVatBook {
  const matchPeriod = (fy: string, dateBs: string) =>
    (!fiscalYear || fiscalYear === 'ALL' || fy === fiscalYear) &&
    (!bsMonthPrefix || bsMonthPrefix === 'ALL' || dateBs.startsWith(bsMonthPrefix));

  const invRows: IrdSalesVatBookRow[] = invoices
    .filter((i) => matchPeriod(i.fiscalYear, i.dateBs))
    .map((inv) => ({
      id: inv.id,
      dateBs: inv.dateBs,
      dateAd: inv.dateAd,
      documentType: 'TAX_INVOICE',
      billNo: inv.billNo,
      customerName: inv.customerName,
      customerPan: inv.customerPan || '-',
      totalSales: inv.totalAmount,
      nonTaxableSales: roundPaisa(
        inv.nonTaxableAmount + (inv.hstTaxableAmount ?? 0) + (inv.esfBaseAmount ?? 0)
      ),
      exportSales: inv.exportSalesAmount ?? 0,
      taxableSales: inv.taxableAmount,
      vatAmount: inv.vatAmount,
      exciseAmount: inv.exciseAmount ?? 0,
      hstEsfAmount: roundPaisa((inv.hstAmount ?? 0) + (inv.esfAmount ?? 0)),
      status: inv.status,
    }));

  const cnRows: IrdSalesVatBookRow[] = creditNotes
    .filter((c) => matchPeriod(c.fiscalYear, c.dateBs))
    .map((cn) => ({
      id: cn.id,
      dateBs: cn.dateBs,
      dateAd: cn.dateAd,
      documentType: 'CREDIT_NOTE',
      billNo: cn.creditNoteNo,
      customerName: cn.customerName,
      customerPan: cn.customerPan || '-',
      totalSales: -cn.totalAmount,
      nonTaxableSales: -roundPaisa(
        cn.nonTaxableAmount + (cn.hstTaxableAmount ?? 0) + (cn.esfBaseAmount ?? 0)
      ),
      exportSales: -(cn.exportSalesAmount ?? 0),
      taxableSales: -cn.taxableAmount,
      vatAmount: -cn.vatAmount,
      exciseAmount: -(cn.exciseAmount ?? 0),
      hstEsfAmount: -roundPaisa((cn.hstAmount ?? 0) + (cn.esfAmount ?? 0)),
      originalRef: cn.originalBillNo,
      status: 'CREDIT_NOTE',
    }));

  const rows = [...invRows, ...cnRows].sort(
    (a, b) => a.dateBs.localeCompare(b.dateBs) || a.billNo.localeCompare(b.billNo)
  );

  return {
    fiscalYear: fiscalYear || 'ALL',
    bsMonthPrefix: bsMonthPrefix || 'ALL',
    rows,
    totals: {
      totalSales: roundPaisa(rows.reduce((s, r) => s + r.totalSales, 0)),
      nonTaxableSales: roundPaisa(rows.reduce((s, r) => s + r.nonTaxableSales, 0)),
      exportSales: roundPaisa(rows.reduce((s, r) => s + r.exportSales, 0)),
      taxableSales: roundPaisa(rows.reduce((s, r) => s + r.taxableSales, 0)),
      vatAmount: roundPaisa(rows.reduce((s, r) => s + r.vatAmount, 0)),
      exciseAmount: roundPaisa(rows.reduce((s, r) => s + r.exciseAmount, 0)),
      hstEsfAmount: roundPaisa(rows.reduce((s, r) => s + r.hstEsfAmount, 0)),
      invoiceCount: invRows.length,
      creditNoteCount: cnRows.length,
    },
  };
}

export interface IrdPurchaseVatBookRow {
  id: string;
  dateBs: string;
  dateAd: string;
  documentType: 'PURCHASE_BILL' | 'DEBIT_NOTE';
  internalRef: string;
  supplierInvoiceNo: string;
  supplierName: string;
  supplierPan: string;
  totalPurchase: number;
  nonTaxablePurchase: number;
  taxablePurchase: number;
  vatAmount: number;
  originalRef?: string;
}

export interface IrdPurchaseVatBook {
  fiscalYear: string;
  bsMonthPrefix: string | 'ALL';
  rows: IrdPurchaseVatBookRow[];
  totals: {
    totalPurchase: number;
    nonTaxablePurchase: number;
    taxablePurchase: number;
    vatAmount: number;
    purchaseCount: number;
    debitNoteCount: number;
  };
}

export function buildIrdPurchaseVatBook(
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = [],
  fiscalYear?: string,
  bsMonthPrefix?: string
): IrdPurchaseVatBook {
  const matchPeriod = (fy: string, dateBs: string) =>
    (!fiscalYear || fiscalYear === 'ALL' || fy === fiscalYear) &&
    (!bsMonthPrefix || bsMonthPrefix === 'ALL' || dateBs.startsWith(bsMonthPrefix));

  const purRows: IrdPurchaseVatBookRow[] = purchases
    .filter((p) => matchPeriod(p.fiscalYear, p.dateBs))
    .map((p) => {
      const isTaxable = p.vatAmount > 0;
      return {
        id: p.id,
        dateBs: p.dateBs,
        dateAd: p.dateAd,
        documentType: 'PURCHASE_BILL',
        internalRef: p.billRefNo,
        supplierInvoiceNo: p.supplierInvoiceNo,
        supplierName: p.supplierName,
        supplierPan: p.supplierPan || '-',
        totalPurchase: p.grossAmount,
        nonTaxablePurchase: isTaxable ? 0 : p.baseAmount,
        taxablePurchase: isTaxable ? p.baseAmount : 0,
        vatAmount: p.vatAmount,
      };
    });

  const dnRows: IrdPurchaseVatBookRow[] = debitNotes
    .filter((dn) => matchPeriod(dn.fiscalYear, dn.dateBs))
    .map((dn) => {
      const isTaxable = dn.vatAmount > 0;
      return {
        id: dn.id,
        dateBs: dn.dateBs,
        dateAd: dn.dateAd,
        documentType: 'DEBIT_NOTE',
        internalRef: dn.debitNoteNo,
        supplierInvoiceNo: dn.originalBillRefNo,
        supplierName: dn.supplierName,
        supplierPan: dn.supplierPan || '-',
        totalPurchase: -dn.totalAmount,
        nonTaxablePurchase: isTaxable ? 0 : -dn.baseAmount,
        taxablePurchase: isTaxable ? -dn.baseAmount : 0,
        vatAmount: -dn.vatAmount,
        originalRef: dn.originalBillRefNo,
      };
    });

  const rows = [...purRows, ...dnRows].sort(
    (a, b) => a.dateBs.localeCompare(b.dateBs) || a.internalRef.localeCompare(b.internalRef)
  );

  return {
    fiscalYear: fiscalYear || 'ALL',
    bsMonthPrefix: bsMonthPrefix || 'ALL',
    rows,
    totals: {
      totalPurchase: roundPaisa(rows.reduce((s, r) => s + r.totalPurchase, 0)),
      nonTaxablePurchase: roundPaisa(rows.reduce((s, r) => s + r.nonTaxablePurchase, 0)),
      taxablePurchase: roundPaisa(rows.reduce((s, r) => s + r.taxablePurchase, 0)),
      vatAmount: roundPaisa(rows.reduce((s, r) => s + r.vatAmount, 0)),
      purchaseCount: purRows.length,
      debitNoteCount: dnRows.length,
    },
  };
}
