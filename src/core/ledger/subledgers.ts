import { diffBsDays } from '../bikramSambat';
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
import { roundPaisa } from './constantsAndGuards';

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
  return parties.map((party) => {
    let recCents = 0;
    let payCents = 0;
    let lastActivityBs = '2083-04-01';

    for (const inv of invoices) {
      const udharoShare =
        inv.paymentMode === 'UDHARO_CREDIT'
          ? inv.totalAmount
          : inv.paymentMode === 'SPLIT'
            ? inv.splitBreakdown?.udharo ?? 0
            : 0;
      if (inv.partyId === party.id && udharoShare > 0) {
        recCents += Math.round(udharoShare * 100);
        if (inv.dateBs > lastActivityBs) lastActivityBs = inv.dateBs;
      }
    }

    for (const cn of creditNotes) {
      if (cn.partyId === party.id) {
        const orig = invoices.find((i) => i.id === cn.originalInvoiceId);
        if (orig && orig.paymentMode === 'UDHARO_CREDIT') {
          recCents -= Math.round(cn.totalAmount * 100);
        } else if (orig && orig.paymentMode === 'SPLIT') {
          // A credit note against a split invoice can only unwind the udharo
          // share that is outstanding on the party balance.
          recCents -= Math.round(Math.min(cn.totalAmount, orig.splitBreakdown?.udharo ?? 0) * 100);
        }
        if (cn.dateBs > lastActivityBs) lastActivityBs = cn.dateBs;
      }
    }

    for (const p of purchases) {
      if (p.partyId === party.id && p.paymentStatus === 'PAYABLE') {
        payCents += Math.round(p.netPayable * 100);
        if (p.dateBs > lastActivityBs) lastActivityBs = p.dateBs;
      }
    }

    for (const dn of debitNotes) {
      if (dn.partyId === party.id) {
        const origPurchase = purchases.find((p) => p.id === dn.originalPurchaseId);
        if (origPurchase && origPurchase.paymentStatus === 'PAYABLE') {
          const payableReversed = roundPaisa(dn.totalAmount - (dn.reversedTdsAmount ?? 0));
          payCents -= Math.round(payableReversed * 100);
        }
        if (dn.dateBs > lastActivityBs) lastActivityBs = dn.dateBs;
      }
    }

    for (const s of settlements) {
      if (s.partyId === party.id) {
        if (s.direction === 'RECEIPT_FROM_CUSTOMER') {
          recCents -= Math.round(s.amount * 100);
        } else {
          payCents -= Math.round(s.amount * 100);
        }
        if (s.dateBs > lastActivityBs) lastActivityBs = s.dateBs;
      }
    }

    // Reconcile PDC cheques that posted to GL 1100 (AR) / GL 2010 (AP)
    for (const pdc of pdcCheques) {
      if (pdc.partyId !== party.id) continue;
      if (pdc.direction === 'RECEIVED') {
        if (pdc.status === 'BOUNCED') {
          recCents += Math.round((pdc.bouncePenaltyNpr ?? 0) * 100);
        } else {
          recCents -= Math.round(pdc.amount * 100);
        }
      } else {
        if (pdc.status !== 'BOUNCED') {
          payCents -= Math.round(pdc.amount * 100);
        }
      }
      if (pdc.issueDateBs > lastActivityBs) lastActivityBs = pdc.issueDateBs;
    }

    // Reconcile applied advance deposits that posted to GL 1100 (AR) / GL 2010 (AP)
    for (const adv of advances) {
      if (adv.partyId !== party.id || adv.appliedAmount <= 0) continue;
      const appliedCents = Math.round(adv.appliedAmount * 100);
      if (adv.direction === 'CUSTOMER_ADVANCE') {
        recCents -= appliedCents;
      } else {
        payCents -= appliedCents;
      }
      if (adv.dateBs > lastActivityBs) lastActivityBs = adv.dateBs;
    }

    return {
      party,
      receivableBalance: recCents / 100,
      payableBalance: payCents / 100,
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
  return state.parties.map((party) => {
    const creditInvs = state.invoices
      .filter((i) => i.partyId === party.id && i.paymentMode === 'UDHARO_CREDIT')
      .map((inv) => {
        const cnSum = state.creditNotes
          .filter((cn) => cn.originalInvoiceId === inv.id)
          .reduce((s, cn) => roundPaisa(s + cn.totalAmount), 0);
        return {
          dateBs: inv.dateBs,
          openAmount: roundPaisa(Math.max(0, inv.totalAmount - cnSum)),
        };
      })
      .filter((x) => x.openAmount > 0)
      .sort((a, b) => a.dateBs.localeCompare(b.dateBs));

    let receiptsRem = state.udharoSettlements
      .filter((s) => s.partyId === party.id && s.direction === 'RECEIPT_FROM_CUSTOMER')
      .reduce((sum, s) => roundPaisa(sum + s.amount), 0);

    let rec0to30 = 0;
    let rec31to60 = 0;
    let rec61to90 = 0;
    let rec90Plus = 0;

    for (const item of creditInvs) {
      const applied = Math.min(item.openAmount, receiptsRem);
      receiptsRem = roundPaisa(receiptsRem - applied);
      const rem = roundPaisa(item.openAmount - applied);
      if (rem <= 0) continue;
      const age = Math.max(0, diffBsDays(item.dateBs, asOfBs));
      if (age <= 30) rec0to30 = roundPaisa(rec0to30 + rem);
      else if (age <= 60) rec31to60 = roundPaisa(rec31to60 + rem);
      else if (age <= 90) rec61to90 = roundPaisa(rec61to90 + rem);
      else rec90Plus = roundPaisa(rec90Plus + rem);
    }

    const payableBills = state.purchases
      .filter((p) => p.partyId === party.id && p.paymentStatus === 'PAYABLE')
      .map((p) => {
        const dnSum = (state.debitNotes ?? [])
          .filter((dn) => dn.originalPurchaseId === p.id)
          .reduce((s, dn) => roundPaisa(s + dn.totalAmount - (dn.reversedTdsAmount ?? 0)), 0);
        return {
          dateBs: p.dateBs,
          openAmount: roundPaisa(Math.max(0, p.netPayable - dnSum)),
        };
      })
      .filter((x) => x.openAmount > 0)
      .sort((a, b) => a.dateBs.localeCompare(b.dateBs));

    let paymentsRem = state.udharoSettlements
      .filter((s) => s.partyId === party.id && s.direction === 'PAYMENT_TO_SUPPLIER')
      .reduce((sum, s) => roundPaisa(sum + s.amount), 0);

    let pay0to30 = 0;
    let pay31to60 = 0;
    let pay61to90 = 0;
    let pay90Plus = 0;

    for (const item of payableBills) {
      const applied = Math.min(item.openAmount, paymentsRem);
      paymentsRem = roundPaisa(paymentsRem - applied);
      const rem = roundPaisa(item.openAmount - applied);
      if (rem <= 0) continue;
      const age = Math.max(0, diffBsDays(item.dateBs, asOfBs));
      if (age <= 30) pay0to30 = roundPaisa(pay0to30 + rem);
      else if (age <= 60) pay31to60 = roundPaisa(pay31to60 + rem);
      else if (age <= 90) pay61to90 = roundPaisa(pay61to90 + rem);
      else pay90Plus = roundPaisa(pay90Plus + rem);
    }

    return {
      party,
      receivableTotal: roundPaisa(rec0to30 + rec31to60 + rec61to90 + rec90Plus),
      rec0to30,
      rec31to60,
      rec61to90,
      rec90Plus,
      payableTotal: roundPaisa(pay0to30 + pay31to60 + pay61to90 + pay90Plus),
      pay0to30,
      pay31to60,
      pay61to90,
      pay90Plus,
    };
  });
}

export interface PartyStatementRow {
  id: string;
  dateBs: string;
  dateAd: string;
  docNo: string;
  type: 'TAX_INVOICE' | 'CREDIT_NOTE' | 'PURCHASE_BILL' | 'DEBIT_NOTE' | 'SETTLEMENT';
  description: string;
  debitReceivableOrPayableChange: number;
  creditReceivableOrPayableChange: number;
  runningNetReceivable: number; // positive = customer owes us; negative = we owe supplier
}

export function computePartyStatement(partyId: string, state: KoshLedgerState): PartyStatementRow[] {
  const events: Array<{
    id: string;
    dateBs: string;
    dateAd: string;
    createdAtIso: string;
    docNo: string;
    type: PartyStatementRow['type'];
    description: string;
    deltaReceivable: number;
  }> = [];

  for (const inv of state.invoices) {
    if (inv.partyId !== partyId) continue;
    events.push({
      id: inv.id,
      dateBs: inv.dateBs,
      dateAd: inv.dateAd,
      createdAtIso: inv.createdAtIso,
      docNo: inv.billNo,
      type: 'TAX_INVOICE',
      description: `Sales Invoice (${inv.paymentMode})`,
      deltaReceivable: inv.paymentMode === 'UDHARO_CREDIT' ? inv.totalAmount : 0,
    });
  }

  for (const cn of state.creditNotes) {
    if (cn.partyId !== partyId) continue;
    const orig = state.invoices.find((i) => i.id === cn.originalInvoiceId);
    events.push({
      id: cn.id,
      dateBs: cn.dateBs,
      dateAd: cn.dateAd,
      createdAtIso: cn.createdAtIso,
      docNo: cn.creditNoteNo,
      type: 'CREDIT_NOTE',
      description: `Credit Note vs ${cn.originalBillNo} (${cn.reasonCode})`,
      deltaReceivable: orig?.paymentMode === 'UDHARO_CREDIT' ? -cn.totalAmount : 0,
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
      description: `Purchase Bill ${pur.supplierInvoiceNo} (${pur.paymentStatus})`,
      deltaReceivable: pur.paymentStatus === 'PAYABLE' ? -pur.netPayable : 0,
    });
  }

  for (const dn of state.debitNotes ?? []) {
    if (dn.partyId !== partyId) continue;
    const orig = state.purchases.find((p) => p.id === dn.originalPurchaseId);
    const payableReversed = roundPaisa(dn.totalAmount - (dn.reversedTdsAmount ?? 0));
    events.push({
      id: dn.id,
      dateBs: dn.dateBs,
      dateAd: dn.dateAd,
      createdAtIso: dn.createdAtIso,
      docNo: dn.debitNoteNo,
      type: 'DEBIT_NOTE',
      description: `Debit Note vs ${dn.originalBillRefNo}`,
      deltaReceivable: orig?.paymentStatus === 'PAYABLE' ? payableReversed : 0,
    });
  }

  for (const s of state.udharoSettlements) {
    if (s.partyId !== partyId) continue;
    events.push({
      id: s.id,
      dateBs: s.dateBs,
      dateAd: s.dateAd,
      createdAtIso: s.createdAtIso,
      docNo: s.receiptNo,
      type: 'SETTLEMENT',
      description: `${s.direction === 'RECEIPT_FROM_CUSTOMER' ? 'Receipt' : 'Payment'} via ${s.method}: ${s.referenceNote}`,
      deltaReceivable: s.direction === 'RECEIPT_FROM_CUSTOMER' ? -s.amount : s.amount,
    });
  }

  events.sort(
    (a, b) =>
      a.dateAd.localeCompare(b.dateAd) || a.createdAtIso.localeCompare(b.createdAtIso)
  );

  let running = 0;
  return events.map((ev) => {
    running = roundPaisa(running + ev.deltaReceivable);
    return {
      id: ev.id,
      dateBs: ev.dateBs,
      dateAd: ev.dateAd,
      docNo: ev.docNo,
      type: ev.type,
      description: ev.description,
      debitReceivableOrPayableChange: ev.deltaReceivable > 0 ? ev.deltaReceivable : 0,
      creditReceivableOrPayableChange: ev.deltaReceivable < 0 ? Math.abs(ev.deltaReceivable) : 0,
      runningNetReceivable: running,
    };
  });
}
