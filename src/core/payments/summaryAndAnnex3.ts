import {
  computeAccountLedger,
  computePartyBalances,
  roundPaisa,
} from '../doubleEntry';
import type { KoshLedgerState, PaymentChannel } from '../types';

// ---------------------------------------------------------------------------
// Settlement Pulse & GL 1100 / 2010 Subledger Parity Summary
// ---------------------------------------------------------------------------

export interface ChannelSettlementStat {
  channel: PaymentChannel;
  capturedCount: number;
  capturedAmount: number;
  matchedCount: number;
  matchedAmount: number;
}

export interface PaymentSubledgerSummary {
  capturedLocalCount: number;
  capturedLocalAmount: number;
  statementMatchedCount: number;
  statementMatchedAmount: number;
  pdcInHandCount: number;
  pdcInHandAmount: number;
  pdcDepositedCount: number;
  pdcDepositedAmount: number;
  pdcBouncedCount: number;
  openCustomerAdvanceTotal: number;
  openSupplierAdvanceTotal: number;
  gl1100Balance: number;
  subledgerReceivableTotal: number;
  arDelta: number;
  gl2010Balance: number;
  subledgerPayableTotal: number;
  apDelta: number;
  byChannel: ChannelSettlementStat[];
}

export function computePaymentSubledgerSummary(state: KoshLedgerState): PaymentSubledgerSummary {
  let capturedLocalCount = 0;
  let capturedLocalAmount = 0;
  let statementMatchedCount = 0;
  let statementMatchedAmount = 0;
  const channelMap = new Map<PaymentChannel, ChannelSettlementStat>();

  const ensureStat = (channel: PaymentChannel): ChannelSettlementStat => {
    const existing = channelMap.get(channel);
    if (existing) return existing;
    const created: ChannelSettlementStat = {
      channel,
      capturedCount: 0,
      capturedAmount: 0,
      matchedCount: 0,
      matchedAmount: 0,
    };
    channelMap.set(channel, created);
    return created;
  };

  for (const inv of state.invoices) {
    if (inv.status === 'REVERSED') continue;
    const digitalAmt =
      inv.paymentMode === 'BANK_QR'
        ? inv.totalAmount
        : inv.paymentMode === 'SPLIT'
          ? roundPaisa(inv.splitBreakdown?.bankQr ?? 0)
          : 0;
    if (digitalAmt <= 0) continue;

    const ch: PaymentChannel = inv.paymentChannel ?? 'FONEPAY_QR';
    const stat = ensureStat(ch);
    const isMatched =
      inv.paymentVerificationStatus === 'STATEMENT_MATCHED' ||
      inv.paymentVerificationStatus === 'VERIFIED_BRIDGE';

    if (isMatched) {
      statementMatchedCount += 1;
      statementMatchedAmount = roundPaisa(statementMatchedAmount + digitalAmt);
      stat.matchedCount += 1;
      stat.matchedAmount = roundPaisa(stat.matchedAmount + digitalAmt);
    } else {
      capturedLocalCount += 1;
      capturedLocalAmount = roundPaisa(capturedLocalAmount + digitalAmt);
      stat.capturedCount += 1;
      stat.capturedAmount = roundPaisa(stat.capturedAmount + digitalAmt);
    }
  }

  const pdcs = state.pdcCheques ?? [];
  const pdcInHand = pdcs.filter((c) => c.status === 'IN_HAND');
  const pdcDeposited = pdcs.filter((c) => c.status === 'DEPOSITED');
  const pdcBounced = pdcs.filter((c) => c.status === 'BOUNCED');

  const advances = state.advances ?? [];
  const openCustomerAdvanceTotal = roundPaisa(
    advances
      .filter((a) => a.direction === 'CUSTOMER_ADVANCE' && a.remainingAmount > 0)
      .reduce((sum, a) => sum + a.remainingAmount, 0)
  );
  const openSupplierAdvanceTotal = roundPaisa(
    advances
      .filter((a) => a.direction === 'SUPPLIER_ADVANCE' && a.remainingAmount > 0)
      .reduce((sum, a) => sum + a.remainingAmount, 0)
  );

  const gl1100Balance = roundPaisa(
    computeAccountLedger('1100', state.accounts, state.journalEntries).closingBalance
  );
  // computeAccountLedger returns DR - CR; Liability 2010 is credit-normal, so negate it.
  const gl2010Balance = roundPaisa(
    -computeAccountLedger('2010', state.accounts, state.journalEntries).closingBalance
  );

  const partyBalances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes ?? [],
    pdcs,
    advances
  );
  const subledgerReceivableTotal = roundPaisa(
    partyBalances.reduce((sum, b) => sum + b.receivableBalance, 0)
  );
  const subledgerPayableTotal = roundPaisa(
    partyBalances.reduce((sum, b) => sum + b.payableBalance, 0)
  );

  return {
    capturedLocalCount,
    capturedLocalAmount,
    statementMatchedCount,
    statementMatchedAmount,
    pdcInHandCount: pdcInHand.length,
    pdcInHandAmount: roundPaisa(pdcInHand.reduce((s, c) => s + c.amount, 0)),
    pdcDepositedCount: pdcDeposited.length,
    pdcDepositedAmount: roundPaisa(pdcDeposited.reduce((s, c) => s + c.amount, 0)),
    pdcBouncedCount: pdcBounced.length,
    openCustomerAdvanceTotal,
    openSupplierAdvanceTotal,
    gl1100Balance,
    subledgerReceivableTotal,
    arDelta: roundPaisa(gl1100Balance - subledgerReceivableTotal),
    gl2010Balance,
    subledgerPayableTotal,
    apDelta: roundPaisa(gl2010Balance - subledgerPayableTotal),
    byChannel: Array.from(channelMap.values()).sort(
      (a, b) => b.capturedAmount + b.matchedAmount - (a.capturedAmount + a.matchedAmount)
    ),
  };
}

