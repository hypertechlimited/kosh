import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amountToWordsNpr } from './amountInWords';
import { adToBs, BS_MONTH_DAYS, bsToAd } from './bikramSambat';
import { matchStatementRowsToLedger, postMatchedBankReconBatch } from './bankCsvImport';
import { computeAccountLedger, computeTrialBalance } from './doubleEntry';
import { getInvoicePrintLabel, issueTaxInvoice, settleUdharo, updateCompanyProfile, verifyAuditChain } from './irdEngine';
import { disposeFixedAsset, reconcileCashDrawer, recordBankRecon } from './nepalTaxSuite';
import {
  applyAdvanceDeposit,
  bouncePdcCheque,
  buildAnnex3ReadinessPack,
  buildDynamicEmvCoQr,
  clearPdcCheque,
  computePaymentSubledgerSummary,
  depositPdcCheque,
  getMaturingPdcCheques,
  inspectEmvCoQr,
  recordAdvanceDeposit,
  recordPdcCheque,
  validateMerchantQrDataUrl,
} from './paymentsEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';

function computeCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function buildEmvPayload(bodyWithoutCrc: string): string {
  const prefix = `${bodyWithoutCrc}6304`;
  return `${prefix}${computeCrc16Ccitt(prefix)}`;
}

test('amountToWordsNpr handles zero, paisa, thousands, lakhs, crores, and negatives in EN/NE', () => {
  assert.equal(amountToWordsNpr(0, 'en'), 'NPR Zero Only');
  assert.equal(amountToWordsNpr(0, 'ne'), 'अक्षरेपी: शून्य रुपैयाँ मात्र');

  assert.equal(amountToWordsNpr(125.5, 'en'), 'NPR One Hundred Twenty Five and Fifty Paisa Only');
  assert.match(amountToWordsNpr(125.5, 'ne'), /पैसा मात्र$/);

  assert.equal(amountToWordsNpr(125000, 'en'), 'NPR One Lakh Twenty Five Thousand Only');
  assert.match(amountToWordsNpr(125000, 'ne'), /लाख/);

  assert.equal(
    amountToWordsNpr(23456789, 'en'),
    'NPR Two Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine Only'
  );
  assert.match(amountToWordsNpr(23456789, 'ne'), /करोड/);

  assert.equal(amountToWordsNpr(-500, 'en'), 'Minus NPR Five Hundred Only');
  assert.match(amountToWordsNpr(-500, 'ne'), /^अक्षरेपी: माइनस /);
});

test('BS calendar 2070-2100 has valid annual totals and exact AD<->BS round-trips', () => {
  for (let yr = 2070; yr <= 2100; yr += 1) {
    const months = BS_MONTH_DAYS[yr];
    assert.ok(Array.isArray(months) && months.length === 12, `Year ${yr} must have 12 months`);
    const totalDays = months.reduce((s, d) => s + d, 0);
    assert.ok(totalDays === 365 || totalDays === 366, `Year ${yr} total days ${totalDays} out of range`);

    // Check first day, mid-year day, and last day of each BS year
    const samples = [
      `${yr}-01-01`,
      `${yr}-04-01`,
      `${yr}-07-15`,
      `${yr}-12-${String(months[11]).padStart(2, '0')}`,
    ];
    for (const bs of samples) {
      const ad = bsToAd(bs);
      const roundTrip = adToBs(ad).formatted;
      assert.equal(roundTrip, bs, `Round-trip mismatch for ${bs} -> ${ad} -> ${roundTrip}`);
    }
  }
});

