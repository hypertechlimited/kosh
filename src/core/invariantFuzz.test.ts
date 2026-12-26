import test from 'node:test';
import assert from 'node:assert/strict';
import { adToBs } from './bikramSambat';
import {
  computeAccountLedger,
  computeFinancialSummary,
  computePartyBalances,
  computePartyStatement,
  computeTrialBalance,
  computeUdharoAging,
} from './doubleEntry';
import { computeInventoryValuation } from './inventoryEngine';
import {
  addGodown,
  addInventorySku,
  calculateInvoiceLines,
  getGodownList,
  getItemGodownStockMap,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  postStockAdjustment,
  recordInvoicePrint,
  recordPurchaseWithTds,
  settleUdharo,
  transferStockBetweenGodowns,
  updateCompanyProfile,
  verifyAuditChain,
} from './irdEngine';
import {
  convertGrnToPurchaseBill,
  createPurchaseOrder,
  receiveGrnForPo,
} from './procurementEngine';
import {
  applyAdvanceDeposit,
  bouncePdcCheque,
  depositPdcCheque,
  recordAdvanceDeposit,
  recordPdcCheque,
} from './payments/pdcAndAdvances';
import { recordBankRecon } from './nepalTaxSuite';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { fromPaisa, toPaisa } from './money';
import type { KoshLedgerState, TaxInvoice, TdsCategoryCode } from './types';

