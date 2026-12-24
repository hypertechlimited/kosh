import { adToBs, diffBsDays } from '../bikramSambat';
import { fromPaisa, toPaisa } from '../money';
import type {
  AdvanceDepositRecord,
  ChequePdcRecord,
  CreditNote,
  KoshLedgerState,
  Party,
  PurchaseBill,
  PurchaseDebitNote,
  TaxInvoice,
  UdharoSettlement,
} from '../types';

export interface CreditNoteSettlementSplitPaisa {
  arPaisa: number;
  cashPaisa: number;
  bankQrPaisa: number;
}

/**
 * Deterministic allocation of a Credit Note total across AR (1100), Cash (1010),
 * and Bank/QR (1020 / 1025) so GL postings and party subledgers stay in exact lockstep.
 * For SPLIT invoices, AR (udharo) is unwound first, then Cash, then Bank/QR.
 */
export function computeCreditNoteSplitReversalPaisa(
  orig: TaxInvoice | undefined,
  cnTotalNpr: number,
  priorCnsForInvoice: CreditNote[] = []
): CreditNoteSettlementSplitPaisa {
  const totalPaisa = Math.max(0, toPaisa(cnTotalNpr, 'Credit note total'));
  if (!orig || totalPaisa === 0) {
    return { arPaisa: 0, cashPaisa: 0, bankQrPaisa: 0 };
  }
  if (orig.paymentMode === 'CASH') {
    return { arPaisa: 0, cashPaisa: totalPaisa, bankQrPaisa: 0 };
  }
  if (orig.paymentMode === 'BANK_QR') {
    return { arPaisa: 0, cashPaisa: 0, bankQrPaisa: totalPaisa };
  }
  if (orig.paymentMode === 'UDHARO_CREDIT') {
    return { arPaisa: totalPaisa, cashPaisa: 0, bankQrPaisa: 0 };
  }

  // SPLIT mode: unwind chronologically from original split buckets
  let remAr = Math.max(0, toPaisa(orig.splitBreakdown?.udharo ?? 0));
  let remCash = Math.max(0, toPaisa(orig.splitBreakdown?.cash ?? 0));
  let remBank = Math.max(0, toPaisa(orig.splitBreakdown?.bankQr ?? 0));

  const sortedPrior = [...priorCnsForInvoice].sort(
    (a, b) =>
      a.dateAd.localeCompare(b.dateAd) ||
      a.createdAtIso.localeCompare(b.createdAtIso) ||
      a.creditNoteNo.localeCompare(b.creditNoteNo)
  );

  for (const prev of sortedPrior) {
    let remPrev = Math.max(0, toPaisa(prev.totalAmount));
    const takeAr = Math.min(remPrev, remAr);
    remAr -= takeAr;
    remPrev -= takeAr;
    const takeCash = Math.min(remPrev, remCash);
    remCash -= takeCash;
    remPrev -= takeCash;
    const takeBank = Math.min(remPrev, remBank);
    remBank -= takeBank;
  }

  let left = totalPaisa;
  const arPaisa = Math.min(left, remAr);
  left -= arPaisa;
  const cashPaisa = Math.min(left, remCash);
  left -= cashPaisa;
  const bankQrPaisa = Math.min(left, remBank);
  left -= bankQrPaisa;

  // Handle up to 1-paisa rounding residual if splitBreakdown differed slightly
  if (left > 0) {
    if ((orig.splitBreakdown?.bankQr ?? 0) > 0) {
      return { arPaisa, cashPaisa, bankQrPaisa: bankQrPaisa + left };
    }
    if ((orig.splitBreakdown?.cash ?? 0) > 0) {
      return { arPaisa, cashPaisa: cashPaisa + left, bankQrPaisa };
    }
    return { arPaisa: arPaisa + left, cashPaisa, bankQrPaisa };
  }

  return { arPaisa, cashPaisa, bankQrPaisa };
}

