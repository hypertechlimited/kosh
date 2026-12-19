import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BS_MONTH_DAYS,
  adToBs,
  bsToAd,
  formatNpr,
} from './bikramSambat';
import { computeTrialBalance } from './doubleEntry';
import {
  issueCreditNote,
  issueTaxInvoice,
  recordPurchaseWithTds,
  settleUdharo,
} from './irdEngine';
import { applyStockPurchase } from './inventoryEngine';
import { postPayrollRecord } from './nepalTaxSuite';
import { postManualJournal } from './fiscalClosingEngine';
import { createInitialKoshState } from './seedData';
import { KoshLedgerState } from './types';
import { buildKoshQrPayload, parseKoshQrPayload, KoshQrPayload } from './koshQr';
import { migrateState } from '../storage/koshStore';

function seededState(): KoshLedgerState {
  return createInitialKoshState();
}

function deterministicRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function parseSafe(raw: string): KoshQrPayload | null {
  try {
    return parseKoshQrPayload(raw);
  } catch (err) {
    assert.fail(`parser threw on: ${raw} — ${err instanceof Error ? err.message : err}`);
  }
}

test('BS↔AD conversion round-trips for every day in the supported calendar', () => {
  const years = Object.keys(BS_MONTH_DAYS).map(Number).sort((a, b) => a - b);
  assert.ok(years.length >= 2, 'calendar must cover multiple BS years');
  const startAd = bsToAd(`${years[0]}-01-01`);
  const lastMonths = BS_MONTH_DAYS[years[years.length - 1]];
  const endAd = bsToAd(`${years[years.length - 1]}-12-${String(lastMonths[11]).padStart(2, '0')}`);

  const startMs = Date.parse(`${startAd}T00:00:00Z`);
  const endMs = Date.parse(`${endAd}T00:00:00Z`);
  assert.ok(Number.isFinite(startMs) && Number.isFinite(endMs));

  let checked = 0;
  for (let ms = startMs; ms <= endMs; ms += 86_400_000) {
    const ad = new Date(ms).toISOString().slice(0, 10);
    const bs = adToBs(ad).formatted;
    assert.equal(bsToAd(bs), ad, `round-trip broke at AD ${ad} ↔ BS ${bs}`);
    checked += 1;
  }
  assert.ok(checked > 2000, `expected a full calendar sweep, got ${checked} days`);
});

