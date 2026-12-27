import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adToBs,
  bsToAd,
  BS_MONTH_DAYS,
  getTodayAdIso,
  isValidAdIsoDate,
  resolveActiveDateAd,
} from './bikramSambat';
import {
  computeFinancialSummary,
  computePartyBalances,
  computePartyStatement,
  computeTrialBalance,
  computeUdharoAging,
} from './doubleEntry';
import { computeInventoryValuation } from './inventoryEngine';
import {
  addGodown,
  calculateInvoiceLines,
  getGodownList,
  issueCreditNote,
  issuePurchaseDebitNote,
  issueTaxInvoice,
  postStockAdjustment,
  recordPurchaseWithTds,
  settleUdharo,
  transferStockBetweenGodowns,
  updateCompanyProfile,
  verifyAndPrepareRestore,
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
  clearPdcCheque,
  depositPdcCheque,
  recordAdvanceDeposit,
  recordPdcCheque,
} from './payments/pdcAndAdvances';
import { recordBankRecon } from './nepalTaxSuite';
import { recordCrmFollowUp, resolveCrmFollowUp } from './crmEngine';
import { convertForeignToNpr, NRB_INR_PEGGED_RATE } from './erpMath';
import { escapePrintHtmlText, sanitizePrintHtmlFragment } from './printEngine';
import { escapeCsvCell } from './excelExport';
import { closeFiscalYearAndRollover } from './fiscalClosingEngine';
import { validateSyncServerUrl } from './serverSync';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { fromPaisa, toPaisa } from './money';
import type {
  CrmFollowUpChannel,
  CrmFollowUpOutcome,
  KoshLedgerState,
  TaxInvoice,
  TdsCategoryCode,
} from './types';

/** Deterministic seeded PRNG (Mulberry32) for reproducible VOPR simulations. */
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

/**
 * Independent Differential Raw-Journal Oracle (TigerBeetle-inspired):
 * Dumb from-scratch accumulator over raw `journalEntries` lines in integer paisa.
 * Does NOT reuse `computeTrialBalance` or `computeAccountLedger` so shared bugs
 * cannot hide behind self-consistent helpers.
 */
function runRawJournalOracle(state: KoshLedgerState) {
  let totalDebitPaisa = 0;
  let totalCreditPaisa = 0;
  const byAccount = new Map<string, { debitPaisa: number; creditPaisa: number }>();

  const validAccountCodes = new Set(state.accounts.map((a) => a.code));
  for (const je of state.journalEntries) {
    let jeDr = 0;
    let jeCr = 0;
    for (const line of je.lines) {
      assert.equal(
        validAccountCodes.has(line.accountCode),
        true,
        `Orphaned accountCode "${line.accountCode}" in voucher ${je.voucherNo} (TB would silently drop it!)`
      );
      const dr = toPaisa(line.debit);
      const cr = toPaisa(line.credit);
      assert.ok(dr >= 0, `Negative debit in voucher ${je.voucherNo}`);
      assert.ok(cr >= 0, `Negative credit in voucher ${je.voucherNo}`);
      jeDr += dr;
      jeCr += cr;
      totalDebitPaisa += dr;
      totalCreditPaisa += cr;
      const bucket = byAccount.get(line.accountCode) ?? { debitPaisa: 0, creditPaisa: 0 };
      bucket.debitPaisa += dr;
      bucket.creditPaisa += cr;
      byAccount.set(line.accountCode, bucket);
    }
    assert.equal(jeDr, jeCr, `Journal entry ${je.voucherNo} out of balance: Dr ${jeDr} vs Cr ${jeCr}`);
  }

  assert.equal(
    totalDebitPaisa,
    totalCreditPaisa,
    `Global raw oracle Dr ${totalDebitPaisa} !== Cr ${totalCreditPaisa}`
  );

  let netDebitSumPaisa = 0;
  let netCreditSumPaisa = 0;
  for (const bucket of byAccount.values()) {
    const diff = bucket.debitPaisa - bucket.creditPaisa;
    if (diff > 0) netDebitSumPaisa += diff;
    else if (diff < 0) netCreditSumPaisa += Math.abs(diff);
  }
  assert.equal(
    netDebitSumPaisa,
    netCreditSumPaisa,
    `Global raw oracle net Dr ${netDebitSumPaisa} !== net Cr ${netCreditSumPaisa}`
  );

  const debitNetPaisa = (code: string) => {
    const b = byAccount.get(code);
    return b ? b.debitPaisa - b.creditPaisa : 0;
  };
  const creditNetPaisa = (code: string) => {
    const b = byAccount.get(code);
    return b ? b.creditPaisa - b.debitPaisa : 0;
  };

  return { totalDebitPaisa, totalCreditPaisa, netDebitSumPaisa, netCreditSumPaisa, byAccount, debitNetPaisa, creditNetPaisa };
}

interface DriftMetrics {
  maxInventoryDriftPaisa: number;
  maxInventoryDriftLabel: string;
}

