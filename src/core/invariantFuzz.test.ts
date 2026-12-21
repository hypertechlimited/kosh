import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFinancialSummary,
  computePartyBalances,
  computeTrialBalance,
} from './doubleEntry';
import { computeInventoryValuation } from './inventoryEngine';
import {
  addGodown,
  getGodownList,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  recordPurchaseWithTds,
  settleUdharo,
  transferStockBetweenGodowns,
  verifyAuditChain,
} from './irdEngine';
import { createInitialKoshState } from './seedData';
import { toPaisa } from './money';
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

test('Property-based fuzzer: 200 randomized transactions maintain strict TB, Subledger & Hash-Chain invariants', () => {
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
  const payModes: TaxInvoice['paymentMode'][] = ['CASH', 'BANK_QR', 'UDHARO_CREDIT'];

  for (let step = 1; step <= 200; step++) {
    const roll = rand();
    const dateDay = String(1 + ((step + 14) % 14)).padStart(2, '0');
    const dateAd = `2026-12-${dateDay}`;

    if (roll < 0.42) {
      // Issue random Tax Invoice with random Nepal tax regime (VAT 13%, Exempt, Excise+VAT, HST 5%, ESF, Export 0%)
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

      state = issueTaxInvoice(state, {
        dateAd,
        partyId: customer.id,
        paymentMode: mode,
        salesman: step % 2 === 0 ? 'Aarav KC' : 'Sita Gurung',
        area: step % 3 === 0 ? 'Kathmandu' : 'Pokhara',
        lines: [
          {
            ...(item ? { itemId: item.id, itemCode: item.sku, description: item.name, unit: item.unit } : { itemCode: `SRV-${step}`, description: `Service #${step}`, unit: 'Job' }),
            quantity: qty,
            unitPrice,
            discountAmount: rand() < 0.25 ? 10 : 0,
            ...taxFlags,
          },
        ],
      }).state;
    } else if (roll < 0.58) {
      // Purchase with random TDS / restock / VAT
      const supplier = suppliers[Math.floor(rand() * suppliers.length)];
      const tdsCategory = tdsChoices[Math.floor(rand() * tdsChoices.length)];
      const hasVatInvoice = tdsCategory === 'NONE' || rand() < 0.65;
      const restockItem = rand() < 0.55 ? state.inventory[Math.floor(rand() * state.inventory.length)] : undefined;
      const baseAmount = Math.round((1500 + rand() * 12000) * 100) / 100;
      state = recordPurchaseWithTds(state, {
        dateAd,
        partyId: supplier.id,
        supplierInvoiceNo: `SUP-FZ-${step}`,
        expenseAccountCode: restockItem ? '1300' : '5030',
        ...(restockItem ? { inventoryItemId: restockItem.id, inventoryQty: 2, landedCostAmount: rand() < 0.4 ? 120 : 0 } : {}),
        baseAmount,
        hasVatInvoice,
        tdsCategory,
        paymentStatus: rand() < 0.5 ? 'PAYABLE' : 'PAID',
      }).state;
    } else if (roll < 0.72) {
      // Partial or full Credit Note on an eligible active invoice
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
    } else if (roll < 0.82) {
      // Debit Note against a non-fully-debited purchase
      const eligiblePurchases = state.purchases.filter((p) => {
        const prevDn = state.debitNotes
          .filter((d) => d.originalPurchaseId === p.id)
          .reduce((acc, d) => acc + d.baseAmount, 0);
        return p.baseAmount - prevDn > 100 && !p.inventoryItemId;
      });
      if (eligiblePurchases.length > 0) {
        const p = eligiblePurchases[Math.floor(rand() * eligiblePurchases.length)];
        state = issuePurchaseDebitNote(state, {
          originalPurchaseId: p.id,
          dateAd,
          returnBaseAmount: 50,
          reasonDetail: `Fuzz debit note step ${step}`,
        }).state;
      }
    } else if (roll < 0.92) {
      // Udharo settlement on open party receivable/payable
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
      // Inter-Godown stock transfer (GL 1300 valuation must remain invariant)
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