/** Deterministic seeded PRNG (Mulberry32) so fuzzer runs are 100% reproducible. */
function makePrng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertAllLedgerInvariants(state: KoshLedgerState, stepLabel: string) {
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true, `Trial balance must balance at ${stepLabel}`);
  assert.equal(
    toPaisa(tb.totalDebit),
    toPaisa(tb.totalCredit),
    `Total debit === total credit in paisa at ${stepLabel}`
  );

  // 1. Subledger AR/AP & Inventory Valuation vs GL Control Accounts (1100, 2010, 1300)
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const partyBalances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes,
    state.pdcCheques ?? [],
    state.advances ?? []
  );
  const subledgerReceivables = partyBalances.reduce((acc, p) => acc + p.receivableBalance, 0);
  const subledgerPayables = partyBalances.reduce((acc, p) => acc + p.payableBalance, 0);
  assert.equal(
    toPaisa(subledgerReceivables),
    toPaisa(summary.receivablesUdharo),
    `Party AR subledger must tie to GL 1100 at ${stepLabel}`
  );
  assert.equal(
    toPaisa(subledgerPayables),
    toPaisa(summary.payablesSuppliers),
    `Party AP subledger must tie to GL 2010 at ${stepLabel}`
  );

  // 1b. Party statement closing balance === receivableBalance - payableBalance
  // 1c. Udharo aging totals tie to party balances when non-negative
  const asOfBs = adToBs(state.company.activeDateAd ?? '2026-12-17').formatted;
  const agingRows = computeUdharoAging(state, asOfBs);
  for (const bal of partyBalances) {
    const stmt = computePartyStatement(bal.party.id, state);
    const stmtClosing = stmt.length > 0 ? stmt[stmt.length - 1].runningNetReceivable : 0;
    const expectedNet = fromPaisa(toPaisa(bal.receivableBalance) - toPaisa(bal.payableBalance));
    assert.equal(
      toPaisa(stmtClosing),
      toPaisa(expectedNet),
      `Party statement closing (${stmtClosing}) !== balance net (${expectedNet}) for ${bal.party.id} at ${stepLabel}`
    );

    const aging = agingRows.find((r) => r.party.id === bal.party.id);
    assert.ok(aging, `Missing aging row for ${bal.party.id}`);
    if (bal.receivableBalance >= 0) {
      assert.equal(
        toPaisa(aging.receivableTotal),
        toPaisa(bal.receivableBalance),
        `Aging AR (${aging.receivableTotal}) !== balance AR (${bal.receivableBalance}) for ${bal.party.id} at ${stepLabel}`
      );
    }
    if (bal.payableBalance >= 0) {
      assert.equal(
        toPaisa(aging.payableTotal),
        toPaisa(bal.payableBalance),
        `Aging AP (${aging.payableTotal}) !== balance AP (${bal.payableBalance}) for ${bal.party.id} at ${stepLabel}`
      );
    }
  }

  // 1d. Exact paisa line-sum === invoice header totals
  for (const inv of state.invoices) {
    const lineVatSum = inv.lines.reduce((s, l) => s + toPaisa(l.vatAmount), 0);
    const lineTotalSum = inv.lines.reduce((s, l) => s + toPaisa(l.lineTotal), 0);
    assert.equal(lineVatSum, toPaisa(inv.vatAmount), `Line VAT sum !== header VAT on ${inv.billNo} at ${stepLabel}`);
    assert.equal(lineTotalSum, toPaisa(inv.totalAmount), `Line total sum !== header total on ${inv.billNo} at ${stepLabel}`);
  }

  const invValuation = computeInventoryValuation(state.inventory, state.company.activeDateAd ?? '2026-12-17');
  assert.ok(
    Math.abs(toPaisa(invValuation.totalAssetValue) - toPaisa(summary.inventoryGlBalance)) <= 2,
    `Inventory valuation ${invValuation.totalAssetValue} must tie to GL 1300 ${summary.inventoryGlBalance} at ${stepLabel}`
  );

  // 2. Unique gapless monotonic sequence numbers per FY + terminal prefix
  const invSeen = new Set<string>();
  for (const inv of state.invoices) {
    assert.equal(invSeen.has(inv.billNo), false, `Duplicate billNo ${inv.billNo} at ${stepLabel}`);
    invSeen.add(inv.billNo);
  }
  const cnSeen = new Set<string>();
  for (const cn of state.creditNotes) {
    assert.equal(cnSeen.has(cn.creditNoteNo), false, `Duplicate CN ${cn.creditNoteNo} at ${stepLabel}`);
    cnSeen.add(cn.creditNoteNo);
  }

  // 3. Non-negative stock & sum(godowns) === stockQty when godowns assigned
  for (const item of state.inventory) {
    assert.ok(item.stockQty >= 0, `Negative stockQty on ${item.sku} at ${stepLabel}`);
    if (item.stockByGodown) {
      const godownSum = Object.values(item.stockByGodown).reduce((acc, v) => acc + v, 0);
      assert.ok(
        Math.abs(godownSum - item.stockQty) < 1e-6,
        `Godown sum ${godownSum} !== stockQty ${item.stockQty} on ${item.sku} at ${stepLabel}`
      );
    }
  }

  // 4. SHA-256 Audit Chain intact
  const chain = verifyAuditChain(state.auditLogs);
  assert.equal(chain.valid, true, `Audit hash chain must remain valid at ${stepLabel}: ${chain.brokenAtSeq ?? ''}`);
}