function assertVoprInvariants(
  state: KoshLedgerState,
  label: string,
  metrics: DriftMetrics
) {
  const oracle = runRawJournalOracle(state);

  // Differential check: production TB net balances agree with dumb raw-journal oracle
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true, `TB must balance at ${label}`);
  assert.equal(toPaisa(tb.totalDebit), oracle.netDebitSumPaisa, `TB net Dr !== raw oracle net Dr at ${label}`);
  assert.equal(toPaisa(tb.totalCredit), oracle.netCreditSumPaisa, `TB net Cr !== raw oracle net Cr at ${label}`);

  // Control account tie-outs against independent raw-journal sums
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

  const subArPaisa = partyBalances.reduce((s, p) => s + toPaisa(p.receivableBalance), 0);
  const subApPaisa = partyBalances.reduce((s, p) => s + toPaisa(p.payableBalance), 0);
  assert.equal(subArPaisa, oracle.debitNetPaisa('1100'), `AR subledger !== raw GL 1100 at ${label}`);
  assert.equal(subApPaisa, oracle.creditNetPaisa('2010'), `AP subledger !== raw GL 2010 at ${label}`);
  assert.equal(
    toPaisa(summary.receivablesUdharo),
    oracle.debitNetPaisa('1100'),
    `Summary AR !== raw GL 1100 at ${label}`
  );
  assert.equal(
    toPaisa(summary.payablesSuppliers),
    oracle.creditNetPaisa('2010'),
    `Summary AP !== raw GL 2010 at ${label}`
  );

  // Wallet clearing transit (GL 1025) must never go negative under matched clearing
  assert.ok(
    oracle.debitNetPaisa('1025') >= 0,
    `GL 1025 wallet clearing went negative (${oracle.debitNetPaisa('1025')}p) at ${label}`
  );

  // Inventory valuation vs raw GL 1300 (measure exact drift across seeds!)
  const invValuation = computeInventoryValuation(state.inventory, state.company.activeDateAd ?? '2026-12-17');
  const invDrift = Math.abs(toPaisa(invValuation.totalAssetValue) - oracle.debitNetPaisa('1300'));
  if (invDrift > metrics.maxInventoryDriftPaisa) {
    metrics.maxInventoryDriftPaisa = invDrift;
    metrics.maxInventoryDriftLabel = `${label} (val=${invValuation.totalAssetValue}, gl=${fromPaisa(oracle.debitNetPaisa('1300'))})`;
  }
  assert.ok(
    invDrift <= 2,
    `Inventory valuation drift ${invDrift}p exceeds 2p tolerance at ${label}: val=${invValuation.totalAssetValue}, gl1300=${fromPaisa(oracle.debitNetPaisa('1300'))}`
  );

  // Statements & Aging tie-out
  const asOfBs = adToBs(state.company.activeDateAd ?? '2026-12-17').formatted;
  const agingRows = computeUdharoAging(state, asOfBs);
  for (const bal of partyBalances) {
    const stmt = computePartyStatement(bal.party.id, state);
    const stmtClosing = stmt.length > 0 ? stmt[stmt.length - 1].runningNetReceivable : 0;
    const expectedNetPaisa = toPaisa(bal.receivableBalance) - toPaisa(bal.payableBalance);
    assert.equal(toPaisa(stmtClosing), expectedNetPaisa, `Statement closing mismatch for ${bal.party.id} at ${label}`);

    const aging = agingRows.find((r) => r.party.id === bal.party.id);
    assert.ok(aging, `Missing aging row for ${bal.party.id} at ${label}`);
    if (bal.receivableBalance >= 0) {
      assert.equal(toPaisa(aging.receivableTotal), toPaisa(bal.receivableBalance), `Aging AR mismatch for ${bal.party.id} at ${label}`);
    }
    if (bal.payableBalance >= 0) {
      assert.equal(toPaisa(aging.payableTotal), toPaisa(bal.payableBalance), `Aging AP mismatch for ${bal.party.id} at ${label}`);
    }
  }

  // Unique gapless document sequences
  const billNos = new Set<string>();
  for (const inv of state.invoices) {
    assert.equal(billNos.has(inv.billNo), false, `Duplicate billNo ${inv.billNo} at ${label}`);
    billNos.add(inv.billNo);
  }
  const cnNos = new Set<string>();
  for (const cn of state.creditNotes) {
    assert.equal(cnNos.has(cn.creditNoteNo), false, `Duplicate creditNoteNo ${cn.creditNoteNo} at ${label}`);
    cnNos.add(cn.creditNoteNo);
  }
  const jeNos = new Set<string>();
  for (const je of state.journalEntries) {
    assert.equal(jeNos.has(je.voucherNo), false, `Duplicate voucherNo ${je.voucherNo} at ${label}`);
    jeNos.add(je.voucherNo);
  }

  // Non-negative inventory & godown conservation
  for (const item of state.inventory) {
    assert.ok(item.stockQty >= 0, `Negative stockQty on ${item.sku} at ${label}`);
    if (item.stockByGodown) {
      const godownSum = Object.values(item.stockByGodown).reduce((s, q) => s + q, 0);
      assert.ok(
        Math.abs(godownSum - item.stockQty) < 1e-6,
        `Godown sum ${godownSum} !== stockQty ${item.stockQty} on ${item.sku} at ${label}`
      );
    }
  }

  // SHA-256 audit hash chain integrity
  const chain = verifyAuditChain(state.auditLogs);
  assert.equal(chain.valid, true, `Audit chain broken at ${label}: seq=${chain.brokenAtSeq ?? '?'}`);
}

