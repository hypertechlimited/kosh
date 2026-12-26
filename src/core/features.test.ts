import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDaybookSummary } from './automationEngine';
import { computePartyBalances, computeTrialBalance, roundPaisa } from './doubleEntry';
import { issueCreditNote, issueTaxInvoice, settleUdharo } from './irdEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';
import {
  buildAnnex13FilingCsv,
  buildAnnex13Summary,
  buildBalanceConfirmation,
  buildEtdsFilingCsv,
  buildInvoiceShareMessage,
  buildUdharoReminderMessage,
  buildWhatsAppHref,
  computeMonthlyNetVat,
  getFilingDeadlines,
  MAX_BRANDING_IMAGE_BYTES,
  normalizeNepalPhoneForShare,
  validateBrandingImageDataUrl,
} from './shareTemplates';

test('SPLIT invoice balances GL across 1010/1020/1100 and tracks partial udharo receivable', () => {
  const base = createInitialKoshState();
  const customer = base.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH');
  const item = base.inventory.find((i) => !i.isVatExempt && i.stockQty >= 5);
  assert.ok(customer && item);

  const unitPrice = 1000;
  const expectedTotal = roundPaisa(unitPrice * 1.13); // 1130.00
  const cash = 300;
  const bankQr = 400;
  const udharo = roundPaisa(expectedTotal - cash - bankQr); // 430.00

  // Mismatched split must be rejected
  assert.throws(() => {
    issueTaxInvoice(base, {
      dateAd: base.company.activeDateAd ?? '2026-12-17',
      partyId: customer.id,
      paymentMode: 'SPLIT',
      splitBreakdown: { cash: 300, bankQr: 400, udharo: 400 },
      lines: [{ itemId: item.id, itemCode: item.sku, description: item.name, unit: item.unit, quantity: 1, unitPrice, isVatExempt: false }],
      isOnline: false,
    });
  }, /split/i);

  const res = issueTaxInvoice(base, {
    dateAd: base.company.activeDateAd ?? '2026-12-17',
    partyId: customer.id,
    paymentMode: 'SPLIT',
    splitBreakdown: { cash, bankQr, udharo },
    lines: [{ itemId: item.id, itemCode: item.sku, description: item.name, unit: item.unit, quantity: 1, unitPrice, isVatExempt: false }],
    isOnline: false,
  });

  assert.equal(res.invoice.paymentMode, 'SPLIT');
  assert.deepEqual(res.invoice.splitBreakdown, { cash, bankQr, udharo });

  // Trial balance must remain strictly balanced
  const tb = computeTrialBalance(res.state.accounts, res.state.journalEntries);
  assert.equal(tb.isBalanced, true);

  // Journal entry must post exact debit lines to 1010, 1020, 1100
  const invJournal = res.state.journalEntries.find((j) => j.referenceNo === res.invoice.billNo);
  assert.ok(invJournal);
  assert.equal(invJournal.lines.find((l) => l.accountCode === '1010')?.debit, cash);
  assert.equal(invJournal.lines.find((l) => l.accountCode === '1020')?.debit, bankQr);
  assert.equal(invJournal.lines.find((l) => l.accountCode === '1100')?.debit, udharo);

  // Party balance increases only by the udharo share
  const beforeBal = computePartyBalances(
    base.parties,
    base.invoices,
    base.creditNotes,
    base.purchases,
    base.udharoSettlements,
    base.debitNotes ?? []
  ).find((b) => b.party.id === customer.id)!;
  const afterBal = computePartyBalances(
    res.state.parties,
    res.state.invoices,
    res.state.creditNotes,
    res.state.purchases,
    res.state.udharoSettlements,
    res.state.debitNotes ?? []
  ).find((b) => b.party.id === customer.id)!;
  assert.equal(roundPaisa(afterBal.receivableBalance - beforeBal.receivableBalance), udharo);

  // Daybook summary attributes each portion to the right bucket
  const dateAd = base.company.activeDateAd ?? '2026-12-17';
  const beforeDay = computeDaybookSummary(base, dateAd);
  const afterDay = computeDaybookSummary(res.state, dateAd);
  assert.equal(roundPaisa(afterDay.cashSales - beforeDay.cashSales), cash);
  assert.equal(roundPaisa(afterDay.qrCollections - beforeDay.qrCollections), bankQr);
  assert.equal(roundPaisa(afterDay.creditSales - beforeDay.creditSales), udharo);

  // Full credit note reverses at most the udharo share on receivable balance
  const cnRes = issueCreditNote(res.state, {
    originalInvoiceId: res.invoice.id,
    dateAd,
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Defective item returned',
    isOnline: false,
  });
  const afterCnBal = computePartyBalances(
    cnRes.state.parties,
    cnRes.state.invoices,
    cnRes.state.creditNotes,
    cnRes.state.purchases,
    cnRes.state.udharoSettlements,
    cnRes.state.debitNotes ?? []
  ).find((b) => b.party.id === customer.id)!;
  assert.equal(roundPaisa(afterCnBal.receivableBalance - beforeBal.receivableBalance), 0);
});