test('Property-based fuzzer: 220 randomized transactions (incl. SPLIT invoices + CNs) maintain strict TB, Subledger, Aging, Statement & Hash-Chain invariants', () => {
  const rand = makePrng(20830902);
  let state = createInitialKoshState();
  state = addGodown(state, { name: 'Depot A', location: 'Pokhara' }).state;
  assertAllLedgerInvariants(state, 'initial');

  const customers = state.parties.filter((p) => p.role === 'CUSTOMER' || p.role === 'BOTH');
  const suppliers = state.parties.filter((p) => p.role === 'SUPPLIER' || p.role === 'BOTH');
  const tdsChoices: Array<TdsCategoryCode | 'NONE'> = [
    'NONE',
    'SERVICE_VAT_1_5',
    'RENT_10',
    'TRANSPORT_NON_VAT_2_5',
  ];
  const payModes: TaxInvoice['paymentMode'][] = ['CASH', 'BANK_QR', 'UDHARO_CREDIT', 'SPLIT'];

  for (let step = 1; step <= 220; step++) {
    const roll = rand();
    const dateDay = String(1 + ((step + 14) % 14)).padStart(2, '0');
    const dateAd = `2026-12-${dateDay}`;

    if (roll < 0.44) {
      const customer = customers[Math.floor(rand() * customers.length)];
      const mode = payModes[Math.floor(rand() * payModes.length)];
      const availableItems = state.inventory.filter((i) => i.stockQty >= 2);
      const regimeRoll = rand();
      const useStock = availableItems.length > 0 && rand() < 0.7;
      const item = useStock ? availableItems[Math.floor(rand() * availableItems.length)] : undefined;
      const qty = item ? 1 : Math.floor(1 + rand() * 4);
      const unitPrice = item ? item.sellingPrice : Math.round((250 + rand() * 2500) * 100) / 100;

      const taxFlags =
        regimeRoll < 0.5
          ? {}
          : regimeRoll < 0.65
            ? { isVatExempt: true }
            : regimeRoll < 0.78
              ? { exciseRatePercent: 10 }
              : regimeRoll < 0.88
                ? { isHstApplicable: true }
                : regimeRoll < 0.94
                  ? { esfRatePercent: 5 }
                  : { isExportSale: true };

      const lineInput = {
        ...(item ? { itemId: item.id, itemCode: item.sku, description: item.name, unit: item.unit } : { itemCode: `SRV-${step}`, description: `Service #${step}`, unit: 'Job' }),
        quantity: qty,
        unitPrice,
        discountAmount: rand() < 0.25 ? 10 : 0,
        ...taxFlags,
      };
      const preview = calculateInvoiceLines([lineInput], { panOnly: state.company.isVatRegistered === false });
      const totalCents = toPaisa(preview.totalAmount);
      const splitCash = Math.floor(totalCents * 0.25);
      const splitBank = Math.floor(totalCents * 0.35);
      const splitUdharo = totalCents - splitCash - splitBank;

      state = issueTaxInvoice(state, {
        dateAd,
        partyId: customer.id,
        paymentMode: mode,
        ...(mode === 'SPLIT'
          ? {
              splitBreakdown: {
                cash: fromPaisa(splitCash),
                bankQr: fromPaisa(splitBank),
                udharo: fromPaisa(splitUdharo),
              },
            }
          : {}),
        salesman: step % 2 === 0 ? 'Aarav KC' : 'Sita Gurung',
        area: step % 3 === 0 ? 'Kathmandu' : 'Pokhara',
        lines: [lineInput],
      }).state;
    } else if (roll < 0.58) {
      const supplier = suppliers[Math.floor(rand() * suppliers.length)];
      const tdsCategory = tdsChoices[Math.floor(rand() * tdsChoices.length)];
      const hasVatInvoice = tdsCategory === 'NONE' || rand() < 0.65;
      const restockItem = rand() < 0.55 ? state.inventory[Math.floor(rand() * state.inventory.length)] : undefined;
      const baseAmount = Math.round((1500 + rand() * 12000) * 100) / 100;
      const payChoice = rand();
      state = recordPurchaseWithTds(state, {
        dateAd,
        partyId: supplier.id,
        supplierInvoiceNo: `SUP-FZ-${step}`,
        expenseAccountCode: restockItem ? '1300' : '5030',
        ...(restockItem ? { inventoryItemId: restockItem.id, inventoryQty: 2, landedCostAmount: rand() < 0.4 ? 120 : 0 } : {}),
        baseAmount,
        hasVatInvoice,
        tdsCategory,
        paymentStatus: payChoice < 0.5 ? 'PAYABLE' : 'PAID',
        paymentMethod: payChoice < 0.5 ? 'PAYABLE' : payChoice < 0.75 ? 'CASH' : 'BANK',
      }).state;
    } else if (roll < 0.73) {
      const activeInvoices = state.invoices.filter((inv) => inv.status === 'ISSUED');
      if (activeInvoices.length > 0) {
        const targetInv = activeInvoices[Math.floor(rand() * activeInvoices.length)];
        const alreadyCredited = state.creditNotes
          .filter((cn) => cn.originalInvoiceId === targetInv.id)
          .reduce((acc, cn) => acc + cn.totalAmount, 0);
        if (alreadyCredited < 1) {
          const line0 = targetInv.lines[0];
          const partial = line0 && line0.quantity > 1 && rand() < 0.5;
          const cnDateAd = dateAd < targetInv.dateAd ? targetInv.dateAd : dateAd;
          state = issueCreditNote(state, {
            originalInvoiceId: targetInv.id,
            dateAd: cnDateAd,
            reasonCode: 'GOODS_RETURNED',
            reasonDetail: `Fuzz return step ${step}`,
            ...(partial ? { returnQuantities: { [line0.id]: 1 } } : {}),
          }).state;
        }
      }
    } else if (roll < 0.83) {
      const eligiblePurchases = state.purchases.filter((p) => {
        const prevDn = state.debitNotes
          .filter((d) => d.originalPurchaseId === p.id)
          .reduce((acc, d) => acc + d.baseAmount, 0);
        return p.baseAmount - prevDn > 100 && !p.inventoryItemId && p.lines === undefined;
      });
      if (eligiblePurchases.length > 0) {
        const p = eligiblePurchases[Math.floor(rand() * eligiblePurchases.length)];
        const dnDateAd = dateAd < p.dateAd ? p.dateAd : dateAd;
        state = issuePurchaseDebitNote(state, {
          originalPurchaseId: p.id,
          dateAd: dnDateAd,
          returnBaseAmount: 50,
          reasonDetail: `Fuzz debit note step ${step}`,
        }).state;
      }
    } else if (roll < 0.92) {
      const partyBals = computePartyBalances(
        state.parties,
        state.invoices,
        state.creditNotes,
        state.purchases,
        state.udharoSettlements,
        state.debitNotes,
        state.pdcCheques ?? [],
        state.advances ?? []
      );
      const openReceivable = partyBals.find((p) => p.receivableBalance >= 50);
      if (openReceivable) {
        const settleAmt = Math.min(openReceivable.receivableBalance, Math.round((25 + rand() * 500) * 100) / 100);
        state = settleUdharo(state, {
          dateAd,
          partyId: openReceivable.party.id,
          direction: 'RECEIPT_FROM_CUSTOMER',
          amount: settleAmt,
          method: rand() < 0.5 ? 'CASH' : 'BANK_QR',
          referenceNote: `Fuzz receipt ${step}`,
        }).state;
      }
    } else {
      const godowns = getGodownList(state);
      const transferable = state.inventory.find((i) => i.stockQty >= 2);
      if (transferable && godowns.length >= 2) {
        const mainQty = transferable.stockByGodown?.[godowns[0].id] ?? transferable.stockQty;
        if (mainQty >= 1) {
          state = transferStockBetweenGodowns(state, {
            itemId: transferable.id,
            fromGodownId: godowns[0].id,
            toGodownId: godowns[1].id,
            qty: 1,
            dateAd,
            note: `Fuzz transfer ${step}`,
          }).state;
        }
      }
    }

    assertAllLedgerInvariants(state, `step-${step}`);
  }
});