test('Multi-seed VOPR deterministic simulation (10 seeds × 120 ops) with raw-journal oracle & mid-run backup/restore round-trip', () => {
  const seeds = [
    101, 2083, 4242, 9999, 20830101,
    314159, 271828, 777777, 1337007, 98765432,
  ];
  const opsPerSeed = 120;
  const metrics: DriftMetrics = { maxInventoryDriftPaisa: 0, maxInventoryDriftLabel: 'none' };
  const tdsChoices: Array<TdsCategoryCode | 'NONE'> = [
    'NONE',
    'SERVICE_VAT_1_5',
    'RENT_10',
    'TRANSPORT_NON_VAT_2_5',
  ];
  const payModes: TaxInvoice['paymentMode'][] = ['CASH', 'BANK_QR', 'UDHARO_CREDIT', 'SPLIT'];
  const crmChannels: CrmFollowUpChannel[] = ['PHONE', 'WHATSAPP', 'VISIT', 'EMAIL'];
  const crmOutcomes: CrmFollowUpOutcome[] = ['PROMISED', 'NO_ANSWER', 'DISPUTED', 'PAID', 'FOLLOW_UP'];

  let totalOpsExecuted = 0;

  for (const seed of seeds) {
    const rand = makePrng(seed);
    let state = createInitialKoshState();
    state = updateCompanyProfile(state, { useWalletClearingAccount: true });
    state = addGodown(state, { name: `Branch ${seed % 100}`, location: 'Birgunj' }).state;

    const customers = state.parties.filter((p) => p.role === 'CUSTOMER' || p.role === 'BOTH');
    const suppliers = state.parties.filter((p) => p.role === 'SUPPLIER' || p.role === 'BOTH');

    for (let step = 1; step <= opsPerSeed; step++) {
      const roll = rand();
      const day = String(1 + ((step + seed) % 14)).padStart(2, '0');
      const dateAd = `2026-12-${day}`;
      const label = `seed=${seed}/step=${step}`;

      if (roll < 0.28) {
        // Sales (taxable, exempt, excise, HST, ESF, export, SPLIT, QR clearing 1025)
        const customer = customers[Math.floor(rand() * customers.length)];
        const mode = payModes[Math.floor(rand() * payModes.length)];
        const stockPool = state.inventory.filter((i) => i.stockQty >= 2);
        const item = stockPool.length > 0 && rand() < 0.6 ? stockPool[Math.floor(rand() * stockPool.length)] : undefined;
        const godowns = getGodownList(state);
        const godownId = item && item.stockByGodown
          ? godowns.find((g) => (item.stockByGodown?.[g.id] ?? 0) >= 1)?.id
          : undefined;
        const qty = item ? 1 : Math.floor(1 + rand() * 3);
        const unitPrice = item ? item.sellingPrice : Math.round((300 + rand() * 2000) * 100) / 100;
        const regime = rand();
        const taxFlags =
          regime < 0.45
            ? {}
            : regime < 0.6
              ? { isVatExempt: true }
              : regime < 0.72
                ? { exciseRatePercent: 10 }
                : regime < 0.84
                  ? { isHstApplicable: true }
                  : regime < 0.92
                    ? { esfRatePercent: 5 }
                    : { isExportSale: true };

        const lineInput = {
          ...(item
            ? { itemId: item.id, itemCode: item.sku, description: item.name, unit: item.unit, godownId }
            : { itemCode: `VOPR-${seed}-${step}`, description: `Service ${step}`, unit: 'Job' }),
          quantity: qty,
          unitPrice,
          discountAmount: rand() < 0.2 ? 5.25 : 0,
          ...taxFlags,
        };
        const preview = calculateInvoiceLines([lineInput], { panOnly: state.company.isVatRegistered === false });
        const totalPaisa = toPaisa(preview.totalAmount);
        const sCash = Math.floor(totalPaisa * 0.25);
        const sBank = Math.floor(totalPaisa * 0.35);
        const sUdharo = totalPaisa - sCash - sBank;

        state = issueTaxInvoice(state, {
          dateAd,
          partyId: customer.id,
          paymentMode: mode,
          ...(mode === 'SPLIT'
            ? { splitBreakdown: { cash: fromPaisa(sCash), bankQr: fromPaisa(sBank), udharo: fromPaisa(sUdharo) } }
            : {}),
          lines: [lineInput],
        }).state;
      } else if (roll < 0.40) {
        // Purchases (VAT / non-VAT / TDS / stock / landed cost)
        const supplier = suppliers[Math.floor(rand() * suppliers.length)];
        const tdsCategory = tdsChoices[Math.floor(rand() * tdsChoices.length)];
        const restock = rand() < 0.5 ? state.inventory[Math.floor(rand() * state.inventory.length)] : undefined;
        const payRoll = rand();
        state = recordPurchaseWithTds(state, {
          dateAd,
          partyId: supplier.id,
          supplierInvoiceNo: `VOPR-SUP-${seed}-${step}`,
          expenseAccountCode: restock ? '1300' : '5030',
          ...(restock ? { inventoryItemId: restock.id, inventoryQty: 2, landedCostAmount: rand() < 0.4 ? 75.5 : 0 } : {}),
          baseAmount: Math.round((1200 + rand() * 8000) * 100) / 100,
          hasVatInvoice: tdsCategory === 'NONE' || rand() < 0.7,
          tdsCategory,
          paymentStatus: payRoll < 0.55 ? 'PAYABLE' : 'PAID',
          paymentMethod: payRoll < 0.55 ? 'PAYABLE' : payRoll < 0.78 ? 'CASH' : 'BANK',
        }).state;
      } else if (roll < 0.50) {
        // Credit Note (full or partial)
        const activeInvs = state.invoices.filter((inv) => inv.status === 'ISSUED');
        if (activeInvs.length > 0) {
          const target = activeInvs[Math.floor(rand() * activeInvs.length)];
          const credited = state.creditNotes
            .filter((cn) => cn.originalInvoiceId === target.id)
            .reduce((s, cn) => s + cn.totalAmount, 0);
          if (credited < 0.01) {
            const cnDate = dateAd < target.dateAd ? target.dateAd : dateAd;
            state = issueCreditNote(state, {
              originalInvoiceId: target.id,
              dateAd: cnDate,
              reasonCode: 'GOODS_RETURNED',
              reasonDetail: `VOPR return ${label}`,
            }).state;
          }
        }
      } else if (roll < 0.57) {
        // Purchase Debit Note
        const eligible = state.purchases.filter((p) => {
          const prevDn = state.debitNotes
            .filter((d) => d.originalPurchaseId === p.id)
            .reduce((s, d) => s + d.baseAmount, 0);
          return p.baseAmount - prevDn > 100 && !p.inventoryItemId && p.lines === undefined;
        });
        if (eligible.length > 0) {
          const p = eligible[Math.floor(rand() * eligible.length)];
          const dnDate = dateAd < p.dateAd ? p.dateAd : dateAd;
          state = issuePurchaseDebitNote(state, {
            originalPurchaseId: p.id,
            dateAd: dnDate,
            returnBaseAmount: 40,
            reasonDetail: `VOPR DN ${label}`,
          }).state;
        }
      } else if (roll < 0.64) {
        // Udharo settlement
        const bals = computePartyBalances(
          state.parties,
          state.invoices,
          state.creditNotes,
          state.purchases,
          state.udharoSettlements,
          state.debitNotes,
          state.pdcCheques ?? [],
          state.advances ?? []
        );
        const openCust = bals.find((b) => b.receivableBalance >= 50);
        if (openCust) {
          const amt = Math.min(openCust.receivableBalance, Math.round((20 + rand() * 400) * 100) / 100);
          state = settleUdharo(state, {
            dateAd,
            partyId: openCust.party.id,
            direction: 'RECEIPT_FROM_CUSTOMER',
            amount: amt,
            method: rand() < 0.5 ? 'CASH' : 'BANK_QR',
            referenceNote: `VOPR set ${step}`,
          }).state;
        }
      } else if (roll < 0.70) {
        // Godown transfer
        const godowns = getGodownList(state);
        const item = state.inventory.find((i) => i.stockQty >= 2);
        if (item && godowns.length >= 2) {
          const mainQty = item.stockByGodown?.[godowns[0].id] ?? item.stockQty;
          if (mainQty >= 1) {
            state = transferStockBetweenGodowns(state, {
              itemId: item.id,
              fromGodownId: godowns[0].id,
              toGodownId: godowns[1].id,
              qty: 1,
              dateAd,
              note: `VOPR transfer ${step}`,
            }).state;
          }
        }
      } else if (roll < 0.78) {
        // PDC lifecycle: RECEIVED/ISSUED -> DEPOSIT -> CLEAR or BOUNCE
        const existingOpen = (state.pdcCheques ?? []).find((c) => c.status === 'IN_HAND' || c.status === 'DEPOSITED');
        if (existingOpen && rand() < 0.65) {
          if (existingOpen.status === 'IN_HAND' && rand() < 0.5) {
            state = depositPdcCheque(state, existingOpen.id, dateAd).state;
          } else if (rand() < 0.55) {
            state = clearPdcCheque(state, existingOpen.id, dateAd).state;
          } else {
            state = bouncePdcCheque(state, existingOpen.id, dateAd, {
              penaltyNpr: rand() < 0.5 ? 250 : 0,
              reason: 'Insufficient funds',
            }).state;
          }
        } else {
          const isRecv = rand() < 0.55;
          const party = isRecv
            ? customers[Math.floor(rand() * customers.length)]
            : suppliers[Math.floor(rand() * suppliers.length)];
          state = recordPdcCheque(state, {
            chequeNo: `CHQ-${seed}-${step}`,
            bankName: 'Nabil Bank',
            partyId: party.id,
            direction: isRecv ? 'RECEIVED' : 'ISSUED',
            issueDateAd: dateAd,
            maturityDateAd: '2026-12-28',
            amount: Math.round((200 + rand() * 800) * 100) / 100,
          }).state;
        }
      } else if (roll < 0.85) {
        // Advance deposits: RECORD -> APPLY
        const openAdv = (state.advances ?? []).find((a) => a.status === 'OPEN' || a.status === 'PARTIALLY_APPLIED');
        if (openAdv && openAdv.remainingAmount >= 10 && rand() < 0.55) {
          const applyAmt = Math.min(openAdv.remainingAmount, Math.round((10 + rand() * 150) * 100) / 100);
          state = applyAdvanceDeposit(state, {
            advanceId: openAdv.id,
            dateAd,
            applyAmount: applyAmt,
            linkedRef: `VOPR-APP-${step}`,
          }).state;
        } else {
          const isCust = rand() < 0.5;
          const party = isCust
            ? customers[Math.floor(rand() * customers.length)]
            : suppliers[Math.floor(rand() * suppliers.length)];
          state = recordAdvanceDeposit(state, {
            dateAd,
            partyId: party.id,
            direction: isCust ? 'CUSTOMER_ADVANCE' : 'SUPPLIER_ADVANCE',
            amount: Math.round((150 + rand() * 600) * 100) / 100,
            channel: rand() < 0.5 ? 'CASH' : 'BANK_TRANSFER',
          }).state;
        }
      } else if (roll < 0.90) {
        // Bank/QR Clearing settlement (GL 1025 -> 1020 + 5080 MDR fee)
        const oracle = runRawJournalOracle(state);
        const transitPaisa = oracle.debitNetPaisa('1025');
        if (transitPaisa >= 1000) {
          const gross = fromPaisa(Math.min(transitPaisa, 50000));
          const mdr = rand() < 0.5 ? roundFee(gross * 0.01) : 0;
          state = recordBankRecon(state, {
            dateAd,
            channel: 'FONEPAY_QR',
            referenceId: `FP-${seed}-${step}`,
            grossSettlement: gross,
            mdrFee: mdr,
            settleFromClearingAccount: true,
          }).state;
        }
      } else if (roll < 0.95) {
        // Procurement: PO -> partial GRN -> final GRN -> Purchase Bill
        const supplier = suppliers[Math.floor(rand() * suppliers.length)];
        const sku = state.inventory[Math.floor(rand() * state.inventory.length)];
        const poRes = createPurchaseOrder(state, {
          dateAd,
          partyId: supplier.id,
          lines: [
            {
              itemId: sku.id,
              sku: sku.sku,
              description: sku.name,
              unit: sku.unit,
              orderedQty: 4,
              unitCost: Math.max(10, Math.round(sku.weightedAvgCost || 100)),
              isVatApplicable: true,
            },
          ],
        });
        state = poRes.state;
        const grn1 = receiveGrnForPo(state, {
          poId: poRes.po.id,
          dateAd,
          quantitiesByLineId: { [poRes.po.lines[0].id]: 1 },
        });
        state = grn1.state;
        const grn2 = receiveGrnForPo(state, {
          poId: poRes.po.id,
          dateAd,
          quantitiesByLineId: { [poRes.po.lines[0].id]: 3 },
        });
        state = grn2.state;
        state = convertGrnToPurchaseBill(state, {
          grnId: grn2.grn.id,
          dateAd,
          supplierInvoiceNo: `GRN-BILL-${seed}-${step}`,
          hasVatInvoice: true,
          tdsCategory: 'NONE',
          paymentStatus: 'PAYABLE',
          landedCostAmount: rand() < 0.5 ? 20 : 0,
        }).state;
      } else {
        // CRM follow-ups: RECORD -> RESOLVE
        const openCrm = (state.crmFollowUps ?? []).find((e) => !e.resolved);
        if (openCrm && rand() < 0.45) {
          state = resolveCrmFollowUp(state, openCrm.id);
        } else {
          const party = state.parties[Math.floor(rand() * state.parties.length)];
          state = recordCrmFollowUp(state, {
            partyId: party.id,
            dateAd,
            channel: crmChannels[Math.floor(rand() * crmChannels.length)],
            outcome: crmOutcomes[Math.floor(rand() * crmOutcomes.length)],
            summary: `VOPR follow-up ${seed}/${step}`,
            promisedAmountNpr: rand() < 0.5 ? 500 : undefined,
            nextFollowUpDateAd: rand() < 0.6 ? '2026-12-29' : undefined,
          }).state;
        }
      }

      totalOpsExecuted++;
      assertVoprInvariants(state, label, metrics);

      // Mid-run JSON export -> verifyAndPrepareRestore round-trip equivalence check
      if (step === Math.floor(opsPerSeed / 2)) {
        const snapshotJson = JSON.stringify(state);
        const restored = verifyAndPrepareRestore(snapshotJson, '2026-12-20T06:00:00.000Z');
        assert.equal(restored.valid, true, `Backup restore failed at ${label}: ${restored.error ?? ''}`);
        assert.ok(restored.state, `Restored state missing at ${label}`);
        const origOracle = runRawJournalOracle(state);
        const restOracle = runRawJournalOracle(restored.state);
        assert.equal(restOracle.totalDebitPaisa, origOracle.totalDebitPaisa, `Restore Dr drift at ${label}`);
        assert.equal(restOracle.totalCreditPaisa, origOracle.totalCreditPaisa, `Restore Cr drift at ${label}`);
        assert.equal(verifyAuditChain(restored.state.auditLogs).valid, true, `Restore hash chain broken at ${label}`);
      }
    }
  }

  assert.equal(totalOpsExecuted, seeds.length * opsPerSeed);
  // Surface exact max GL 1300 drift observed across 1,200+ ops (informational guard)
  assert.ok(
    metrics.maxInventoryDriftPaisa <= 2,
    `Max inventory drift observed: ${metrics.maxInventoryDriftPaisa}p at ${metrics.maxInventoryDriftLabel}`
  );
});