test('validateBrandingImageDataUrl accepts PNG/JPEG/WebP under 250 KB and rejects SVG/oversized', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const tinyJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const tinyWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

  assert.equal(validateBrandingImageDataUrl(tinyPng).ok, true);
  assert.equal(validateBrandingImageDataUrl(tinyJpeg).ok, true);
  assert.equal(validateBrandingImageDataUrl(tinyWebp).ok, true);

  assert.equal(validateBrandingImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=').ok, false);
  assert.equal(validateBrandingImageDataUrl('javascript:alert(1)').ok, false);
  assert.equal(validateBrandingImageDataUrl('https://evil.example/logo.png').ok, false);

  const oversizedBase64 = 'A'.repeat(Math.ceil(((MAX_BRANDING_IMAGE_BYTES + 2048) * 4) / 3));
  assert.equal(validateBrandingImageDataUrl(`data:image/png;base64,${oversizedBase64}`).ok, false);
});

test('share templates normalize Nepal phone numbers and format invoice/udharo messages', () => {
  const state = createInitialKoshState();
  state.company.bankDetailsText = 'Nabil Bank A/C 0123456789';

  assert.equal(normalizeNepalPhoneForShare('9841234567'), '9779841234567');
  assert.equal(normalizeNepalPhoneForShare('+977 980-123-4567'), '9779801234567');
  assert.equal(normalizeNepalPhoneForShare(''), '');

  const href = buildWhatsAppHref('9841234567', 'Namaste Nepal');
  assert.equal(href, 'https://wa.me/9779841234567?text=Namaste%20Nepal');

  const inv = state.invoices[0];
  assert.ok(inv);
  const msgEn = buildInvoiceShareMessage(state, inv, 'en');
  assert.match(msgEn, new RegExp(inv.billNo));
  assert.match(msgEn, /Nabil Bank/);

  const msgNe = buildInvoiceShareMessage(state, inv, 'ne');
  assert.match(msgNe, /कर बीजक/);

  const party = state.parties[0];
  const remEn = buildUdharoReminderMessage(state, party, 2500, 'en');
  assert.match(remEn, /2,500/);
  const remNe = buildUdharoReminderMessage(state, party, 2500, 'ne');
  assert.match(remNe, /उधारो/);
});

test('buildBalanceConfirmation accurately totals RECEIPT_FROM_CUSTOMER settlements', () => {
  const base = createInitialKoshState();
  const customer = base.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH');
  assert.ok(customer);

  const before = buildBalanceConfirmation(base, customer);
  const settled = settleUdharo(base, {
    dateAd: base.company.activeDateAd ?? '2026-12-17',
    partyId: customer.id,
    direction: 'RECEIPT_FROM_CUSTOMER',
    amount: 500,
    method: 'BANK_QR',
    referenceNote: 'Test receipt',
  });
  const after = buildBalanceConfirmation(settled.state, customer);
  assert.equal(roundPaisa(after.totalReceipts - before.totalReceipts), 500);
});