test('EMVCo QR inspector validates CRC16-CCITT, NPR currency, and rejects tampered payloads', () => {
  const valid = buildEmvPayload(
    '00020101021153035245802NP5914Kosh Mart Cafe6009Kathmandu5406250.0062100506INV123'
  );
  const ok = inspectEmvCoQr(valid);
  assert.equal(ok.validFormat, true);
  assert.equal(ok.crcValid, true);
  assert.equal(ok.isNpr, true);
  assert.equal(ok.merchantName, 'Kosh Mart Cafe');
  assert.equal(ok.merchantCity, 'Kathmandu');
  assert.equal(ok.amount, '250.00');
  assert.equal(ok.referenceLabel, 'INV123');

  const tampered = `${valid.slice(0, -1)}${valid.endsWith('0') ? '1' : '0'}`;
  const bad = inspectEmvCoQr(tampered);
  assert.equal(bad.crcValid, false);

  const nonEmv = inspectEmvCoQr('https://example.com/pay');
  assert.equal(nonEmv.validFormat, false);

  // Validate raster QR image guardrail rejects SVG
  assert.equal(validateMerchantQrDataUrl('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
});

test('PDC cheque lifecycle (receive -> deposit -> clear & bounce with penalty) keeps TB balanced', () => {
  const base = createInitialKoshState();
  const customer = base.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  assert.ok(customer);

  const rec = recordPdcCheque(base, {
    chequeNo: 'CHQ-1001',
    bankName: 'Nabil Bank',
    partyId: customer.id,
    direction: 'RECEIVED',
    issueDateAd: '2026-12-17',
    maturityDateAd: '2026-12-20',
    amount: 15000,
    timestampIso: '2026-12-17T10:00:00.000Z',
  });
  assert.equal(rec.pdc.status, 'IN_HAND');
  assert.equal(computeTrialBalance(rec.state.accounts, rec.state.journalEntries).isBalanced, true);
  assert.equal(getMaturingPdcCheques(rec.state, '2026-12-17', 7).length, 1);

  const dep = depositPdcCheque(rec.state, rec.pdc.id, '2026-12-20', '2026-12-20T09:00:00.000Z');
  assert.equal(dep.pdc.status, 'DEPOSITED');

  const clr = clearPdcCheque(dep.state, rec.pdc.id, '2026-12-21', '2026-12-21T12:00:00.000Z');
  assert.equal(clr.pdc.status, 'CLEARED');
  assert.equal(computeTrialBalance(clr.state.accounts, clr.state.journalEntries).isBalanced, true);
  assert.equal(getMaturingPdcCheques(clr.state, '2026-12-17', 7).length, 0);

  // Bounce flow with bank penalty
  const rec2 = recordPdcCheque(clr.state, {
    chequeNo: 'CHQ-1002',
    bankName: 'NIC Asia',
    partyId: customer.id,
    direction: 'RECEIVED',
    issueDateAd: '2026-12-17',
    maturityDateAd: '2026-12-22',
    amount: 10000,
    timestampIso: '2026-12-17T11:00:00.000Z',
  });
  const bnc = bouncePdcCheque(rec2.state, rec2.pdc.id, '2026-12-22', {
    penaltyNpr: 500,
    reason: 'Insufficient funds',
    timestampIso: '2026-12-22T12:00:00.000Z',
  });
  assert.equal(bnc.pdc.status, 'BOUNCED');
  assert.equal(bnc.pdc.bouncePenaltyNpr, 500);
  assert.equal(computeTrialBalance(bnc.state.accounts, bnc.state.journalEntries).isBalanced, true);
  assert.equal(verifyAuditChain(bnc.state.auditLogs).valid, true);
});

test('Advance deposit lifecycle supports partial/full apply, blocks over-apply, and balances TB', () => {
  const base = createInitialKoshState();
  const customer = base.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const rec = recordAdvanceDeposit(base, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    direction: 'CUSTOMER_ADVANCE',
    amount: 12000,
    channel: 'FONEPAY_QR',
    referenceId: 'FP-ADV-01',
    timestampIso: '2026-12-17T10:00:00.000Z',
  });
  assert.equal(rec.advance.remainingAmount, 12000);
  assert.equal(rec.advance.status, 'OPEN');

  const part = applyAdvanceDeposit(rec.state, {
    advanceId: rec.advance.id,
    dateAd: '2026-12-17',
    applyAmount: 5000,
    linkedRef: 'INV-83-001',
    timestampIso: '2026-12-17T11:00:00.000Z',
  });
  assert.equal(part.advance.remainingAmount, 7000);
  assert.equal(part.advance.status, 'PARTIALLY_APPLIED');

  assert.throws(() =>
    applyAdvanceDeposit(part.state, {
      advanceId: rec.advance.id,
      dateAd: '2026-12-17',
      applyAmount: 8000,
    })
  );

  const full = applyAdvanceDeposit(part.state, {
    advanceId: rec.advance.id,
    dateAd: '2026-12-17',
    applyAmount: 7000,
    linkedRef: 'INV-83-002',
    timestampIso: '2026-12-17T12:00:00.000Z',
  });
  assert.equal(full.advance.remainingAmount, 0);
  assert.equal(full.advance.status, 'APPLIED');
  assert.equal(computeTrialBalance(full.state.accounts, full.state.journalEntries).isBalanced, true);
  assert.equal(verifyAuditChain(full.state.auditLogs).valid, true);
});

test('PAN-only invoice mode charges 0% VAT and QR bills record honest CAPTURED_LOCAL status', () => {
  const base = createInitialKoshState();
  const panCompany = updateCompanyProfile(base, { isVatRegistered: false });
  const customer = panCompany.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;

  const res = issueTaxInvoice(panCompany, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'BANK_QR',
    paymentChannel: 'ESEWA',
    paymentReferenceId: 'ESW-998877',
    isOnline: false,
    lines: [
      {
        itemCode: 'ITEM-1',
        description: 'Retail Service',
        unit: 'Job',
        quantity: 2,
        unitPrice: 1000,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });

  assert.equal(res.invoice.isPanOnlyBill, true);
  assert.equal(res.invoice.vatAmount, 0);
  assert.equal(res.invoice.totalAmount, 2000);
  assert.equal(res.invoice.paymentChannel, 'ESEWA');
  assert.equal(res.invoice.paymentReferenceId, 'ESW-998877');
  assert.equal(res.invoice.paymentVerificationStatus, 'CAPTURED_LOCAL');
  assert.equal(getInvoicePrintLabel(1, true), 'ORIGINAL PAN INVOICE');
  assert.equal(getInvoicePrintLabel(2, true), 'COPY OF ORIGINAL PAN INVOICE - 1');
  assert.equal(computeTrialBalance(res.state.accounts, res.state.journalEntries).isBalanced, true);
});

test('buildDynamicEmvCoQr stamps dynamic mode, exact NPR amount, ref label, and valid CRC16', () => {
  const staticBase = buildEmvPayload('00020101021153035245802NP5914Kosh Mart Cafe6009Kathmandu');
  const dyn = buildDynamicEmvCoQr(staticBase, {
    amountNpr: 1234.5,
    referenceLabel: 'INV-2083/84-0042',
  });
  assert.equal(dyn.ok, true);
  assert.ok(dyn.payload);
  assert.equal(dyn.inspection?.crcValid, true);
  assert.equal(dyn.inspection?.isNpr, true);
  assert.equal(dyn.inspection?.amount, '1234.50');
  assert.equal(dyn.inspection?.referenceLabel, 'INV-2083/84-0042');
  assert.match(dyn.payload!, /^000201010212/);

  // Rejects bad CRC, non-NPR currency, and non-finite amount
  const badCrc = `${staticBase.slice(0, -1)}${staticBase.endsWith('0') ? '1' : '0'}`;
  assert.equal(buildDynamicEmvCoQr(badCrc, { amountNpr: 100 }).ok, false);
  const usdBase = buildEmvPayload('00020101021153038405802US5909Demo Shop6003NYC');
  assert.equal(buildDynamicEmvCoQr(usdBase, { amountNpr: 100 }).ok, false);
  assert.equal(buildDynamicEmvCoQr(staticBase, { amountNpr: Number.NaN }).ok, false);
  assert.equal(buildDynamicEmvCoQr(staticBase, { amountNpr: -50 }).ok, false);
});

test('Party subledger maintains exact GL 1100 / 2010 parity across PDCs, bounces, and applied advances', () => {
  let state = createInitialKoshState();
  const customer = state.parties.find((p) => p.role === 'CUSTOMER')!;
  const supplier = state.parties.find((p) => p.role === 'SUPPLIER')!;

  const r1 = recordPdcCheque(state, {
    chequeNo: 'PDC-PAR-01',
    bankName: 'Nabil Bank',
    partyId: customer.id,
    direction: 'RECEIVED',
    issueDateAd: '2026-12-17',
    maturityDateAd: '2026-12-22',
    amount: 5000,
  });
  state = r1.state;
  let pulse = computePaymentSubledgerSummary(state);
  assert.equal(pulse.arDelta, 0, 'AR subledger must match GL 1100 after recording received PDC');

  const b1 = bouncePdcCheque(state, r1.pdc.id, '2026-12-23', { penaltyNpr: 250, reason: 'Insufficient funds' });
  state = b1.state;
  pulse = computePaymentSubledgerSummary(state);
  assert.equal(pulse.arDelta, 0, 'AR subledger must match GL 1100 after received PDC bounce with penalty');

  const r2 = recordPdcCheque(state, {
    chequeNo: 'PDC-PAR-02',
    bankName: 'Global IME',
    partyId: supplier.id,
    direction: 'ISSUED',
    issueDateAd: '2026-12-17',
    maturityDateAd: '2026-12-25',
    amount: 3000,
  });
  state = r2.state;
  pulse = computePaymentSubledgerSummary(state);
  assert.equal(pulse.apDelta, 0, 'AP subledger must match GL 2010 after issuing supplier PDC');

  const adv1 = recordAdvanceDeposit(state, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    direction: 'CUSTOMER_ADVANCE',
    amount: 4000,
    channel: 'FONEPAY_QR',
  });
  state = applyAdvanceDeposit(adv1.state, {
    advanceId: adv1.advance.id,
    dateAd: '2026-12-18',
    applyAmount: 1500,
    linkedRef: 'INV-ADV-1',
  }).state;
  pulse = computePaymentSubledgerSummary(state);
  assert.equal(pulse.arDelta, 0, 'AR subledger must match GL 1100 after applying customer advance');
  assert.equal(pulse.openCustomerAdvanceTotal, 2500);
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
});

test('Bank CSV recon matches SPLIT bankQr portion and auto-settles matched UDHARO_CREDIT bills', () => {
  let state = createInitialKoshState();
  const customer = state.parties.find((p) => p.role === 'CUSTOMER')!;

  const splitRes = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'SPLIT',
    paymentChannel: 'FONEPAY_QR',
    paymentReferenceId: 'FP-SPLIT-77',
    splitBreakdown: { cash: 500, bankQr: 630, udharo: 0 },
    lines: [
      {
        itemCode: 'SPL-1',
        description: 'Split Test Item',
        unit: 'Pcs',
        quantity: 1,
        unitPrice: 1000,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });
  state = splitRes.state;

  const udhRes = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'UDHARO_CREDIT',
    lines: [
      {
        itemCode: 'UDH-1',
        description: 'Credit Test Item',
        unit: 'Pcs',
        quantity: 1,
        unitPrice: 1000,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });
  state = udhRes.state;

  const arBefore = computeAccountLedger('1100', state.accounts, state.journalEntries).closingBalance;

  const matches = matchStatementRowsToLedger(
    [
      {
        rowIndex: 1,
        dateAd: '2026-12-17',
        referenceId: 'FP-SPLIT-77',
        description: 'Fonepay split payment',
        grossAmount: 630,
        mdrFee: 6.3,
        netAmount: 623.7,
        channel: 'FONEPAY_QR',
      },
      {
        rowIndex: 2,
        dateAd: '2026-12-17',
        referenceId: 'CIPS-UDH-99',
        description: `Payment for ${udhRes.invoice.billNo}`,
        grossAmount: 1130,
        mdrFee: 10,
        netAmount: 1120,
        channel: 'CONNECTIPS',
      },
    ],
    state
  );

  assert.equal(matches[0].status, 'AUTO_MATCHED');
  assert.equal(matches[0].matchedDocNo, splitRes.invoice.billNo);
  assert.equal(matches[1].status, 'AUTO_MATCHED');
  assert.equal(matches[1].matchedDocNo, udhRes.invoice.billNo);

  const batch = postMatchedBankReconBatch(
    state,
    matches.map((m) => ({
      dateAd: m.row.dateAd,
      channel: m.row.channel,
      referenceId: m.row.referenceId,
      grossSettlement: m.row.grossAmount,
      mdrFee: m.row.mdrFee,
      linkedDocNo: m.matchedDocNo,
    }))
  );

  assert.equal(batch.postedCount, 2);
  assert.equal(batch.autoSettledUdharoCount, 1);
  assert.equal(batch.verifiedInvoiceCount, 2);
  const arAfter = computeAccountLedger('1100', batch.state.accounts, batch.state.journalEntries).closingBalance;
  assert.equal(Math.round((arBefore - arAfter) * 100), 113000, 'GL 1100 must decrease by auto-settled Udharo total');
  assert.equal(computeTrialBalance(batch.state.accounts, batch.state.journalEntries).isBalanced, true);
  assert.equal(computePaymentSubledgerSummary(batch.state).arDelta, 0);
});

test('settleUdharo with CHEQUE routes through 1150/2160 and nepalTaxSuite rejects non-finite money', () => {
  const base = createInitialKoshState();
  const customer = base.parties.find((p) => p.role === 'CUSTOMER')!;
  const chequeReceipt = settleUdharo(base, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    direction: 'RECEIPT_FROM_CUSTOMER',
    amount: 1200,
    method: 'CHEQUE',
    referenceNote: 'Chq #8899',
  });
  const chqBalance = computeAccountLedger(
    '1150',
    chequeReceipt.state.accounts,
    chequeReceipt.state.journalEntries
  ).closingBalance;
  assert.equal(chqBalance, 1200);
  assert.equal(computeTrialBalance(chequeReceipt.state.accounts, chequeReceipt.state.journalEntries).isBalanced, true);

  assert.throws(() =>
    recordBankRecon(base, {
      dateAd: '2026-12-17',
      channel: 'FONEPAY_QR',
      referenceId: 'BAD-NAN',
      grossSettlement: Number.NaN,
      mdrFee: 0,
    })
  );
  assert.throws(() =>
    reconcileCashDrawer(base, {
      dateAd: '2026-12-17',
      physicalCashCount: Number.POSITIVE_INFINITY,
    })
  );
  const asset = base.fixedAssets?.[0];
  if (asset) {
    assert.throws(() =>
      disposeFixedAsset(base, {
        assetId: asset.id,
        dateAd: '2026-12-17',
        disposalProceeds: Number.NaN,
        reasonDetail: 'Test',
      })
    );
  }
});

test('buildAnnex3ReadinessPack returns IRD CBMS endpoints, controls, and up to 20 sample invoices', () => {
  const base = createInitialKoshState();
  const pack = buildAnnex3ReadinessPack(base, { maxSamples: 20 });
  assert.equal(pack.taxpayer.panVatNo, base.company.panVatNo);
  assert.equal(pack.softwareControls.cbmsEndpoints.salesInvoice, 'https://cbapi.ird.gov.np/api/bill');
  assert.equal(pack.softwareControls.cbmsEndpoints.salesReturn, 'https://cbapi.ird.gov.np/api/billreturn');
  assert.ok(pack.sampleInvoices.length <= 20);
  assert.match(pack.textSummary, /ANNEX 3 E-BILLING READINESS PACK/);
  assert.equal(verifyAuditChain(base.auditLogs).valid, true);
});