// ---------------------------------------------------------------------------
// IRD CBMS Annex 3 E-Billing Permission Readiness Pack Generator
// ---------------------------------------------------------------------------

export interface Annex3ReadinessPack {
  generatedAtIso: string;
  taxpayer: {
    legalName: string;
    tradeName: string;
    panVatNo: string;
    address: string;
    phone: string;
    fiscalYear: string;
    isVatRegistered: boolean;
    irdAuthorizationRef: string;
  };
  softwareControls: {
    application: string;
    architecture: string;
    cbmsEndpoints: {
      salesInvoice: string;
      salesReturn: string;
    };
    sequentialNumberingEnforced: boolean;
    hardDeletionBlocked: boolean;
    creditNoteReversalOnly: boolean;
    hashChainedAuditTrail: boolean;
    encryptedBackupSupport: string;
    printCopyWatermark: string;
    qrPayloadVersion: string;
  };
  sequenceAudit: {
    totalInvoices: number;
    totalCreditNotes: number;
    nextInvoiceSeqByFy: Record<string, number>;
    nextCreditNoteSeqByFy: Record<string, number>;
  };
  sampleInvoices: Array<{
    billNo: string;
    fiscalYear: string;
    dateBs: string;
    dateAd: string;
    customerName: string;
    customerPan: string;
    taxableAmount: number;
    vatAmount: number;
    nonTaxableAmount: number;
    totalAmount: number;
    paymentMode: string;
    cbmsStatus: string;
    printCount: number;
  }>;
  textSummary: string;
}