test('every BS month length matches its declared day count', () => {
  const supportedYears = Object.keys(BS_MONTH_DAYS).map(Number);
  for (const [year, months] of Object.entries(BS_MONTH_DAYS)) {
    for (let month = 1; month <= 12; month += 1) {
      if (month === 12 && supportedYears.includes(Number(year) + 1) === false && Number(year) === Math.max(...supportedYears)) {
        continue;
      }
      const lastDay = months[month - 1];
      const lastDayAd = bsToAd(`${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
      const nextMonthFirstAd = bsToAd(
        `${month === 12 ? Number(year) + 1 : year}-${month === 12 ? '01' : String(month + 1).padStart(2, '0')}-01`
      );
      const diffDays = (Date.parse(`${nextMonthFirstAd}T00:00:00Z`) - Date.parse(`${lastDayAd}T00:00:00Z`)) / 86_400_000;
      assert.equal(diffDays, 1, `BS ${year}-${month} declares ${lastDay} days but calendar drifts`);
    }
  }
});

test('export → restore round-trip preserves accounting equivalence', () => {
  let state = seededState();
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    paymentMode: 'CASH',
    isOnline: true,
    timestampIso: '2026-12-17T11:00:00.000Z',
    lines: [{ itemId: 'sku_tea_01', itemCode: 'TEA-01', description: 'Ilam Tea Carton', unit: 'Carton', quantity: 1, unitPrice: 12345.67 }],
  });
  state = sale.state;
  const creditSale = issueTaxInvoice(state, {
    dateAd: '2026-12-18',
    partyId: 'p_walkin',
    paymentMode: 'UDHARO_CREDIT',
    isOnline: false,
    timestampIso: '2026-12-18T09:30:00.000Z',
    lines: [{ itemId: 'sku_tea_01', itemCode: 'TEA-01', description: 'Ilam Tea Box', unit: 'Box', quantity: 2, unitPrice: 1234.57 }],
  });
  state = creditSale.state;

  const exported = JSON.parse(JSON.stringify(state)) as KoshLedgerState;
  const { state: restored } = migrateState(exported);

  assert.equal(restored.invoices.length, state.invoices.length);
  assert.equal(restored.journalEntries.length, state.journalEntries.length);
  assert.equal(restored.inventory.length, state.inventory.length);
  assert.deepEqual(
    restored.invoices.map((i) => i.totalAmount),
    state.invoices.map((i) => i.totalAmount)
  );

  const tbOriginal = computeTrialBalance(state.accounts, state.journalEntries);
  const tbRestored = computeTrialBalance(restored.accounts, restored.journalEntries);
  assert.deepEqual(
    tbRestored.rows.map((r) => ({ code: r.accountCode, debit: r.totalDebit, credit: r.totalCredit })),
    tbOriginal.rows.map((r) => ({ code: r.accountCode, debit: r.totalDebit, credit: r.totalCredit }))
  );

  assert.equal(tbRestored.isBalanced, true, 'restored books must balance');
});

test('Kosh QR parser survives a fuzzing barrage without throwing or mis-parsing', () => {
  const rand = deterministicRandom(42);
  const alphabet = 'KOSH-QRV1;=PSTBGDIVpanshop0123456789./-&%$#@!<>{}[]()|~`^*';
  for (let i = 0; i < 600; i += 1) {
    const len = Math.floor(rand() * 120);
    let raw = '';
    for (let j = 0; j < len; j += 1) {
      raw += alphabet[Math.floor(rand() * alphabet.length)];
    }
    const parsed = parseSafe(raw);
    if (parsed) {
      assert.ok(Number.isFinite(parsed.total));
      assert.ok(parsed.total > 0);
    }
  }
});

test('truncated and corrupted valid QR payloads never yield a false bill', () => {
  const payload: KoshQrPayload = {
    v: 1,
    pan: '601928374',
    seller: 'Himalayan Traders',
    bill: 'INV-2083/84-0001',
    dateAd: '2026-12-18',
    taxable: 1000,
    vat: 130,
    total: 1130,
  };
  const encoded = buildKoshQrPayload(payload);
  for (let cut = 0; cut < encoded.length; cut += 1) {
    const truncated = encoded.slice(0, cut);
    const parsed = parseSafe(truncated);
    if (parsed) {
      assert.equal(parsed.total, 1130);
      assert.equal(parsed.bill, 'INV-2083/84-0001');
    }
  }

  for (const mutation of [
    `${encoded};I=evil|<>|0|0|-5|X`,
    encoded.replace('G=1130', 'G=Infinity'),
    encoded.replace('G=1130', 'G=-1130'),
    encoded.replace('G=1130', 'G=NaN'),
    `${encoded};${encoded}`,
    `${encoded}#!/usr/bin/env node`,
  ]) {
    const parsed = parseSafe(mutation);
    if (parsed) {
      assert.ok(Number.isFinite(parsed.total) && parsed.total > 0);
    }
  }
});

test('formatNpr edges: zero, rounding, and Indian grouping at scale', () => {
  assert.equal(formatNpr(0), 'NPR 0.00');
  assert.equal(formatNpr(0.004), 'NPR 0.00');
  assert.equal(formatNpr(123456.789), 'NPR 1,23,456.79');
  assert.equal(formatNpr(999999999.99), 'NPR 99,99,99,999.99');
  assert.equal(formatNpr(-0.004), 'NPR 0.00');
  assert.equal(formatNpr(-999999999.99), '-NPR 99,99,99,999.99');
  assert.equal(formatNpr(1130, false), '1,130.00');
});

test('VAT math stays consistent at hostile paisa boundaries', () => {
  const state = seededState();
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    paymentMode: 'CASH',
    isOnline: true,
    timestampIso: '2026-12-17T11:00:00.000Z',
    lines: [{ itemId: 'sku_tea_01', itemCode: 'TEA-01', description: 'Boundary Tea', unit: 'BAG', quantity: 3, unitPrice: 100 / 3 }],
  });
  const inv = sale.invoice;
  const sumLineTotals = inv.lines.reduce((sum, l) => sum + l.lineTotal, 0);
  assert.ok(Math.abs(sumLineTotals - inv.totalAmount) < 0.001, 'line totals must sum to invoice total');
  assert.ok(Math.abs(inv.taxableAmount + inv.vatAmount - inv.totalAmount) < 0.001, 'taxable + VAT must equal total');
  const tb = computeTrialBalance(sale.state.accounts, sale.state.journalEntries);
  const debit = tb.rows.reduce((s, r) => s + r.totalDebit, 0);
  const credit = tb.rows.reduce((s, r) => s + r.totalCredit, 0);
  assert.ok(Math.abs(debit - credit) < 0.001);
});

test('non-finite quantities and prices are rejected, never coerced into the GL', () => {
  const state = seededState();
  for (const [label, lines] of [
    ['NaN quantity', [{ itemCode: 'X', description: 'X', unit: 'Pcs', quantity: Number.NaN, unitPrice: 100 }]],
    ['Infinity quantity', [{ itemCode: 'X', description: 'X', unit: 'Pcs', quantity: Number.POSITIVE_INFINITY, unitPrice: 100 }]],
    ['NaN unit price', [{ itemCode: 'X', description: 'X', unit: 'Pcs', quantity: 2, unitPrice: Number.NaN }]],
    ['Infinity unit price', [{ itemCode: 'X', description: 'X', unit: 'Pcs', quantity: 2, unitPrice: Number.POSITIVE_INFINITY }]],
    ['NaN discount', [{ itemCode: 'X', description: 'X', unit: 'Pcs', quantity: 2, unitPrice: 100, discountAmount: Number.NaN }]],
  ] as const) {
    assert.throws(
      () => issueTaxInvoice(state, { dateAd: '2026-12-17', partyId: 'p_walkin', paymentMode: 'CASH', lines: [...lines] }),
      (err: Error) => /finite/.test(err.message),
      `${label} must be rejected`
    );
  }
});

test('non-finite settlement amounts and purchase costs are rejected at the engine gate', () => {
  const state = seededState();
  assert.throws(
    () => settleUdharo(state, { dateAd: '2026-12-17', partyId: 'p_walkin', direction: 'RECEIPT_FROM_CUSTOMER', amount: Number.NaN, method: 'CASH', referenceNote: 'x' }),
    /finite/
  );
  assert.throws(
    () => settleUdharo(state, { dateAd: '2026-12-17', partyId: 'p_walkin', direction: 'RECEIPT_FROM_CUSTOMER', amount: Number.POSITIVE_INFINITY, method: 'CASH', referenceNote: 'x' }),
    /finite/
  );
  assert.throws(
    () => recordPurchaseWithTds(state, { dateAd: '2026-12-17', partyId: 'p_sagarmatha', supplierInvoiceNo: 'SI-1', expenseAccountCode: '5020', baseAmount: Number.NaN, hasVatInvoice: true, tdsCategory: 'NONE', paymentStatus: 'PAYABLE' }),
    /finite/
  );
  assert.throws(
    () => recordPurchaseWithTds(state, { dateAd: '2026-12-17', partyId: 'p_sagarmatha', supplierInvoiceNo: 'SI-1', expenseAccountCode: '5020', baseAmount: 0, hasVatInvoice: true, tdsCategory: 'NONE', paymentStatus: 'PAYABLE' }),
    /greater than 0/
  );
  assert.throws(
    () => postPayrollRecord(state, { dateAd: '2026-12-17', employeeName: 'Ghost', annualGrossSalary: Number.NaN, isMarriedCouple: false, isSsfEnrolled: false, isFemaleResident: false, annualRetirementContribution: 0 }),
    /finite/
  );
});

test('a NaN stock purchase cannot poison weighted average cost', () => {
  const state = seededState();
  const sku = state.inventory[0];
  assert.throws(
    () => applyStockPurchase(state.inventory, state.stockMovements, {
      itemId: sku.id,
      qty: Number.NaN,
      totalPurchaseCost: 1000,
      dateAd: '2026-12-17',
      dateBs: '2083/04/01',
      referenceNo: 'PUR-TEST-NAN',
    }),
    /finite/
  );
  assert.throws(
    () => applyStockPurchase(state.inventory, state.stockMovements, {
      itemId: sku.id,
      qty: 5,
      totalPurchaseCost: Number.NaN,
      dateAd: '2026-12-17',
      dateBs: '2083/04/01',
      referenceNo: 'PUR-TEST-NAN2',
    }),
    /finite/
  );
  assert.equal(state.inventory[0].stockQty, seededState().inventory[0].stockQty, 'inventory untouched after rejection');
});

test('online invoices are created PENDING_SYNC — no fabricated CBMS acknowledgement may exist anywhere', () => {
  const state = seededState();
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: 'p_walkin',
    paymentMode: 'CASH',
    lines: [{ itemCode: 'SVC', description: 'Service', unit: 'Hr', quantity: 1, unitPrice: 2000 }],
    isOnline: true,
  });
  assert.equal(sale.invoice.cbmsStatus, 'PENDING_SYNC');
  assert.equal(sale.invoice.cbmsAckId, undefined, 'SYNCED may only come from applyCbmsAcks with a real server ack id');
  assert.ok(!sale.state.auditLogs.some((l) => l.summary.includes('CBMS-ACK')));
  const cn = issueCreditNote(sale.state, {
    originalInvoiceId: sale.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'DAMAGED_GOODS',
    reasonDetail: 'test',
    isOnline: true,
  });
  assert.equal(cn.creditNote.cbmsStatus, 'PENDING_SYNC');
  assert.equal(cn.creditNote.cbmsAckId, undefined);
});