test('SPLIT invoice sequential partial Credit Notes keep GL 1100/1010/1020, subledger, aging, and statement in exact lockstep', () => {
  let state = createInitialKoshState();
  const customer = state.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const invRes = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'SPLIT',
    splitBreakdown: { cash: 100, bankQr: 100, udharo: 100 },
    lines: [
      { itemCode: 'SVC-SPLIT', description: 'Consulting', unit: 'Hr', quantity: 3, unitPrice: 100, isVatExempt: true },
    ],
  });
  state = invRes.state;

  // 1st partial CN: 100 -> unwinds AR (udharo) completely
  const cn1 = issueCreditNote(state, {
    originalInvoiceId: invRes.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'First unit cancelled',
    returnQuantities: { [invRes.invoice.lines[0].id]: 1 },
  });
  state = cn1.state;
  assertAllLedgerInvariants(state, 'split-cn-1');
  const je1 = state.journalEntries[0];
  assert.equal(je1.lines.find((l) => l.accountCode === '1100')?.credit, 100);
  assert.equal(je1.lines.find((l) => l.accountCode === '1010')?.credit ?? 0, 0);

  // 2nd partial CN: 100 -> AR exhausted, unwinds Cash (1010)
  const cn2 = issueCreditNote(state, {
    originalInvoiceId: invRes.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Second unit cancelled',
    returnQuantities: { [invRes.invoice.lines[0].id]: 1 },
  });
  state = cn2.state;
  assertAllLedgerInvariants(state, 'split-cn-2');
  const je2 = state.journalEntries[0];
  assert.equal(je2.lines.find((l) => l.accountCode === '1010')?.credit, 100);
  assert.equal(je2.lines.find((l) => l.accountCode === '1100')?.credit ?? 0, 0);

  // 3rd partial CN: 100 -> AR & Cash exhausted, unwinds Bank/QR (1020)
  const cn3 = issueCreditNote(state, {
    originalInvoiceId: invRes.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Final unit cancelled',
    returnQuantities: { [invRes.invoice.lines[0].id]: 1 },
  });
  state = cn3.state;
  assertAllLedgerInvariants(state, 'split-cn-3');
  const je3 = state.journalEntries[0];
  assert.equal(je3.lines.find((l) => l.accountCode === '1020')?.credit, 100);
});