/** Precomputes exact AR reversal in paisa for every Credit Note in chronological order. */
function buildCreditNoteArReversalMapPaisa(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[]
): Map<string, number> {
  const invoiceById = new Map(invoices.map((inv) => [inv.id, inv]));
  const cnsByInvoice = new Map<string, CreditNote[]>();
  for (const cn of creditNotes) {
    const bucket = cnsByInvoice.get(cn.originalInvoiceId);
    if (bucket) bucket.push(cn);
    else cnsByInvoice.set(cn.originalInvoiceId, [cn]);
  }

  const result = new Map<string, number>();
  for (const [invoiceId, cns] of cnsByInvoice.entries()) {
    const orig = invoiceById.get(invoiceId);
    const ordered = [...cns].sort(
      (a, b) =>
        a.dateAd.localeCompare(b.dateAd) ||
        a.createdAtIso.localeCompare(b.createdAtIso) ||
        a.creditNoteNo.localeCompare(b.creditNoteNo)
    );
    const seen: CreditNote[] = [];
    for (const cn of ordered) {
      const split = computeCreditNoteSplitReversalPaisa(orig, cn.totalAmount, seen);
      result.set(cn.id, split.arPaisa);
      seen.push(cn);
    }
  }
  return result;
}

function getInvoiceUdharoSharePaisa(inv: TaxInvoice): number {
  if (inv.paymentMode === 'UDHARO_CREDIT') {
    return toPaisa(inv.totalAmount);
  }
  if (inv.paymentMode === 'SPLIT') {
    return toPaisa(inv.splitBreakdown?.udharo ?? 0);
  }
  return 0;
}

function getDebitNotePayableReversalPaisa(dn: PurchaseDebitNote): number {
  return toPaisa(dn.totalAmount) - toPaisa(dn.reversedTdsAmount ?? 0);
}

function safeBounceDateBs(pdc: ChequePdcRecord): string {
  const isoDate = pdc.updatedAtIso?.slice(0, 10);
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    try {
      return adToBs(isoDate).formatted;
    } catch {
      return pdc.issueDateBs;
    }
  }
  return pdc.issueDateBs;
}

export interface PartyUdharoBalance {
  party: Party;
  receivableBalance: number;
  payableBalance: number;
  lastActivityBs: string;
}

export function computePartyBalances(
  parties: Party[],
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  settlements: UdharoSettlement[],
  debitNotes: PurchaseDebitNote[] = [],
  pdcCheques: ChequePdcRecord[] = [],
  advances: AdvanceDepositRecord[] = []
): PartyUdharoBalance[] {
  const cnArMap = buildCreditNoteArReversalMapPaisa(invoices, creditNotes);
  const purchaseById = new Map(purchases.map((p) => [p.id, p]));

  return parties.map((party) => {
    let recCents = 0;
    let payCents = 0;
    let lastActivityBs = '2083-04-01';

    for (const inv of invoices) {
      if (inv.partyId !== party.id) continue;
      const udharoCents = getInvoiceUdharoSharePaisa(inv);
      if (udharoCents > 0) {
        recCents += udharoCents;
        if (inv.dateBs > lastActivityBs) lastActivityBs = inv.dateBs;
      }
    }

    for (const cn of creditNotes) {
      if (cn.partyId !== party.id) continue;
      const arRev = cnArMap.get(cn.id) ?? 0;
      if (arRev > 0) {
        recCents -= arRev;
      }
      if (cn.dateBs > lastActivityBs) lastActivityBs = cn.dateBs;
    }

    for (const p of purchases) {
      if (p.partyId === party.id && p.paymentStatus === 'PAYABLE') {
        payCents += toPaisa(p.netPayable);
        if (p.dateBs > lastActivityBs) lastActivityBs = p.dateBs;
      }
    }

    for (const dn of debitNotes) {
      if (dn.partyId !== party.id) continue;
      const origPurchase = purchaseById.get(dn.originalPurchaseId);
      if (origPurchase && origPurchase.paymentStatus === 'PAYABLE') {
        payCents -= getDebitNotePayableReversalPaisa(dn);
      }
      if (dn.dateBs > lastActivityBs) lastActivityBs = dn.dateBs;
    }

    for (const s of settlements) {
      if (s.partyId !== party.id) continue;
      const amtCents = toPaisa(s.amount);
      if (s.direction === 'RECEIPT_FROM_CUSTOMER') {
        recCents -= amtCents;
      } else {
        payCents -= amtCents;
      }
      if (s.dateBs > lastActivityBs) lastActivityBs = s.dateBs;
    }

    // Reconcile PDC cheques that posted to GL 1100 (AR) / GL 2010 (AP)
    for (const pdc of pdcCheques) {
      if (pdc.partyId !== party.id) continue;
      if (pdc.direction === 'RECEIVED') {
        if (pdc.status === 'BOUNCED') {
          recCents += toPaisa(pdc.bouncePenaltyNpr ?? 0);
        } else {
          recCents -= toPaisa(pdc.amount);
        }
      } else {
        if (pdc.status !== 'BOUNCED') {
          payCents -= toPaisa(pdc.amount);
        }
      }
      if (pdc.issueDateBs > lastActivityBs) lastActivityBs = pdc.issueDateBs;
    }

    // Reconcile applied advance deposits that posted to GL 1100 (AR) / GL 2010 (AP)
    for (const adv of advances) {
      if (adv.partyId !== party.id || adv.appliedAmount <= 0) continue;
      const appliedCents = toPaisa(adv.appliedAmount);
      if (adv.direction === 'CUSTOMER_ADVANCE') {
        recCents -= appliedCents;
      } else {
        payCents -= appliedCents;
      }
      if (adv.dateBs > lastActivityBs) lastActivityBs = adv.dateBs;
    }

    return {
      party,
      receivableBalance: fromPaisa(recCents),
      payableBalance: fromPaisa(payCents),
      lastActivityBs,
    };
  });
}