function roundFee(val: number): number {
  return fromPaisa(Math.round(val * 100));
}

test('Exact BigInt FX conversion eliminates IEEE-754 half-paisa rounding drift', () => {
  // Classic IEEE-754 traps where float multiplication * 100 yields x.49999999999999994
  assert.equal(convertForeignToNpr(1, 1.005, 'USD').nprAmount, 1.01);
  assert.equal(convertForeignToNpr(1, 0.145, 'USD').nprAmount, 0.15);
  assert.equal(convertForeignToNpr(1, 135.425, 'USD').nprAmount, 135.43);
  assert.equal(convertForeignToNpr(10, 1.005, 'eur').nprAmount, 10.05);
  assert.equal(convertForeignToNpr(1000, NRB_INR_PEGGED_RATE, 'INR').nprAmount, 1600);
  // Scientific notation input (1e-5 * 10000 = 0.10)
  assert.equal(convertForeignToNpr(1e-5, 10000, 'USD').nprAmount, 0.1);
  assert.equal(convertForeignToNpr(1e-5, 1e3, 'USD').nprAmount, 0.01);
  // Reject invalid / negative / overflow values
  assert.throws(() => convertForeignToNpr(-1, 135, 'USD'));
  assert.throws(() => convertForeignToNpr(10, 0, 'USD'));
  assert.throws(() => convertForeignToNpr(10, 135, 'US'));
  assert.throws(() => convertForeignToNpr(1e15, 1000, 'USD'));
});

