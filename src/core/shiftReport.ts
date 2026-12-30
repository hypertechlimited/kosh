import { adToBs } from './bikramSambat';
import { roundPaisa } from './doubleEntry';
import type { KoshLedgerState, PaymentChannel } from './types';

export interface CashierShiftChannelRow {
  channel: string;
  count: number;
  amount: number;
}

export interface CashierShiftSummary {
  dateAd: string;
  dateBs: string;
  operatorName: string;
  invoiceCount: number;
  creditNoteCount: number;
  firstBillNo: string | null;
  lastBillNo: string | null;
  grossSales: number;
  taxableSales: number;
  nonTaxableSales: number;
  vatCollected: number;
  vatReturns: number;
  returnsTotal: number;
  netSales: number;
  cashCollected: number;
  digitalCollected: number;
  creditSales: number;
  expectedCashInDrawer: number;
  byChannel: CashierShiftChannelRow[];
}

export function computeCashierShiftSummary(
  state: KoshLedgerState,
  dateAd: string,
  operatorName?: string
): CashierShiftSummary {
  const dateBs = adToBs(dateAd).formatted;
  const todaysInvoices = state.invoices
    .filter((i) => i.dateAd === dateAd)
    .sort((a, b) => a.billNo.localeCompare(b.billNo));
  const todaysCreditNotes = state.creditNotes.filter((c) => c.dateAd === dateAd);

  let grossSales = 0;
  let taxableSales = 0;
  let nonTaxableSales = 0;
  let vatCollected = 0;
  let cashCollected = 0;
  let digitalCollected = 0;
  let creditSales = 0;
  const channelTotals = new Map<string, { count: number; amount: number }>();

  const addChannel = (key: string, amount: number) => {
    if (amount <= 0) return;
    const cur = channelTotals.get(key) ?? { count: 0, amount: 0 };
    cur.count += 1;
    cur.amount = roundPaisa(cur.amount + amount);
    channelTotals.set(key, cur);
  };

  for (const inv of todaysInvoices) {
    grossSales = roundPaisa(grossSales + inv.totalAmount);
    taxableSales = roundPaisa(taxableSales + inv.taxableAmount);
    nonTaxableSales = roundPaisa(nonTaxableSales + inv.nonTaxableAmount);
    vatCollected = roundPaisa(vatCollected + inv.vatAmount);

    if (inv.paymentMode === 'SPLIT' && inv.splitBreakdown) {
      const cash = roundPaisa(inv.splitBreakdown.cash);
      const bankQr = roundPaisa(inv.splitBreakdown.bankQr);
      const udharo = roundPaisa(inv.splitBreakdown.udharo);
      cashCollected = roundPaisa(cashCollected + cash);
      digitalCollected = roundPaisa(digitalCollected + bankQr);
      creditSales = roundPaisa(creditSales + udharo);
      addChannel('CASH', cash);
      addChannel(inv.paymentChannel ?? 'FONEPAY_QR', bankQr);
      addChannel('UDHARO_CREDIT', udharo);
    } else if (inv.paymentMode === 'CASH') {
      cashCollected = roundPaisa(cashCollected + inv.totalAmount);
      addChannel('CASH', inv.totalAmount);
    } else if (inv.paymentMode === 'BANK_QR') {
      digitalCollected = roundPaisa(digitalCollected + inv.totalAmount);
      const ch: PaymentChannel = inv.paymentChannel ?? 'FONEPAY_QR';
      addChannel(ch, inv.totalAmount);
    } else {
      creditSales = roundPaisa(creditSales + inv.totalAmount);
      addChannel('UDHARO_CREDIT', inv.totalAmount);
    }
  }

  const returnsTotal = roundPaisa(
    todaysCreditNotes.reduce((sum, cn) => sum + cn.totalAmount, 0)
  );
  const vatReturns = roundPaisa(
    todaysCreditNotes.reduce((sum, cn) => sum + cn.vatAmount, 0)
  );
  const cashReceiptsToday = roundPaisa(
    state.udharoSettlements
      .filter((s) => s.dateAd === dateAd && s.direction === 'RECEIPT_FROM_CUSTOMER' && s.method === 'CASH')
      .reduce((sum, s) => sum + s.amount, 0)
  );
  const cashRefundsToday = roundPaisa(
    todaysCreditNotes
      .filter((cn) => {
        const orig = state.invoices.find((i) => i.id === cn.originalInvoiceId);
        return orig?.paymentMode === 'CASH';
      })
      .reduce((sum, cn) => sum + cn.totalAmount, 0)
  );

  return {
    dateAd,
    dateBs,
    operatorName: operatorName?.trim() || state.company.operatorName,
    invoiceCount: todaysInvoices.length,
    creditNoteCount: todaysCreditNotes.length,
    firstBillNo: todaysInvoices[0]?.billNo ?? null,
    lastBillNo: todaysInvoices[todaysInvoices.length - 1]?.billNo ?? null,
    grossSales,
    taxableSales,
    nonTaxableSales,
    vatCollected,
    vatReturns,
    returnsTotal,
    netSales: roundPaisa(grossSales - returnsTotal),
    cashCollected,
    digitalCollected,
    creditSales,
    expectedCashInDrawer: roundPaisa(Math.max(0, cashCollected + cashReceiptsToday - cashRefundsToday)),
    byChannel: Array.from(channelTotals.entries())
      .map(([channel, stats]) => ({ channel, ...stats }))
      .sort((a, b) => b.amount - a.amount),
  };
}