test('manual journals reject non-finite, negative, and non-numeric amounts instead of coercing them', () => {
  const state = seededState();
  const journalCount = state.journalEntries.length;
  const base = { dateAd: '2026-12-17', narration: 'adversarial amount probe' };

  assert.throws(
    () => postManualJournal(state, {
      ...base,
      lines: [
        { accountCode: '1010', debit: Number.NaN, credit: 0 },
        { accountCode: '1020', debit: 100, credit: 0 },
        { accountCode: '3010', debit: 0, credit: 100 },
      ],
    }),
    /finite/
  );
  assert.throws(
    () => postManualJournal(state, {
      ...base,
      lines: [
        { accountCode: '1010', debit: -5000, credit: 100 },
        { accountCode: '1020', debit: 100, credit: 0 },
      ],
    }),
    /negative/
  );
  assert.throws(
    () => postManualJournal(state, {
      ...base,
      lines: [
        { accountCode: '1010', debit: Number.POSITIVE_INFINITY, credit: 0 },
        { accountCode: '1020', debit: 100, credit: 0 },
        { accountCode: '3010', debit: 0, credit: 100 },
      ],
    }),
    /finite/
  );
  assert.throws(
    () => postManualJournal(state, {
      ...base,
      lines: [
        { accountCode: '1010', debit: 'not-a-number' as unknown as number, credit: 0 },
        { accountCode: '3010', debit: 0, credit: 100 },
      ],
    }),
    /finite/
  );
  assert.equal(state.journalEntries.length, journalCount, 'no voucher may be posted from coerced input');
});