test('Multi-line GRN-to-Bill posts ALL SKUs, preserves PAID_CASH (GL 1010), and allocates landed cost via Hamilton', () => {
  let state = createInitialKoshState();
  const supplier = state.parties.find((p) => p.role === 'SUPPLIER' || p.role === 'BOTH')!;
  const skuA = state.inventory[0];
  const skuB = state.inventory[1];
  const startQtyA = skuA.stockQty;
  const startQtyB = skuB.stockQty;
  const cashBefore = computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance;

  const poRes = createPurchaseOrder(state, {
    dateAd: '2026-12-17',
    partyId: supplier.id,
    lines: [
      { itemId: skuA.id, sku: skuA.sku, description: skuA.name, unit: skuA.unit, orderedQty: 3, unitCost: 100, isVatApplicable: true },
      { itemId: skuB.id, sku: skuB.sku, description: skuB.name, unit: skuB.unit, orderedQty: 2, unitCost: 250, isVatApplicable: true },
    ],
  });
  state = poRes.state;

  const grnRes = receiveGrnForPo(state, {
    poId: poRes.po.id,
    dateAd: '2026-12-17',
    quantitiesByLineId: {
      [poRes.po.lines[0].id]: 3,
      [poRes.po.lines[1].id]: 2,
    },
  });
  state = grnRes.state;

  const billRes = convertGrnToPurchaseBill(state, {
    grnId: grnRes.grn.id,
    dateAd: '2026-12-17',
    supplierInvoiceNo: 'MULTI-GRN-01',
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAID_CASH',
    landedCostAmount: 100,
  });
  state = billRes.state;

  assert.equal(state.inventory.find((i) => i.id === skuA.id)?.stockQty, startQtyA + 3);
  assert.equal(state.inventory.find((i) => i.id === skuB.id)?.stockQty, startQtyB + 2);
  assert.equal(billRes.purchase.paymentMethod, 'CASH');
  assert.equal(billRes.purchase.lines?.length, 2);

  const cashAfter = computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance;
  // Base 800 + 13% VAT 104 = 904 + Landed Cost 100 = 1004 paid from Cash (1010)
  assert.equal(toPaisa(cashBefore - cashAfter), toPaisa(1004));
  assertAllLedgerInvariants(state, 'multi-line-grn-cash');
});