export function buildAnnex3ReadinessPack(
  state: KoshLedgerState,
  options?: { generatedAtIso?: string; maxSamples?: number }
): Annex3ReadinessPack {
  const generatedAtIso = options?.generatedAtIso ?? new Date().toISOString();
  const maxSamples = Math.min(50, Math.max(1, options?.maxSamples ?? 20));
  const orderedSamples = [...state.invoices]
    .sort((a, b) => a.billNo.localeCompare(b.billNo))
    .slice(0, maxSamples)
    .map((inv) => ({
      billNo: inv.billNo,
      fiscalYear: inv.fiscalYear,
      dateBs: inv.dateBs,
      dateAd: inv.dateAd,
      customerName: inv.customerName,
      customerPan: inv.customerPan,
      taxableAmount: inv.taxableAmount,
      vatAmount: inv.vatAmount,
      nonTaxableAmount: inv.nonTaxableAmount,
      totalAmount: inv.totalAmount,
      paymentMode: inv.paymentMode,
      cbmsStatus: inv.cbmsStatus,
      printCount: inv.printCount,
    }));

  const pack: Omit<Annex3ReadinessPack, 'textSummary'> = {
    generatedAtIso,
    taxpayer: {
      legalName: state.company.legalName,
      tradeName: state.company.tradeName,
      panVatNo: state.company.panVatNo,
      address: state.company.address,
      phone: state.company.phone,
      fiscalYear: state.company.fiscalYear,
      isVatRegistered: state.company.isVatRegistered !== false,
      irdAuthorizationRef: state.company.irdAuthorizationRef,
    },
    softwareControls: {
      application: 'Kosh — IRD Nepal Offline-First Accounting PWA',
      architecture: 'Offline-first IndexedDB with checksummed dual-snapshot envelope (SHA-256)',
      cbmsEndpoints: {
        salesInvoice: 'https://cbapi.ird.gov.np/api/bill',
        salesReturn: 'https://cbapi.ird.gov.np/api/billreturn',
      },
      sequentialNumberingEnforced: true,
      hardDeletionBlocked: true,
      creditNoteReversalOnly: true,
      hashChainedAuditTrail: true,
      encryptedBackupSupport: 'PBKDF2-SHA256 (210k iterations) + AES-256-GCM',
      printCopyWatermark: 'ORIGINAL TAX INVOICE / COPY OF ORIGINAL - N',
      qrPayloadVersion: 'KOSH-QR-V1 (arithmetic T+V+E=G verified)',
    },
    sequenceAudit: {
      totalInvoices: state.invoices.length,
      totalCreditNotes: state.creditNotes.length,
      nextInvoiceSeqByFy: { ...state.nextInvoiceSeqByFy },
      nextCreditNoteSeqByFy: { ...state.nextCreditNoteSeqByFy },
    },
    sampleInvoices: orderedSamples,
  };

  const lines: string[] = [
    'KOSH — IRD CBMS ANNEX 3 E-BILLING READINESS PACK',
    `Generated: ${generatedAtIso}`,
    '',
    '1. TAXPAYER PROFILE',
    `   Legal Name: ${pack.taxpayer.legalName}`,
    `   Trade Name: ${pack.taxpayer.tradeName}`,
    `   PAN/VAT No: ${pack.taxpayer.panVatNo}`,
    `   Fiscal Year: ${pack.taxpayer.fiscalYear}`,
    `   Address: ${pack.taxpayer.address}`,
    `   Phone: ${pack.taxpayer.phone}`,
    `   Mode: ${pack.taxpayer.isVatRegistered ? 'VAT Registered (13%)' : 'PAN-Only (0% VAT)'}`,
    `   Auth Ref: ${pack.taxpayer.irdAuthorizationRef || '(pending IRD approval)'}`,
    '',
    '2. SOFTWARE COMPLIANCE & SECURITY CONTROLS',
    `   Sales API: ${pack.softwareControls.cbmsEndpoints.salesInvoice}`,
    `   Return API: ${pack.softwareControls.cbmsEndpoints.salesReturn}`,
    '   Sequential FY Counters: YES (reconciled monotonically; never lowered)',
    '   No Hard Deletes: YES (Credit Note / Debit Note reversals only)',
    '   Audit Log: SHA-256 hash-chained tamper-evident log',
    `   Backup Encryption: ${pack.softwareControls.encryptedBackupSupport}`,
    `   Print Watermark: ${pack.softwareControls.printCopyWatermark}`,
    `   QR Standard: ${pack.softwareControls.qrPayloadVersion}`,
    '',
    `3. SAMPLE INVOICES (${orderedSamples.length} of ${state.invoices.length})`,
    '   BILL NO | DATE (BS) | CUSTOMER | PAN | TAXABLE | VAT | EXEMPT | TOTAL | CBMS',
  ];
  for (const inv of orderedSamples) {
    lines.push(
      `   ${inv.billNo} | ${inv.dateBs} | ${inv.customerName} | ${inv.customerPan || '-'} | ${inv.taxableAmount.toFixed(2)} | ${inv.vatAmount.toFixed(2)} | ${inv.nonTaxableAmount.toFixed(2)} | ${inv.totalAmount.toFixed(2)} | ${inv.cbmsStatus}`
    );
  }
  lines.push('');
  lines.push('NOTE: For live cloud deployments, primary/mirroring audit servers must reside in Nepal per IRD rules.');

  return { ...pack, textSummary: lines.join('\n') };
}