test('e-TDS and Annex-13 CSV exports neutralize formulas and include BOM/headers', () => {
  const state = createInitialKoshState();
  if (state.purchases[0]) {
    state.purchases[0] = { ...state.purchases[0], supplierName: '=CMD|"evil"!A0' };
  }
  const etdsCsv = buildEtdsFilingCsv(state);
  assert.ok(etdsCsv.startsWith('\uFEFF'));
  assert.match(etdsCsv, /IRD_Heading/);
  assert.match(etdsCsv, /TDS_Withheld_NPR/);
  if (state.purchases.some((p) => p.tdsAmount > 0 && p.supplierName.startsWith('='))) {
    assert.match(etdsCsv, /'=CMD/);
  }

  const annexCsv = buildAnnex13FilingCsv(state);
  assert.ok(annexCsv.startsWith('\uFEFF'));
  assert.match(annexCsv, /Annex13_Threshold_1L/);
  assert.match(annexCsv, /Total_Amount_NPR/);
});

test('getFilingDeadlines returns VAT Maskebari, Vendor e-TDS, and Payroll TDS trackers', () => {
  const state = createInitialKoshState();
  const deadlines = getFilingDeadlines(state, state.company.activeDateAd ?? '2026-12-17');
  assert.equal(deadlines.length, 3);
  assert.deepEqual(
    deadlines.map((d) => d.id),
    ['vat', 'vendor-tds', 'payroll-tds']
  );
  for (const d of deadlines) {
    assert.match(d.dueDateBs, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(['OVERDUE', 'DUE_SOON', 'ON_TRACK', 'CLEAR'].includes(d.status));
  }
});

test('Annex 13 aggregates cumulative FY party totals across multiple small bills and deducts credit notes', () => {
  const base = createInitialKoshState();
  const state = {
    ...base,
    invoices: [
      {
        ...base.invoices[0],
        id: 'a13_1',
        billNo: 'INV-2083/84-9001',
        fiscalYear: '2083/84',
        partyId: 'p_a13',
        customerName: 'Cumul Party',
        customerPan: '600001234',
        totalAmount: 60000,
      },
      {
        ...base.invoices[0],
        id: 'a13_2',
        billNo: 'INV-2083/84-9002',
        fiscalYear: '2083/84',
        partyId: 'p_a13',
        customerName: 'Cumul Party',
        customerPan: '600001234',
        totalAmount: 55000,
      },
    ],
    creditNotes: [
      {
        ...(base.creditNotes[0] ?? {
          id: 'cn_a13',
          creditNoteNo: 'CN-2083/84-9001',
          fiscalYear: '2083/84',
          originalInvoiceId: 'a13_2',
          originalBillNo: 'INV-2083/84-9002',
          dateAd: '2026-12-17',
          dateBs: '2083-09-02',
          partyId: 'p_a13',
          customerName: 'Cumul Party',
          customerPan: '600001234',
          reasonCode: 'GOODS_RETURNED' as const,
          reasonDetail: 'Return',
          taxableAmount: 8849.56,
          nonTaxableAmount: 0,
          vatAmount: 1150.44,
          totalAmount: 10000,
          cbmsStatus: 'PENDING_SYNC' as const,
          enteredBy: 'Owner',
          createdAtIso: '2026-12-17T00:00:00.000Z',
        }),
        fiscalYear: '2083/84',
        partyId: 'p_a13',
        customerName: 'Cumul Party',
        customerPan: '600001234',
        totalAmount: 10000,
      },
    ],
    purchases: [],
    debitNotes: [],
  };

  const rows = buildAnnex13Summary(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].partyPan, '600001234');
  assert.equal(rows[0].docCount, 2);
  assert.equal(rows[0].netCumulativeAmount, 105000);
});

test('computeMonthlyNetVat offsets input VAT and carries excess credit forward across BS months', () => {
  const base = createInitialKoshState();
  const state = {
    ...base,
    invoices: [
      { ...base.invoices[0], fiscalYear: '2083/84', dateBs: '2083-04-15', vatAmount: 1000 },
      { ...base.invoices[0], id: 'inv_m5', fiscalYear: '2083/84', dateBs: '2083-05-15', vatAmount: 2500 },
    ],
    creditNotes: [],
    purchases: [
      { ...base.purchases[0], fiscalYear: '2083/84', dateBs: '2083-04-10', vatAmount: 1800 },
    ],
    debitNotes: [],
  };

  const shrawan = computeMonthlyNetVat(state, '2083-04-20');
  assert.equal(shrawan.netPayable, 0);
  assert.equal(shrawan.creditCarryForwardNpr, 800);

  const bhadra = computeMonthlyNetVat(state, '2083-05-20');
  assert.equal(bhadra.priorCreditApplied, 800);
  assert.equal(bhadra.netPayable, 1700);
  assert.equal(bhadra.creditCarryForwardNpr, 0);
});


test('Annex 13 aggregates cumulative FY party totals across multiple small bills and deducts credit notes', () => {
  const base = createInitialKoshState();
  const state = {
    ...base,
    invoices: [
      {
        ...base.invoices[0],
        id: 'a13_1',
        billNo: 'INV-2083/84-9001',
        fiscalYear: '2083/84',
        partyId: 'p_a13',
        customerName: 'Cumul Party',
        customerPan: '600001234',
        totalAmount: 60000,
      },
      {
        ...base.invoices[0],
        id: 'a13_2',
        billNo: 'INV-2083/84-9002',
        fiscalYear: '2083/84',
        partyId: 'p_a13',
        customerName: 'Cumul Party',
        customerPan: '600001234',
        totalAmount: 55000,
      },
    ],
    creditNotes: [
      {
        ...(base.creditNotes[0] ?? {
          id: 'cn_a13',
          creditNoteNo: 'CN-2083/84-9001',
          fiscalYear: '2083/84',
          originalInvoiceId: 'a13_2',
          originalBillNo: 'INV-2083/84-9002',
          dateAd: '2026-12-17',
          dateBs: '2083-09-02',
          partyId: 'p_a13',
          customerName: 'Cumul Party',
          customerPan: '600001234',
          reasonCode: 'GOODS_RETURNED' as const,
          reasonDetail: 'Return',
          taxableAmount: 8849.56,
          nonTaxableAmount: 0,
          vatAmount: 1150.44,
          totalAmount: 10000,
          cbmsStatus: 'PENDING_SYNC' as const,
          enteredBy: 'Owner',
          createdAtIso: '2026-12-17T00:00:00.000Z',
        }),
        fiscalYear: '2083/84',
        partyId: 'p_a13',
        customerName: 'Cumul Party',
        customerPan: '600001234',
        totalAmount: 10000,
      },
    ],
    purchases: [],
    debitNotes: [],
  };

  const rows = buildAnnex13Summary(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].partyPan, '600001234');
  assert.equal(rows[0].docCount, 2);
  assert.equal(rows[0].netCumulativeAmount, 105000);
});

test('computeMonthlyNetVat offsets input VAT and carries excess credit forward across BS months', () => {
  const base = createInitialKoshState();
  const state = {
    ...base,
    invoices: [
      { ...base.invoices[0], fiscalYear: '2083/84', dateBs: '2083-04-15', vatAmount: 1000 },
      { ...base.invoices[0], id: 'inv_m5', fiscalYear: '2083/84', dateBs: '2083-05-15', vatAmount: 2500 },
    ],
    creditNotes: [],
    purchases: [
      { ...base.purchases[0], fiscalYear: '2083/84', dateBs: '2083-04-10', vatAmount: 1800 },
    ],
    debitNotes: [],
  };

  const shrawan = computeMonthlyNetVat(state, '2083-04-20');
  assert.equal(shrawan.netPayable, 0);
  assert.equal(shrawan.creditCarryForwardNpr, 800);

  const bhadra = computeMonthlyNetVat(state, '2083-05-20');
  assert.equal(bhadra.priorCreditApplied, 800);
  assert.equal(bhadra.netPayable, 1700);
  assert.equal(bhadra.creditCarryForwardNpr, 0);
});