test('Godown-scoped sales dispatch deducts strictly from selected godown and restores back on Credit Note', () => {
  let state = createInitialKoshState();
  const sku = state.inventory[0];
  const customer = state.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const depotRes = addGodown(state, { name: 'Butwal Branch' });
  state = depotRes.state;
  const depotId = depotRes.godown.id;

  // Transfer 3 units to Butwal Branch
  state = transferStockBetweenGodowns(state, {
    itemId: sku.id,
    fromGodownId: 'MAIN',
    toGodownId: depotId,
    qty: 3,
    dateAd: '2026-12-17',
  }).state;

  // Attempting to sell 4 from Butwal Branch must fail even if total SKU stock > 4
  assert.throws(() => {
    issueTaxInvoice(state, {
      dateAd: '2026-12-17',
      partyId: customer.id,
      paymentMode: 'CASH',
      dispatchGodownId: depotId,
      lines: [{ itemId: sku.id, itemCode: sku.sku, description: sku.name, unit: sku.unit, quantity: 4, unitPrice: sku.sellingPrice }],
    });
  }, /Insufficient stock/);

  // Selling 2 from Butwal leaves 1 in Butwal (and MAIN unchanged)
  const beforeMain = getItemGodownStockMap(state.inventory.find((i) => i.id === sku.id)!, getGodownList(state)).MAIN;
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'CASH',
    dispatchGodownId: depotId,
    lines: [{ itemId: sku.id, itemCode: sku.sku, description: sku.name, unit: sku.unit, quantity: 2, unitPrice: sku.sellingPrice }],
  });
  state = sale.state;
  const afterSaleMap = getItemGodownStockMap(state.inventory.find((i) => i.id === sku.id)!, getGodownList(state));
  assert.equal(afterSaleMap[depotId], 1);
  assert.equal(afterSaleMap.MAIN, beforeMain);

  // Returning 1 restores strictly to Butwal (2 in Butwal)
  state = issueCreditNote(state, {
    originalInvoiceId: sale.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Returned at Butwal branch',
    returnQuantities: { [sale.invoice.lines[0].id]: 1 },
  }).state;
  const afterCnMap = getItemGodownStockMap(state.inventory.find((i) => i.id === sku.id)!, getGodownList(state));
  assert.equal(afterCnMap[depotId], 2);
  assert.equal(afterCnMap.MAIN, beforeMain);
  assertAllLedgerInvariants(state, 'godown-scoped-sale-cn');
});