export interface UdharoAgingRow {
  party: Party;
  receivableTotal: number;
  rec0to30: number;
  rec31to60: number;
  rec61to90: number;
  rec90Plus: number;
  payableTotal: number;
  pay0to30: number;
  pay31to60: number;
  pay61to90: number;
  pay90Plus: number;
}

export function computeUdharoAging(
  state: KoshLedgerState,
  asOfBs: string
): UdharoAgingRow[] {
  const cnArMap = buildCreditNoteArReversalMapPaisa(state.invoices, state.creditNotes);
  const pdcCheques = state.pdcCheques ?? [];
  const advances = state.advances ?? [];

  return state.parties.map((party) => {
    const recItems: Array<{ dateBs: string; openPaisa: number }> = [];

    for (const inv of state.invoices) {
      if (inv.partyId !== party.id) continue;
      const udharoPaisa = getInvoiceUdharoSharePaisa(inv);
      if (udharoPaisa <= 0) continue;
      const cnArReversal = state.creditNotes
        .filter((cn) => cn.originalInvoiceId === inv.id)
        .reduce((s, cn) => s + (cnArMap.get(cn.id) ?? 0), 0);
      const openPaisa = Math.max(0, udharoPaisa - cnArReversal);
      if (openPaisa > 0) {
        recItems.push({ dateBs: inv.dateBs, openPaisa });
      }
    }

    for (const pdc of pdcCheques) {
      if (pdc.partyId !== party.id || pdc.direction !== 'RECEIVED' || pdc.status !== 'BOUNCED') {
        continue;
      }
      const penaltyPaisa = toPaisa(pdc.bouncePenaltyNpr ?? 0);
      if (penaltyPaisa > 0) {
        recItems.push({ dateBs: safeBounceDateBs(pdc), openPaisa: penaltyPaisa });
      }
    }

    recItems.sort((a, b) => a.dateBs.localeCompare(b.dateBs));

    let receiptsRemPaisa =
      state.udharoSettlements
        .filter((s) => s.partyId === party.id && s.direction === 'RECEIPT_FROM_CUSTOMER')
        .reduce((sum, s) => sum + toPaisa(s.amount), 0) +
      pdcCheques
        .filter((p) => p.partyId === party.id && p.direction === 'RECEIVED' && p.status !== 'BOUNCED')
        .reduce((sum, p) => sum + toPaisa(p.amount), 0) +
      advances
        .filter((a) => a.partyId === party.id && a.direction === 'CUSTOMER_ADVANCE' && a.appliedAmount > 0)
        .reduce((sum, a) => sum + toPaisa(a.appliedAmount), 0);

    let rec0 = 0;
    let rec31 = 0;
    let rec61 = 0;
    let rec90 = 0;

    for (const item of recItems) {
      const applied = Math.min(item.openPaisa, receiptsRemPaisa);
      receiptsRemPaisa -= applied;
      const rem = item.openPaisa - applied;
      if (rem <= 0) continue;
      const age = Math.max(0, diffBsDays(item.dateBs, asOfBs));
      if (age <= 30) rec0 += rem;
      else if (age <= 60) rec31 += rem;
      else if (age <= 90) rec61 += rem;
      else rec90 += rem;
    }

    const payItems: Array<{ dateBs: string; openPaisa: number }> = [];
    for (const p of state.purchases) {
      if (p.partyId !== party.id || p.paymentStatus !== 'PAYABLE') continue;
      const dnReversal = (state.debitNotes ?? [])
        .filter((dn) => dn.originalPurchaseId === p.id)
        .reduce((s, dn) => s + getDebitNotePayableReversalPaisa(dn), 0);
      const openPaisa = Math.max(0, toPaisa(p.netPayable) - dnReversal);
      if (openPaisa > 0) {
        payItems.push({ dateBs: p.dateBs, openPaisa });
      }
    }
    payItems.sort((a, b) => a.dateBs.localeCompare(b.dateBs));

    let paymentsRemPaisa =
      state.udharoSettlements
        .filter((s) => s.partyId === party.id && s.direction === 'PAYMENT_TO_SUPPLIER')
        .reduce((sum, s) => sum + toPaisa(s.amount), 0) +
      pdcCheques
        .filter((p) => p.partyId === party.id && p.direction === 'ISSUED' && p.status !== 'BOUNCED')
        .reduce((sum, p) => sum + toPaisa(p.amount), 0) +
      advances
        .filter((a) => a.partyId === party.id && a.direction === 'SUPPLIER_ADVANCE' && a.appliedAmount > 0)
        .reduce((sum, a) => sum + toPaisa(a.appliedAmount), 0);

    let pay0 = 0;
    let pay31 = 0;
    let pay61 = 0;
    let pay90 = 0;

    for (const item of payItems) {
      const applied = Math.min(item.openPaisa, paymentsRemPaisa);
      paymentsRemPaisa -= applied;
      const rem = item.openPaisa - applied;
      if (rem <= 0) continue;
      const age = Math.max(0, diffBsDays(item.dateBs, asOfBs));
      if (age <= 30) pay0 += rem;
      else if (age <= 60) pay31 += rem;
      else if (age <= 90) pay61 += rem;
      else pay90 += rem;
    }

    return {
      party,
      receivableTotal: fromPaisa(rec0 + rec31 + rec61 + rec90),
      rec0to30: fromPaisa(rec0),
      rec31to60: fromPaisa(rec31),
      rec61to90: fromPaisa(rec61),
      rec90Plus: fromPaisa(rec90),
      payableTotal: fromPaisa(pay0 + pay31 + pay61 + pay90),
      pay0to30: fromPaisa(pay0),
      pay31to60: fromPaisa(pay31),
      pay61to90: fromPaisa(pay61),
      pay90Plus: fromPaisa(pay90),
    };
  });
}