test('Closed-FY exhaustion sweep rejects mutations across all core financial posting APIs', () => {
  let state = createInitialKoshState();
  const closedDateAd = '2026-12-17';
  const customer = state.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const supplier = state.parties.find((p) => p.role === 'SUPPLIER' || p.role === 'BOTH')!;
  const sku = state.inventory[0];

  // Seed one issued invoice, one non-stock purchase, one IN_HAND PDC, and one OPEN advance before closing
  const invRes = issueTaxInvoice(state, {
    dateAd: closedDateAd,
    partyId: customer.id,
    paymentMode: 'UDHARO_CREDIT',
    lines: [{ itemCode: 'PRE-CLOSE', description: 'Pre-close svc', unit: 'Job', quantity: 1, unitPrice: 500 }],
  });
  state = invRes.state;
  const purRes = recordPurchaseWithTds(state, {
    dateAd: closedDateAd,
    partyId: supplier.id,
    supplierInvoiceNo: 'PRE-PUR-1',
    expenseAccountCode: '5030',
    baseAmount: 600,
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
    paymentMethod: 'PAYABLE',
  });
  state = purRes.state;
  const pdcRes = recordPdcCheque(state, {
    chequeNo: 'PRE-CHQ-1',
    bankName: 'Nabil Bank',
    partyId: customer.id,
    direction: 'RECEIVED',
    issueDateAd: closedDateAd,
    maturityDateAd: '2026-12-28',
    amount: 200,
  });
  state = pdcRes.state;
  const advRes = recordAdvanceDeposit(state, {
    dateAd: closedDateAd,
    partyId: customer.id,
    direction: 'CUSTOMER_ADVANCE',
    amount: 150,
    channel: 'CASH',
  });
  state = advRes.state;

  const godownRes = addGodown(state, { name: 'Closed Test Depot' });
  state = godownRes.state;

  // Close the active fiscal year
  const closeRes = closeFiscalYearAndRollover(state, { allowPendingCbms: true });
  state = closeRes.state;
  assert.ok((state.closedFiscalYears?.length ?? 0) > 0, 'Expected closed fiscal year record');

  const closedOps: Array<[string, () => unknown]> = [
    ['issueTaxInvoice', () => issueTaxInvoice(state, {
      dateAd: closedDateAd,
      partyId: customer.id,
      paymentMode: 'CASH',
      lines: [{ itemCode: 'X', description: 'X', unit: 'Job', quantity: 1, unitPrice: 100 }],
    })],
    ['issueCreditNote', () => issueCreditNote(state, {
      originalInvoiceId: invRes.invoice.id,
      dateAd: closedDateAd,
      reasonCode: 'GOODS_RETURNED',
      reasonDetail: 'Should fail in closed FY',
    })],
    ['recordPurchaseWithTds', () => recordPurchaseWithTds(state, {
      dateAd: closedDateAd,
      partyId: supplier.id,
      supplierInvoiceNo: 'CLOSED-P1',
      expenseAccountCode: '5030',
      baseAmount: 100,
      hasVatInvoice: true,
      tdsCategory: 'NONE',
      paymentStatus: 'PAYABLE',
      paymentMethod: 'PAYABLE',
    })],
    ['issuePurchaseDebitNote', () => issuePurchaseDebitNote(state, {
      originalPurchaseId: purRes.purchase.id,
      dateAd: closedDateAd,
      returnBaseAmount: 50,
      reasonDetail: 'Should fail in closed FY',
    })],
    ['settleUdharo', () => settleUdharo(state, {
      dateAd: closedDateAd,
      partyId: customer.id,
      direction: 'RECEIPT_FROM_CUSTOMER',
      amount: 100,
      method: 'CASH',
      referenceNote: 'Closed FY test',
    })],
    ['transferStockBetweenGodowns', () => transferStockBetweenGodowns(state, {
      itemId: sku.id,
      fromGodownId: getGodownList(state)[0].id,
      toGodownId: godownRes.godown.id,
      qty: 1,
      dateAd: closedDateAd,
      note: 'Should fail in closed FY',
    })],
    ['recordPdcCheque', () => recordPdcCheque(state, {
      chequeNo: 'CLOSED-CHQ',
      bankName: 'Nabil Bank',
      partyId: customer.id,
      direction: 'RECEIVED',
      issueDateAd: closedDateAd,
      maturityDateAd: '2026-12-28',
      amount: 100,
    })],
    ['depositPdcCheque', () => depositPdcCheque(state, pdcRes.pdc.id, closedDateAd)],
    ['clearPdcCheque', () => clearPdcCheque(state, pdcRes.pdc.id, closedDateAd)],
    ['bouncePdcCheque', () => bouncePdcCheque(state, pdcRes.pdc.id, closedDateAd)],
    ['recordAdvanceDeposit', () => recordAdvanceDeposit(state, {
      dateAd: closedDateAd,
      partyId: customer.id,
      direction: 'CUSTOMER_ADVANCE',
      amount: 50,
      channel: 'CASH',
    })],
    ['applyAdvanceDeposit', () => applyAdvanceDeposit(state, {
      advanceId: advRes.advance.id,
      dateAd: closedDateAd,
      applyAmount: 50,
    })],
    ['postStockAdjustment', () => postStockAdjustment(state, {
      itemId: sku.id,
      direction: 'ADJUSTMENT_OUT',
      qty: 1,
      dateAd: closedDateAd,
      reasonDetail: 'Should fail in closed FY',
    })],
    ['recordBankRecon', () => recordBankRecon(state, {
      dateAd: closedDateAd,
      channel: 'FONEPAY_QR',
      referenceId: 'CLOSED-FP-1',
      grossSettlement: 100,
      mdrFee: 1,
    })],
    ['createPurchaseOrder', () => createPurchaseOrder(state, {
      dateAd: closedDateAd,
      partyId: supplier.id,
      lines: [{ itemId: sku.id, sku: sku.sku, description: sku.name, unit: sku.unit, orderedQty: 1, unitCost: 100, isVatApplicable: true }],
    })],
  ];

  for (const [name, fn] of closedOps) {
    assert.throws(fn, /closed|locked|fiscal/i, `${name} must throw against a closed FY date`);
  }
});