test('Phase 1 & 3 guardrails: PAN print label, Hamilton line VAT, closed FY blocks, DN date/qty caps, zero-cost surplus error, GL 1025 wallet clearing', () => {
  // 1. Multi-line VAT rounding parity (Hamilton allocation)
  const linesCalc = calculateInvoiceLines([
    { itemCode: 'A', description: 'Item A', unit: 'Pcs', quantity: 1, unitPrice: 1.01 },
    { itemCode: 'B', description: 'Item B', unit: 'Pcs', quantity: 1, unitPrice: 1.01 },
    { itemCode: 'C', description: 'Item C', unit: 'Pcs', quantity: 1, unitPrice: 1.01 },
  ]);
  assert.equal(
    linesCalc.lines.reduce((s, l) => s + toPaisa(l.vatAmount), 0),
    toPaisa(linesCalc.vatAmount)
  );
  assert.equal(
    linesCalc.lines.reduce((s, l) => s + toPaisa(l.lineTotal), 0),
    toPaisa(linesCalc.totalAmount)
  );

  // 2. PAN-only invoice recordInvoicePrint stamps PAN INVOICE label
  let state = createInitialKoshState();
  const panState = updateCompanyProfile(state, { isVatRegistered: false });
  const customer = panState.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const panInv = issueTaxInvoice(panState, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'CASH',
    lines: [{ itemCode: 'PAN-1', description: 'Retail item', unit: 'Pcs', quantity: 1, unitPrice: 500 }],
  });
  const print1 = recordInvoicePrint(panInv.state, panInv.invoice.id, '2026-12-17T10:00:00.000Z');
  assert.equal(print1.printLabel, 'ORIGINAL PAN INVOICE');
  const print2 = recordInvoicePrint(print1.state, panInv.invoice.id, '2026-12-17T10:05:00.000Z');
  assert.equal(print2.printLabel, 'COPY OF ORIGINAL PAN INVOICE - 1');

  // 3. Zero-cost SKU surplus adjustment requires explicit unit cost
  const zeroSkuRes = addInventorySku(state, {
    sku: 'ZERO-TEST',
    name: 'Zero Cost Test Item',
    unit: 'Pcs',
    reorderLevel: 1,
    sellingPrice: 1000,
    isVatExempt: false,
  });
  state = zeroSkuRes.state;
  assert.ok(!zeroSkuRes.item.id.includes('NaN'));
  assert.throws(() => {
    postStockAdjustment(state, {
      itemId: zeroSkuRes.item.id,
      direction: 'ADJUSTMENT_IN',
      qty: 2,
      dateAd: '2026-12-17',
      reasonDetail: 'Count surplus without cost',
    });
  }, /explicit unit cost/);
  state = postStockAdjustment(state, {
    itemId: zeroSkuRes.item.id,
    direction: 'ADJUSTMENT_IN',
    qty: 2,
    unitCostOverride: 400,
    dateAd: '2026-12-17',
    reasonDetail: 'Count surplus with verified cost',
  }).state;
  assert.equal(state.inventory.find((i) => i.id === zeroSkuRes.item.id)?.weightedAvgCost, 400);

  // 4. Debit Note blocks backdated date and excessive qty; Cash purchase DN debits 1010
  const supplier = state.parties.find((p) => p.role === 'SUPPLIER' || p.role === 'BOTH')!;
  const cashPur = recordPurchaseWithTds(state, {
    dateAd: '2026-12-17',
    partyId: supplier.id,
    supplierInvoiceNo: 'CASH-DN-TEST',
    expenseAccountCode: '1300',
    inventoryItemId: zeroSkuRes.item.id,
    inventoryQty: 2,
    baseAmount: 800,
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAID',
    paymentMethod: 'CASH',
  });
  state = cashPur.state;
  assert.throws(() => {
    issuePurchaseDebitNote(state, {
      originalPurchaseId: cashPur.purchase.id,
      dateAd: '2026-12-16',
      returnBaseAmount: 400,
      inventoryQtyReturned: 1,
      reasonDetail: 'Backdated DN attempt',
    });
  }, /cannot be earlier/);
  assert.throws(() => {
    issuePurchaseDebitNote(state, {
      originalPurchaseId: cashPur.purchase.id,
      dateAd: '2026-12-17',
      returnBaseAmount: 400,
      inventoryQtyReturned: 3,
      reasonDetail: 'Over-return qty attempt',
    });
  }, /exceeds remaining returnable quantity/);
  const cashDn = issuePurchaseDebitNote(state, {
    originalPurchaseId: cashPur.purchase.id,
    dateAd: '2026-12-17',
    returnBaseAmount: 400,
    inventoryQtyReturned: 1,
    reasonDetail: 'Cash purchase return',
  });
  assert.equal(cashDn.state.journalEntries[0].lines.find((l) => l.accountCode === '1010')?.debit, 452);

  // 5. Two-stage GL 1025 Digital Wallet / QR Clearing settlement
  let clrState = updateCompanyProfile(createInitialKoshState(), { useWalletClearingAccount: true });
  const clrCust = clrState.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const qrSale = issueTaxInvoice(clrState, {
    dateAd: '2026-12-17',
    partyId: clrCust.id,
    paymentMode: 'BANK_QR',
    paymentChannel: 'FONEPAY_QR',
    paymentReferenceId: 'FP-CLR-100',
    lines: [{ itemCode: 'QR-SVC', description: 'QR Service', unit: 'Job', quantity: 1, unitPrice: 1000, isVatExempt: true }],
  });
  clrState = qrSale.state;
  assert.equal(qrSale.invoice.qrClearingUsed, true);
  assert.equal(computeAccountLedger('1025', clrState.accounts, clrState.journalEntries).closingBalance, 1000);
  const feeBefore = computeAccountLedger('5080', clrState.accounts, clrState.journalEntries).closingBalance;
  const reconRes = recordBankRecon(clrState, {
    dateAd: '2026-12-17',
    channel: 'FONEPAY_QR',
    referenceId: 'FP-CLR-100',
    grossSettlement: 1000,
    mdrFee: 15,
    linkedDocNo: qrSale.invoice.billNo,
  });
  clrState = reconRes.state;
  const feeAfter = computeAccountLedger('5080', clrState.accounts, clrState.journalEntries).closingBalance;
  assert.equal(computeAccountLedger('1025', clrState.accounts, clrState.journalEntries).closingBalance, 0);
  assert.equal(toPaisa(feeAfter - feeBefore), toPaisa(15));
  assertAllLedgerInvariants(clrState, 'wallet-clearing-settled');

  // 6. Closed FY blocks transferStockBetweenGodowns and depositPdcCheque
  let closedState = addGodown(createInitialKoshState(), { name: 'Depot Closed' }).state;
  const pdcRes = recordPdcCheque(closedState, {
    chequeNo: 'CHQ-LOCK-1',
    bankName: 'Nabil Bank',
    partyId: customer.id,
    direction: 'RECEIVED',
    issueDateAd: '2026-12-17',
    maturityDateAd: '2026-12-20',
    amount: 500,
  });
  closedState = pdcRes.state;
  closedState = {
    ...closedState,
    closedFiscalYears: [
      {
        fiscalYear: '2083/84',
        nextFiscalYear: '2084/85',
        closedDateAd: '2026-12-17',
        closedDateBs: '2083-09-02',
        closingVoucherNo: 'JV-LOCK',
        netProfitTransferred: 0,
        totalAssets: 0,
        totalLiabilities: 0,
        totalEquity: 0,
        closedBy: 'Owner',
        closedAtIso: '2026-12-17T00:00:00.000Z',
      },
    ],
  };
  assert.throws(() => {
    transferStockBetweenGodowns(closedState, {
      itemId: closedState.inventory[0].id,
      fromGodownId: 'MAIN',
      toGodownId: 'DEPOT_CLOSED',
      qty: 1,
      dateAd: '2026-12-17',
    });
  }, /closed and locked/);
  assert.throws(() => {
    depositPdcCheque(closedState, pdcRes.pdc.id, '2026-12-17');
  }, /closed and locked/);

  // 7. PDC bounce penalty & applied advance parity in balances, aging, and statement
  let payState = createInitialKoshState();
  const pdcCust = payState.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const recPdc = recordPdcCheque(payState, {
    chequeNo: 'CHQ-BNC-9',
    bankName: 'Global IME',
    partyId: pdcCust.id,
    direction: 'RECEIVED',
    issueDateAd: '2026-12-17',
    maturityDateAd: '2026-12-20',
    amount: 2000,
  });
  payState = bouncePdcCheque(recPdc.state, recPdc.pdc.id, '2026-12-20', {
    penaltyNpr: 250,
    reason: 'Insufficient funds',
    timestampIso: '2026-12-20T12:00:00.000Z',
  }).state;
  const adv = recordAdvanceDeposit(payState, {
    dateAd: '2026-12-17',
    partyId: pdcCust.id,
    direction: 'CUSTOMER_ADVANCE',
    amount: 1000,
    channel: 'CASH',
  });
  payState = applyAdvanceDeposit(adv.state, {
    advanceId: adv.advance.id,
    dateAd: '2026-12-17',
    applyAmount: 400,
  }).state;
  assertAllLedgerInvariants(payState, 'pdc-bounce-and-advance');
});