export interface PartyStatementRow {
  id: string;
  dateBs: string;
  dateAd: string;
  docNo: string;
  type:
    | 'TAX_INVOICE'
    | 'CREDIT_NOTE'
    | 'PURCHASE_BILL'
    | 'DEBIT_NOTE'
    | 'SETTLEMENT'
    | 'PDC_CHEQUE'
    | 'ADVANCE_APPLIED';
  description: string;
  debitReceivableOrPayableChange: number;
  creditReceivableOrPayableChange: number;
  runningNetReceivable: number; // positive = customer owes us; negative = we owe supplier
}

export function computePartyStatement(partyId: string, state: KoshLedgerState): PartyStatementRow[] {
  const cnArMap = buildCreditNoteArReversalMapPaisa(state.invoices, state.creditNotes);
  const purchaseById = new Map(state.purchases.map((p) => [p.id, p]));

  const events: Array<{
    id: string;
    dateBs: string;
    dateAd: string;
    createdAtIso: string;
    docNo: string;
    type: PartyStatementRow['type'];
    description: string;
    deltaReceivablePaisa: number;
  }> = [];

  for (const inv of state.invoices) {
    if (inv.partyId !== partyId) continue;
    const udharoPaisa = getInvoiceUdharoSharePaisa(inv);
    events.push({
      id: inv.id,
      dateBs: inv.dateBs,
      dateAd: inv.dateAd,
      createdAtIso: inv.createdAtIso,
      docNo: inv.billNo,
      type: 'TAX_INVOICE',
      description:
        inv.paymentMode === 'SPLIT'
          ? `Sales Invoice (SPLIT — Udharo NPR ${fromPaisa(udharoPaisa).toFixed(2)})`
          : `Sales Invoice (${inv.paymentMode})`,
      deltaReceivablePaisa: udharoPaisa,
    });
  }

  for (const cn of state.creditNotes) {
    if (cn.partyId !== partyId) continue;
    const arRevPaisa = cnArMap.get(cn.id) ?? 0;
    events.push({
      id: cn.id,
      dateBs: cn.dateBs,
      dateAd: cn.dateAd,
      createdAtIso: cn.createdAtIso,
      docNo: cn.creditNoteNo,
      type: 'CREDIT_NOTE',
      description: `Credit Note vs ${cn.originalBillNo} (${cn.reasonCode})`,
      deltaReceivablePaisa: -arRevPaisa,
    });
  }

  for (const pur of state.purchases) {
    if (pur.partyId !== partyId) continue;
    events.push({
      id: pur.id,
      dateBs: pur.dateBs,
      dateAd: pur.dateAd,
      createdAtIso: pur.createdAtIso,
      docNo: pur.billRefNo,
      type: 'PURCHASE_BILL',
      description: `Purchase Bill ${pur.supplierInvoiceNo} (${pur.paymentMethod ?? pur.paymentStatus})`,
      deltaReceivablePaisa: pur.paymentStatus === 'PAYABLE' ? -toPaisa(pur.netPayable) : 0,
    });
  }

  for (const dn of state.debitNotes ?? []) {
    if (dn.partyId !== partyId) continue;
    const orig = purchaseById.get(dn.originalPurchaseId);
    const payableReversedPaisa = orig?.paymentStatus === 'PAYABLE' ? getDebitNotePayableReversalPaisa(dn) : 0;
    events.push({
      id: dn.id,
      dateBs: dn.dateBs,
      dateAd: dn.dateAd,
      createdAtIso: dn.createdAtIso,
      docNo: dn.debitNoteNo,
      type: 'DEBIT_NOTE',
      description: `Debit Note vs ${dn.originalBillRefNo}`,
      deltaReceivablePaisa: payableReversedPaisa,
    });
  }

  for (const s of state.udharoSettlements) {
    if (s.partyId !== partyId) continue;
    const amtPaisa = toPaisa(s.amount);
    events.push({
      id: s.id,
      dateBs: s.dateBs,
      dateAd: s.dateAd,
      createdAtIso: s.createdAtIso,
      docNo: s.receiptNo,
      type: 'SETTLEMENT',
      description: `${s.direction === 'RECEIPT_FROM_CUSTOMER' ? 'Receipt' : 'Payment'} via ${s.method}: ${s.referenceNote}`,
      deltaReceivablePaisa: s.direction === 'RECEIPT_FROM_CUSTOMER' ? -amtPaisa : amtPaisa,
    });
  }

  for (const pdc of state.pdcCheques ?? []) {
    if (pdc.partyId !== partyId) continue;
    const amtPaisa = toPaisa(pdc.amount);
    if (pdc.direction === 'RECEIVED') {
      events.push({
        id: `${pdc.id}_rec`,
        dateBs: pdc.issueDateBs,
        dateAd: pdc.issueDateAd,
        createdAtIso: pdc.createdAtIso,
        docNo: pdc.chequeNo,
        type: 'PDC_CHEQUE',
        description: `PDC Received (${pdc.bankName}) — matures ${pdc.maturityDateBs}`,
        deltaReceivablePaisa: -amtPaisa,
      });
      if (pdc.status === 'BOUNCED') {
        const penaltyPaisa = toPaisa(pdc.bouncePenaltyNpr ?? 0);
        const bounceDateAd = pdc.updatedAtIso?.slice(0, 10) || pdc.issueDateAd;
        events.push({
          id: `${pdc.id}_bnc`,
          dateBs: safeBounceDateBs(pdc),
          dateAd: bounceDateAd,
          createdAtIso: pdc.updatedAtIso || pdc.createdAtIso,
          docNo: pdc.chequeNo,
          type: 'PDC_CHEQUE',
          description: `PDC Bounced (${pdc.bankName})${penaltyPaisa > 0 ? ` incl. penalty NPR ${fromPaisa(penaltyPaisa).toFixed(2)}` : ''}`,
          deltaReceivablePaisa: amtPaisa + penaltyPaisa,
        });
      }
    } else {
      events.push({
        id: `${pdc.id}_iss`,
        dateBs: pdc.issueDateBs,
        dateAd: pdc.issueDateAd,
        createdAtIso: pdc.createdAtIso,
        docNo: pdc.chequeNo,
        type: 'PDC_CHEQUE',
        description: `PDC Issued (${pdc.bankName}) — matures ${pdc.maturityDateBs}`,
        deltaReceivablePaisa: amtPaisa,
      });
      if (pdc.status === 'BOUNCED') {
        const bounceDateAd = pdc.updatedAtIso?.slice(0, 10) || pdc.issueDateAd;
        events.push({
          id: `${pdc.id}_bnc`,
          dateBs: safeBounceDateBs(pdc),
          dateAd: bounceDateAd,
          createdAtIso: pdc.updatedAtIso || pdc.createdAtIso,
          docNo: pdc.chequeNo,
          type: 'PDC_CHEQUE',
          description: `Issued PDC Bounced (${pdc.bankName}) — AP restored`,
          deltaReceivablePaisa: -amtPaisa,
        });
      }
    }
  }

  for (const adv of state.advances ?? []) {
    if (adv.partyId !== partyId || adv.appliedAmount <= 0) continue;
    const appliedPaisa = toPaisa(adv.appliedAmount);
    events.push({
      id: `${adv.id}_app`,
      dateBs: adv.dateBs,
      dateAd: adv.dateAd,
      createdAtIso: adv.createdAtIso,
      docNo: adv.advanceNo,
      type: 'ADVANCE_APPLIED',
      description:
        adv.direction === 'CUSTOMER_ADVANCE'
          ? `Customer Advance Applied (${adv.channel})`
          : `Supplier Advance Applied (${adv.channel})`,
      deltaReceivablePaisa: adv.direction === 'CUSTOMER_ADVANCE' ? -appliedPaisa : appliedPaisa,
    });
  }

  events.sort(
    (a, b) =>
      a.dateAd.localeCompare(b.dateAd) ||
      a.createdAtIso.localeCompare(b.createdAtIso) ||
      a.id.localeCompare(b.id)
  );

  let runningPaisa = 0;
  return events.map((ev) => {
    runningPaisa += ev.deltaReceivablePaisa;
    return {
      id: ev.id,
      dateBs: ev.dateBs,
      dateAd: ev.dateAd,
      docNo: ev.docNo,
      type: ev.type,
      description: ev.description,
      debitReceivableOrPayableChange:
        ev.deltaReceivablePaisa > 0 ? fromPaisa(ev.deltaReceivablePaisa) : 0,
      creditReceivableOrPayableChange:
        ev.deltaReceivablePaisa < 0 ? fromPaisa(Math.abs(ev.deltaReceivablePaisa)) : 0,
      runningNetReceivable: fromPaisa(runningPaisa),
    };
  });
}
