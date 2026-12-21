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

export function buildAnnex13Summary(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = []
): Annex13Row[] {
  const map = new Map<string, Annex13Row>();

  for (const inv of invoices) {
    const key = `C::${inv.customerPan || inv.customerName}`;
    const row = map.get(key) ?? {
      panVatNo: inv.customerPan || 'Unregistered',
      partyName: inv.customerName,
      type: 'CUSTOMER' as const,
      taxableSalesOrPurchase: 0,
      exemptAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      txCount: 0,
    };
    row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase + inv.taxableAmount);
    row.exemptAmount = roundPaisa(row.exemptAmount + inv.nonTaxableAmount);
    row.vatAmount = roundPaisa(row.vatAmount + inv.vatAmount);
    row.totalAmount = roundPaisa(row.totalAmount + inv.totalAmount);
    row.txCount += 1;
    map.set(key, row);
  }

  for (const cn of creditNotes) {
    const key = `C::${cn.customerPan || cn.customerName}`;
    const row = map.get(key);
    if (row) {
      row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase - cn.taxableAmount);
      row.exemptAmount = roundPaisa(row.exemptAmount - cn.nonTaxableAmount);
      row.vatAmount = roundPaisa(row.vatAmount - cn.vatAmount);
      row.totalAmount = roundPaisa(row.totalAmount - cn.totalAmount);
    }
  }

  for (const p of purchases) {
    const key = `S::${p.supplierPan || p.supplierName}`;
    const row = map.get(key) ?? {
      panVatNo: p.supplierPan || 'PAN-Only',
      partyName: p.supplierName,
      type: 'SUPPLIER' as const,
      taxableSalesOrPurchase: 0,
      exemptAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      txCount: 0,
    };
    if (p.vatAmount > 0) {
      row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase + p.baseAmount);
      row.vatAmount = roundPaisa(row.vatAmount + p.vatAmount);
    } else {
      row.exemptAmount = roundPaisa(row.exemptAmount + p.baseAmount);
    }
    row.totalAmount = roundPaisa(row.totalAmount + p.grossAmount);
    row.txCount += 1;
    map.set(key, row);
  }

  for (const dn of debitNotes) {
    const key = `S::${dn.supplierPan || dn.supplierName}`;
    const row = map.get(key);
    if (row) {
      if (dn.vatAmount > 0) {
        row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase - dn.baseAmount);
        row.vatAmount = roundPaisa(row.vatAmount - dn.vatAmount);
      } else {
        row.exemptAmount = roundPaisa(row.exemptAmount - dn.baseAmount);
      }
      row.totalAmount = roundPaisa(row.totalAmount - dn.totalAmount);
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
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