test('Security fuzz: print HTML sanitizer, HTML escaping, CSV formula neutralization, BS/AD sweep, and backup tamper rejection', () => {
  // 1. Print HTML XSS payloads
  const xssPayloads = [
    '<script>alert(1)</script><p>Safe</p>',
    '<SCRIPT SRC="https://evil.example/x.js"></SCRIPT><p>Safe</p>',
    '<img src="x" onerror="alert(1)" alt="ok">',
    '<img src=x ONERROR=alert(1)>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe><p>Safe</p>',
    '<object data="evil.swf">bad</object><p>Safe</p>',
    '<embed src="evil.swf">',
    '<a href="javascript:alert(1)">click</a>',
    '<a href="VbScRiPt:msgbox(1)">click</a>',
    '<a href="data:text/html,<script>alert(1)</script>">click</a>',
    '<script>unclosed',
    '<base href="https://evil.example/">',
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  ];
  for (const payload of xssPayloads) {
    const clean = sanitizePrintHtmlFragment(payload);
    assert.doesNotMatch(clean, /<\s*(?:script|iframe|object|embed|applet|base|meta)\b/i, `Active tag leaked: ${clean}`);
    assert.doesNotMatch(clean, /\son[a-z]+\s*=/i, `Inline event handler leaked: ${clean}`);
    assert.doesNotMatch(clean, /(?:javascript|vbscript|data\s*:\s*text\/html)/i, `Dangerous URI scheme leaked: ${clean}`);
    assert.doesNotMatch(clean, /\ssrcdoc\s*=/i, `srcdoc attribute leaked: ${clean}`);
  }
  assert.equal(escapePrintHtmlText(`<a href="x">&'y'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;y&#39;&lt;/a&gt;');

  // 2. CSV formula injection neutralization
  const formulas = ['=CMD|"/C calc"!A0', '+1+1', '-2+3', '@SUM(A1:A2)', '\t=1+1', '\r=1+1'];
  for (const f of formulas) {
    const cell = escapeCsvCell(f);
    assert.ok(cell.startsWith("'") || cell.startsWith(`"'`), `Formula cell not neutralized: ${f} -> ${cell}`);
  }
  assert.equal(escapeCsvCell('Normal text'), 'Normal text');
  assert.equal(escapeCsvCell(123.45), '123.45');

  // 3. BS/AD exhaustive calendar round-trip across 2070-2095 BS
  for (let year = 2070; year <= 2095; year++) {
    const months = BS_MONTH_DAYS[year];
    for (let m = 0; m < 12; m++) {
      for (const day of [1, 15, months[m]]) {
        const bsStr = `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const adStr = bsToAd(bsStr);
        assert.equal(isValidAdIsoDate(adStr), true, `bsToAd produced invalid AD date ${adStr} for ${bsStr}`);
        const backBs = adToBs(adStr).formatted;
        assert.equal(backBs, bsStr, `BS->AD->BS round-trip mismatch: ${bsStr} -> ${adStr} -> ${backBs}`);
      }
    }
  }
  assert.equal(isValidAdIsoDate('2026-02-29'), false);
  assert.equal(isValidAdIsoDate('2024-02-29'), true);
  assert.equal(isValidAdIsoDate('not-a-date'), false);
  assert.equal(getTodayAdIso(new Date(2026, 11, 17, 23, 55, 0)), '2026-12-17');
  assert.equal(resolveActiveDateAd('invalid', new Date(2026, 11, 17, 0, 15, 0)), '2026-12-17');
  assert.equal(resolveActiveDateAd('2026-04-14', new Date(2026, 11, 17)), '2026-04-14');

  // 4. Backup restore rejects corrupted JSON, tampered totals, and prototype-pollution keys
  const base = createInitialKoshState();
  assert.equal(verifyAndPrepareRestore('{broken').valid, false);
  assert.equal(verifyAndPrepareRestore('{"__proto__":{"polluted":true}}').valid, false);
  const polluted = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
  const pollutedRaw = `{"__proto__":{"polluted":true},"company":${JSON.stringify(polluted.company)},"accounts":${JSON.stringify(polluted.accounts)},"journalEntries":${JSON.stringify(polluted.journalEntries)},"auditLogs":${JSON.stringify(polluted.auditLogs)}}`;
  const pollutedRes = verifyAndPrepareRestore(pollutedRaw);
  // Either rejected cleanly or strictly stripped without polluting Object.prototype
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  if (pollutedRes.valid) {
    assert.equal(Object.prototype.hasOwnProperty.call(pollutedRes.state, '__proto__'), false);
  }

  const tampered = structuredClone(base);
  if (tampered.journalEntries.length > 0 && tampered.journalEntries[0].lines.length > 0) {
    tampered.journalEntries[0].lines[0].debit += 1;
    assert.equal(verifyAndPrepareRestore(JSON.stringify(tampered)).valid, false, 'Tampered unbalanced journal must be rejected');
  }
  const tamperedAudit = structuredClone(base);
  tamperedAudit.auditLogs[0].payloadSnapshot = '{"tampered":true}';
  assert.equal(verifyAndPrepareRestore(JSON.stringify(tamperedAudit)).valid, false, 'Tampered audit payloadSnapshot must be rejected');

  // 5. Deep mXSS / SVG active tag / entity-encoded URI scheme payloads (while preserving QR SVG path)
  const deepXssPayloads = [
    '<scr<script>ipt>alert(1)</scr</script>ipt>',
    '<svg><foreignObject><script>alert(1)</script></foreignObject></svg>',
    '<svg><animate onbegin="alert(1)" attributeName="x"/></svg>',
    '<svg><set attributeName="onmouseover" to="alert(1)"/></svg>',
    '<a href="&#106;avascript:alert(1)">encoded</a>',
    '<a href="java&#x09;script:alert(1)">tab</a>',
    '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
  ];
  for (const payload of deepXssPayloads) {
    const clean = sanitizePrintHtmlFragment(payload);
    assert.doesNotMatch(clean, /<\s*(?:script|foreignobject|animate|set|handler)\b/i, `Deep active tag leaked: ${clean}`);
    assert.doesNotMatch(clean, /\son[a-z0-9_-]*\s*=/i, `Deep event attr leaked: ${clean}`);
    assert.doesNotMatch(clean, /(?:href|src)\s*=\s*["']?(?:&#|java|vbscript|data:image\/svg)/i, `Deep scheme leaked: ${clean}`);
  }
  const safeQrSvg = '<svg viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#000"/></svg>';
  assert.equal(sanitizePrintHtmlFragment(safeQrSvg), safeQrSvg, 'Benign QR SVG must survive print sanitizer');

  // 6. IPv6-mapped IPv4 & trailing-dot metadata SSRF defenses
  const blockedUrls = [
    'http://[::ffff:127.0.0.1]:3000/api/sync',
    'http://[::ffff:169.254.169.254]/api/sync',
    'http://[::ffff:0.0.0.0]/api/sync',
    'https://169.254.169.254./api/sync',
    'http://localhost./api/sync',
  ];
  for (const url of blockedUrls) {
    const res = validateSyncServerUrl(url, { allowLocalLanHttp: true });
    if (url.includes('localhost.')) {
      // localhost loopback is allowed by design
      assert.equal(res.ok, true);
    } else {
      assert.equal(res.ok, false, `Expected metadata/mapped loopback URL to be blocked: ${url}`);
    }
  }
});

test('Stacked partial credit notes and post-close next-FY rollover keep raw-journal oracle exact', () => {
  let state = createInitialKoshState();
  const customer = state.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')!;
  const metrics: DriftMetrics = { maxInventoryDriftPaisa: 0, maxInventoryDriftLabel: 'none' };

  // Issue invoice with qty=5 @ 200 (+13% VAT)
  const invRes = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: customer.id,
    paymentMode: 'UDHARO_CREDIT',
    lines: [{ itemCode: 'PART-CN', description: 'Service pack', unit: 'Pcs', quantity: 5, unitPrice: 200 }],
  });
  state = invRes.state;
  assertVoprInvariants(state, 'after-qty5-invoice', metrics);

  // Two stacked partial credit notes (qty 2 + qty 1)
  const lineId = invRes.invoice.lines[0].id;
  state = issueCreditNote(state, {
    originalInvoiceId: invRes.invoice.id,
    dateAd: '2026-12-17',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Partial return #1',
    returnQuantities: { [lineId]: 2 },
  }).state;
  assertVoprInvariants(state, 'after-partial-cn-1', metrics);

  state = issueCreditNote(state, {
    originalInvoiceId: invRes.invoice.id,
    dateAd: '2026-12-18',
    reasonCode: 'GOODS_RETURNED',
    reasonDetail: 'Partial return #2',
    returnQuantities: { [lineId]: 1 },
  }).state;
  assertVoprInvariants(state, 'after-partial-cn-2', metrics);

  // Close FY, then continue billing in the next fiscal year (after Ashadh / Shrawan rollover)
  const closeRes = closeFiscalYearAndRollover(state, { allowPendingCbms: true });
  state = closeRes.state;
  assertVoprInvariants(state, 'after-fy-close', metrics);

  // Use a date safely inside the rolled-over next fiscal year
  const nextFyStartYear = state.company.fiscalYear.split('/')[0];
  const nextFyDateAd = bsToAd(`${nextFyStartYear}-04-05`);
  const nextInv = issueTaxInvoice(state, {
    dateAd: nextFyDateAd,
    partyId: customer.id,
    paymentMode: 'CASH',
    lines: [{ itemCode: 'NEW-FY', description: 'Next FY sale', unit: 'Job', quantity: 1, unitPrice: 350 }],
  });
  state = nextInv.state;
  assertVoprInvariants(state, 'after-next-fy-invoice', metrics);
  assert.notEqual(nextInv.invoice.billNo, invRes.invoice.billNo);
});
