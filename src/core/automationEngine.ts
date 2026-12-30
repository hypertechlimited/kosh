import { addAdDays, adToBs, bsToAd, getNepalFiscalYearFromBs, getTdsDueDateBs, resolveActiveDateAd, resolveActiveDateBs } from './bikramSambat';
import {
  assertFiniteAmount,
  computeAccountLedger,
  roundPaisa,
} from './doubleEntry';
import { postManualJournal } from './fiscalClosingEngine';
import {
  appendAuditLog,
  issueTaxInvoice,
  postStockAdjustment,
  recordPurchaseWithTds,
} from './irdEngine';
import { reconcileCashDrawer } from './nepalTaxSuite';
import {
  DaybookClosingRecord,
  InventoryItem,
  KoshLedgerState,
  RecurringCadence,
  RecurringTemplate,
  StockBatch,
} from './types';

export function getPeriodKey(dateBs: string, cadence: RecurringCadence): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateBs.trim());
  if (!match) return dateBs;
  const [, year, monthStr, dayStr] = match;
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (cadence === 'MONTHLY') return `${year}-${monthStr}`;
  if (cadence === 'QUARTERLY') {
    const q = Math.floor((month - 1) / 3) + 1;
    return `${year}-Q${q}`;
  }
  const weekIdx = Math.ceil(day / 7);
  return `${year}-${monthStr}-W${weekIdx}`;
}

export function computeNextDueDate(
  currentDateAd: string,
  currentDateBs: string,
  cadence: RecurringCadence,
  preferredDayOfMonth?: number
): { dateAd: string; dateBs: string } {
  if (cadence === 'WEEKLY') {
    const nextAd = addAdDays(currentDateAd, 7);
    try {
      return { dateAd: nextAd, dateBs: adToBs(nextAd).formatted };
    } catch {
      return { dateAd: nextAd, dateBs: currentDateBs };
    }
  }

  const monthStep = cadence === 'QUARTERLY' ? 3 : 1;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(currentDateBs.trim());
  if (!match) {
    const nextAd = addAdDays(currentDateAd, monthStep * 30);
    return { dateAd: nextAd, dateBs: currentDateBs };
  }

  let year = Number(match[1]);
  let month = Number(match[2]) + monthStep;
  while (month > 12) {
    month -= 12;
    year += 1;
  }
  const targetDay = Math.min(28, Math.max(1, preferredDayOfMonth ?? Number(match[3])));
  const candidateBs = `${year}-${String(month).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
  try {
    const nextAd = bsToAd(candidateBs);
    return { dateAd: nextAd, dateBs: candidateBs };
  } catch {
    const fallbackAd = addAdDays(currentDateAd, monthStep * 30);
    try {
      return { dateAd: fallbackAd, dateBs: adToBs(fallbackAd).formatted };
    } catch {
      return { dateAd: fallbackAd, dateBs: candidateBs };
    }
  }
}

export function isRecurringTemplateDue(template: RecurringTemplate, asOfDateAd: string): boolean {
  if (!template.enabled) return false;
  if (template.nextDueDateAd > asOfDateAd) return false;
  const bsNow = (() => {
    try {
      return adToBs(asOfDateAd).formatted;
    } catch {
      return template.nextDueDateBs;
    }
  })();
  const currentPeriod = getPeriodKey(template.nextDueDateBs || bsNow, template.cadence);
  return template.lastPostedPeriodKey !== currentPeriod;
}

export function getDueRecurringTemplates(
  state: KoshLedgerState,
  asOfDateAd?: string
): RecurringTemplate[] {
  const refDate = resolveActiveDateAd(asOfDateAd ?? state.company.activeDateAd);
  return (state.recurringTemplates ?? []).filter((t) => isRecurringTemplateDue(t, refDate));
}

export function getUpcomingRecurringTemplates(
  state: KoshLedgerState,
  asOfDateAd?: string
): RecurringTemplate[] {
  const refDate = resolveActiveDateAd(asOfDateAd ?? state.company.activeDateAd);
  return (state.recurringTemplates ?? [])
    .filter((t) => t.enabled && !isRecurringTemplateDue(t, refDate))
    .sort((a, b) => a.nextDueDateAd.localeCompare(b.nextDueDateAd));
}

export function runAutoPostRecurringTemplates(
  state: KoshLedgerState,
  options?: { asOfDateAd?: string; timestampIso?: string }
): {
  state: KoshLedgerState;
  posted: Array<{ id: string; refNo: string }>;
  errors: Array<{ id: string; error: string }>;
} {
  const refDate = resolveActiveDateAd(options?.asOfDateAd ?? state.company.activeDateAd);
  const dueAutoIds = getDueRecurringTemplates(state, refDate)
    .filter((t) => t.autoPostOnOpen)
    .map((t) => t.id);
  if (dueAutoIds.length === 0) {
    return { state, posted: [], errors: [] };
  }
  return postDueRecurringBatch(state, dueAutoIds, {
    asOfDateAd: refDate,
    ...(options?.timestampIso ? { timestampIso: options.timestampIso } : {}),
  });
}

export function createRecurringTemplate(
  state: KoshLedgerState,
  input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>,
  timestampIso?: string
): { state: KoshLedgerState; template: RecurringTemplate } {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Template name is required.');
  }
  const bsParts = adToBs(input.nextDueDateAd);
  if (input.kind === 'PURCHASE_TDS') {
    if (!input.partyId) throw new Error('Select a supplier party for recurring purchase.');
    const amt = assertFiniteAmount(input.baseAmount ?? NaN, 'Recurring base amount');
    if (amt < 0.01) throw new Error('Recurring base amount must be greater than zero.');
  } else if (input.kind === 'TAX_INVOICE') {
    if (!input.partyId) throw new Error('Select a customer party for recurring invoice.');
    if (!input.invoiceLines || input.invoiceLines.length === 0) {
      throw new Error('Add at least one invoice line for recurring billing.');
    }
  } else if (input.kind === 'MANUAL_JOURNAL') {
    if (!input.journalLines || input.journalLines.length < 2) {
      throw new Error('Add at least two balanced lines for recurring journal.');
    }
    const dr = roundPaisa(input.journalLines.reduce((s, l) => s + l.debit, 0));
    const cr = roundPaisa(input.journalLines.reduce((s, l) => s + l.credit, 0));
    if (dr <= 0 || Math.abs(dr - cr) > 0.01) {
      throw new Error(`Recurring journal must balance (DR ${dr.toFixed(2)} ≠ CR ${cr.toFixed(2)}).`);
    }
  }

  const nowIso = timestampIso ?? new Date().toISOString();
  const id = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const template: RecurringTemplate = {
    ...input,
    id,
    name: cleanName,
    nextDueDateBs: bsParts.formatted,
    createdAtIso: nowIso,
  };

  return {
    template,
    state: {
      ...state,
      recurringTemplates: [template, ...(state.recurringTemplates ?? [])],
    },
  };
}

export function postRecurringTemplate(
  state: KoshLedgerState,
  templateId: string,
  options?: { asOfDateAd?: string; timestampIso?: string }
): { state: KoshLedgerState; refNo: string; skipped?: boolean } {
  const templates = state.recurringTemplates ?? [];
  const template = templates.find((t) => t.id === templateId);
  if (!template) {
    throw new Error('Recurring template not found.');
  }
  const periodKey = getPeriodKey(template.nextDueDateBs, template.cadence);
  if (template.lastPostedPeriodKey === periodKey) {
    return { state, refNo: template.lastPostedRef ?? '', skipped: true };
  }

  const postDateAd = resolveActiveDateAd(template.nextDueDateAd || options?.asOfDateAd || state.company.activeDateAd);
  const nowIso = options?.timestampIso ?? new Date().toISOString();

  let nextState = state;
  let refNo = '';

  if (template.kind === 'TAX_INVOICE') {
    const res = issueTaxInvoice(state, {
      dateAd: postDateAd,
      partyId: template.partyId ?? '',
      paymentMode: template.paymentMode ?? 'UDHARO_CREDIT',
      lines: (template.invoiceLines ?? []).map((l, idx) => ({
        itemCode: `REC-${idx + 1}`,
        description: l.description,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        isVatExempt: l.isVatExempt,
      })),
      timestampIso: nowIso,
    });
    nextState = res.state;
    refNo = res.invoice.billNo;
  } else if (template.kind === 'PURCHASE_TDS') {
    const res = recordPurchaseWithTds(state, {
      dateAd: postDateAd,
      partyId: template.partyId ?? '',
      supplierInvoiceNo: `REC-${periodKey}`,
      expenseAccountCode: template.expenseAccountCode ?? '5030',
      baseAmount: template.baseAmount ?? 0,
      hasVatInvoice: Boolean(template.vatApplicable),
      tdsCategory: template.tdsCategory ?? 'NONE',
      paymentStatus: template.paymentStatus ?? 'PAYABLE',
      timestampIso: nowIso,
    });
    nextState = res.state;
    refNo = res.purchase.billRefNo;
  } else {
    const res = postManualJournal(state, {
      dateAd: postDateAd,
      narration: template.journalNarration?.trim() || `${template.name} (${periodKey})`,
      lines: (template.journalLines ?? []).map((l) => ({
        accountCode: l.accountCode,
        debit: l.debit,
        credit: l.credit,
        narration: l.narration,
      })),
      timestampIso: nowIso,
    });
    nextState = res.state;
    refNo = res.journal.voucherNo;
  }

  const nextDue = computeNextDueDate(
    postDateAd,
    template.nextDueDateBs,
    template.cadence,
    template.dayOfMonth
  );

  const updatedTemplates = (nextState.recurringTemplates ?? []).map((t) =>
    t.id === templateId
      ? {
          ...t,
          lastPostedPeriodKey: periodKey,
          lastPostedAtIso: nowIso,
          lastPostedRef: refNo,
          nextDueDateAd: nextDue.dateAd,
          nextDueDateBs: nextDue.dateBs,
        }
      : t
  );

  const auditLogs = appendAuditLog(nextState.auditLogs, {
    timestampIso: nowIso,
    dateBs: adToBs(postDateAd).formatted,
    action: 'POST_RECURRING',
    entityType: 'RECURRING',
    entityRef: refNo,
    actor: nextState.company.operatorName,
    summary: `Auto-posted recurring "${template.name}" (${periodKey}) -> ${refNo}; next due ${nextDue.dateBs}`,
    payloadSnapshot: JSON.stringify({ templateId, periodKey, refNo, nextDue }),
  });

  return {
    refNo,
    state: {
      ...nextState,
      recurringTemplates: updatedTemplates,
      auditLogs,
    },
  };
}

export function postDueRecurringBatch(
  state: KoshLedgerState,
  templateIds: string[],
  options?: { asOfDateAd?: string; timestampIso?: string }
): { state: KoshLedgerState; posted: Array<{ id: string; refNo: string }>; errors: Array<{ id: string; error: string }> } {
  let working = state;
  const posted: Array<{ id: string; refNo: string }> = [];
  const errors: Array<{ id: string; error: string }> = [];

  for (const id of templateIds) {
    try {
      const res = postRecurringTemplate(working, id, options);
      working = res.state;
      if (!res.skipped) {
        posted.push({ id, refNo: res.refNo });
      }
    } catch (err) {
      errors.push({ id, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return { state: working, posted, errors };
}

export interface DaybookSummary {
  dateAd: string;
  dateBs: string;
  fiscalYear: string;
  invoiceCount: number;
  cashSales: number;
  qrCollections: number;
  creditSales: number;
  cashPurchases: number;
  udharoReceipts: number;
  udharoPayments: number;
  glCashBalance: number;
  alreadyClosed: boolean;
}

export function computeDaybookSummary(state: KoshLedgerState, dateAd: string): DaybookSummary {
  const bs = (() => {
    try {
      return adToBs(dateAd).formatted;
    } catch {
      return dateAd;
    }
  })();
  const fiscalYear = (() => {
    try {
      return getNepalFiscalYearFromBs(bs);
    } catch {
      return state.company.fiscalYear;
    }
  })();

  const dayInvoices = state.invoices.filter((inv) => inv.dateAd === dateAd && inv.status !== 'REVERSED');
  const cashSales = roundPaisa(
    dayInvoices.reduce((s, i) => {
      if (i.paymentMode === 'CASH') return s + i.totalAmount;
      if (i.paymentMode === 'SPLIT' && i.splitBreakdown) return s + i.splitBreakdown.cash;
      return s;
    }, 0)
  );
  const qrCollections = roundPaisa(
    dayInvoices.reduce((s, i) => {
      if (i.paymentMode === 'BANK_QR') return s + i.totalAmount;
      if (i.paymentMode === 'SPLIT' && i.splitBreakdown) return s + i.splitBreakdown.bankQr;
      return s;
    }, 0)
  );
  const creditSales = roundPaisa(
    dayInvoices.reduce((s, i) => {
      if (i.paymentMode === 'UDHARO_CREDIT') return s + i.totalAmount;
      if (i.paymentMode === 'SPLIT' && i.splitBreakdown) return s + i.splitBreakdown.udharo;
      return s;
    }, 0)
  );

  const cashPurchases = roundPaisa(
    state.purchases
      .filter((p) => p.dateAd === dateAd && p.paymentStatus === 'PAID')
      .reduce((s, p) => s + p.netPayable, 0)
  );

  const daySettlements = state.udharoSettlements.filter((u) => u.dateAd === dateAd);
  const udharoReceipts = roundPaisa(
    daySettlements
      .filter((u) => u.direction === 'RECEIPT_FROM_CUSTOMER' && u.method === 'CASH')
      .reduce((s, u) => s + u.amount, 0)
  );
  const udharoPayments = roundPaisa(
    daySettlements
      .filter((u) => u.direction === 'PAYMENT_TO_SUPPLIER' && u.method === 'CASH')
      .reduce((s, u) => s + u.amount, 0)
  );

  const glCashBalance = roundPaisa(
    computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance
  );

  const alreadyClosed = (state.daybookClosings ?? []).some((c) => c.dateAd === dateAd);

  return {
    dateAd,
    dateBs: bs,
    fiscalYear,
    invoiceCount: dayInvoices.length,
    cashSales,
    qrCollections,
    creditSales,
    cashPurchases,
    udharoReceipts,
    udharoPayments,
    glCashBalance,
    alreadyClosed,
  };
}

export function closeDaybook(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    countedDrawerCash: number;
    depositToBankAmount?: number;
    note?: string;
    snapshotId?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; closing: DaybookClosingRecord } {
  assertFiniteAmount(input.countedDrawerCash, 'Counted drawer cash');
  if (input.countedDrawerCash < 0) throw new Error('Counted drawer cash cannot be negative.');
  const deposit = roundPaisa(Math.max(0, input.depositToBankAmount ?? 0));
  const summary = computeDaybookSummary(state, input.dateAd);
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const counted = roundPaisa(input.countedDrawerCash);
  const variance = roundPaisa(counted - summary.glCashBalance);

  let working = state;
  let varianceVoucherNo: string | undefined;

  if (Math.abs(variance) >= 0.01 || deposit > 0) {
    const recon = reconcileCashDrawer(working, {
      dateAd: input.dateAd,
      physicalCashCount: counted,
      depositToBankAmount: deposit,
      note: input.note?.trim() || `Daybook Close ${summary.dateBs}`,
      timestampIso: nowIso,
    });
    working = recon.state;
    varianceVoucherNo = recon.voucherNo;
  }

  const closing: DaybookClosingRecord = {
    id: `dbc_${summary.dateBs}_${Date.now()}`,
    dateAd: summary.dateAd,
    dateBs: summary.dateBs,
    fiscalYear: summary.fiscalYear,
    openingCash: roundPaisa(summary.glCashBalance - (summary.cashSales + summary.udharoReceipts - summary.cashPurchases - summary.udharoPayments)),
    cashSales: summary.cashSales,
    qrCollections: summary.qrCollections,
    creditSales: summary.creditSales,
    cashPurchases: summary.cashPurchases,
    udharoReceipts: summary.udharoReceipts,
    udharoPayments: summary.udharoPayments,
    expectedDrawerCash: summary.glCashBalance,
    countedDrawerCash: counted,
    variance,
    varianceVoucherNo,
    snapshotId: input.snapshotId,
    note: input.note?.trim() || undefined,
    closedBy: working.company.operatorName,
    closedAtIso: nowIso,
  };

  const auditLogs = appendAuditLog(working.auditLogs, {
    timestampIso: nowIso,
    dateBs: summary.dateBs,
    action: 'CLOSE_DAYBOOK',
    entityType: 'DAYBOOK',
    entityRef: summary.dateBs,
    actor: working.company.operatorName,
    summary: `Closed Daybook ${summary.dateBs}: Expected NPR ${summary.glCashBalance.toFixed(2)}, Counted NPR ${counted.toFixed(2)}, Variance NPR ${variance.toFixed(2)}${varianceVoucherNo ? ` (${varianceVoucherNo})` : ''}`,
    payloadSnapshot: JSON.stringify(closing),
  });

  return {
    closing,
    state: {
      ...working,
      daybookClosings: [closing, ...(working.daybookClosings ?? [])],
      auditLogs,
    },
  };
}

export interface ReorderDraftLine {
  item: InventoryItem;
  currentQty: number;
  reorderLevel: number;
  suggestedOrderQty: number;
  estimatedUnitCost: number;
  estimatedLineCost: number;
}

export interface ReorderSupplierDraft {
  supplierId: string;
  supplierName: string;
  supplierPan: string;
  items: ReorderDraftLine[];
  estimatedTotal: number;
}

export function computeReorderDrafts(state: KoshLedgerState): ReorderSupplierDraft[] {
  const lowItems = state.inventory.filter((item) => item.stockQty <= item.reorderLevel);
  if (lowItems.length === 0) return [];

  const groups = new Map<string, ReorderSupplierDraft>();

  for (const item of lowItems) {
    const supplier = item.preferredSupplierId
      ? state.parties.find((p) => p.id === item.preferredSupplierId)
      : undefined;
    const key = supplier?.id ?? '__unassigned__';
    if (!groups.has(key)) {
      groups.set(key, {
        supplierId: supplier?.id ?? '',
        supplierName: supplier?.name ?? 'Unassigned Supplier',
        supplierPan: supplier?.panVatNo ?? '',
        items: [],
        estimatedTotal: 0,
      });
    }
    const targetLevel = Math.max(item.reorderLevel * 2, item.reorderLevel + 10);
    const suggestedQty = Math.max(1, Math.ceil(targetLevel - item.stockQty));
    const unitCost = roundPaisa(Math.max(0, item.weightedAvgCost > 0 ? item.weightedAvgCost : item.sellingPrice * 0.7));
    const lineCost = roundPaisa(suggestedQty * unitCost);
    const group = groups.get(key)!;
    group.items.push({
      item,
      currentQty: item.stockQty,
      reorderLevel: item.reorderLevel,
      suggestedOrderQty: suggestedQty,
      estimatedUnitCost: unitCost,
      estimatedLineCost: lineCost,
    });
    group.estimatedTotal = roundPaisa(group.estimatedTotal + lineCost);
  }

  return Array.from(groups.values()).sort((a, b) => b.estimatedTotal - a.estimatedTotal);
}

export interface ExpiryActionItem {
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  batch: StockBatch;
  daysToExpiry: number;
  status: 'EXPIRED' | 'EXPIRING_SOON';
  stockValue: number;
}

export function getExpiryActionQueue(
  state: KoshLedgerState,
  asOfDateAd?: string,
  withinDays = 30
): ExpiryActionItem[] {
  const ref = resolveActiveDateAd(asOfDateAd ?? state.company.activeDateAd);
  const refMs = Date.parse(ref);
  if (!Number.isFinite(refMs)) return [];

  const rows: ExpiryActionItem[] = [];
  for (const item of state.inventory) {
    for (const batch of item.batches ?? []) {
      if (batch.qty <= 0 || !batch.expiryDateAd) continue;
      const expMs = Date.parse(batch.expiryDateAd);
      if (!Number.isFinite(expMs)) continue;
      const diffDays = Math.floor((expMs - refMs) / (1000 * 60 * 60 * 24));
      if (diffDays <= withinDays) {
        rows.push({
          itemId: item.id,
          sku: item.sku,
          itemName: item.name,
          unit: item.unit,
          batch,
          daysToExpiry: diffDays,
          status: diffDays < 0 ? 'EXPIRED' : 'EXPIRING_SOON',
          stockValue: roundPaisa(batch.qty * (batch.unitCost > 0 ? batch.unitCost : item.weightedAvgCost)),
        });
      }
    }
  }
  return rows.sort((a, b) => a.daysToExpiry - b.daysToExpiry);
}

export function writeOffExpiredBatch(
  state: KoshLedgerState,
  input: {
    itemId: string;
    batchNo: string;
    qty: number;
    dateAd: string;
    reason?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; adjustmentValue: number } {
  const reasonDetail = input.reason?.trim() || `FEFO expired batch write-off (${input.batchNo})`;
  const res = postStockAdjustment(state, {
    itemId: input.itemId,
    direction: 'ADJUSTMENT_OUT',
    qty: input.qty,
    dateAd: input.dateAd,
    batchNo: input.batchNo,
    reasonDetail,
    timestampIso: input.timestampIso,
  });

  const bsDate = adToBs(input.dateAd).formatted;
  const auditLogs = appendAuditLog(res.state.auditLogs, {
    timestampIso: input.timestampIso ?? new Date().toISOString(),
    dateBs: bsDate,
    action: 'EXPIRY_WRITEOFF',
    entityType: 'INVENTORY',
    entityRef: input.batchNo,
    actor: res.state.company.operatorName,
    summary: `Wrote off expired batch ${input.batchNo} (qty ${input.qty}) worth NPR ${res.adjustmentValue.toFixed(2)}`,
    payloadSnapshot: JSON.stringify({ itemId: input.itemId, batchNo: input.batchNo, qty: input.qty, value: res.adjustmentValue }),
  });

  return {
    adjustmentValue: res.adjustmentValue,
    state: {
      ...res.state,
      auditLogs,
    },
  };
}

export function getNextStatutoryDueSummary(state: KoshLedgerState): {
  vatDueBs: string;
  tdsDueBs: string;
  pendingVendorTdsCount: number;
  pendingPayrollTdsCount: number;
} {
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const activeBs = resolveActiveDateBs(activeDateAd);
  const pendingVendor = state.purchases.filter(
    (p) => !p.tdsDeposited && p.tdsAmount - (p.tdsReversedAmount ?? 0) > 0.005
  );
  const pendingPayroll = (state.payrollRecords ?? []).filter(
    (p) => !p.tdsDeposited && p.monthlySalaryTds > 0.005
  );
  const dueDates = [
    ...pendingVendor.map((p) => p.tdsDueDateBs),
    ...pendingPayroll.map((p) => getTdsDueDateBs(p.dateBs)),
  ].sort();

  return {
    vatDueBs: getTdsDueDateBs(activeBs),
    tdsDueBs: dueDates[0] ?? getTdsDueDateBs(activeBs),
    pendingVendorTdsCount: pendingVendor.length,
    pendingPayrollTdsCount: pendingPayroll.length,
  };
}

export function findClosedDaybookConflict(
  state: KoshLedgerState,
  targetDateAd: string | undefined
): DaybookClosingRecord | null {
  if (!targetDateAd) return null;
  const closings = state.daybookClosings ?? [];
  if (closings.length === 0) return null;
  const covering = closings
    .filter((c) => targetDateAd <= c.dateAd)
    .sort((a, b) => b.dateAd.localeCompare(a.dateAd));
  return covering[0] ?? null;
}

export function recordDaybookOverrideAudit(
  state: KoshLedgerState,
  input: {
    targetDateAd: string;
    closedDateAd: string;
    closedDateBs: string;
    actionLabel: string;
    reason: string;
    timestampIso?: string;
  }
): KoshLedgerState {
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 4) {
    throw new Error('Provide a brief override reason (at least 4 characters).');
  }
  const nowIso = input.timestampIso ?? new Date().toISOString();
  let dateBs = input.targetDateAd;
  try {
    dateBs = adToBs(input.targetDateAd).formatted;
  } catch {
    // keep AD string fallback
  }
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'DAYBOOK_OVERRIDE',
    entityType: 'DAYBOOK',
    entityRef: input.closedDateBs,
    actor: state.company.operatorName,
    summary: `Closed daybook override (${input.actionLabel}) for ${input.targetDateAd} (closed through ${input.closedDateBs}): ${cleanReason}`,
    payloadSnapshot: JSON.stringify({
      targetDateAd: input.targetDateAd,
      closedDateAd: input.closedDateAd,
      closedDateBs: input.closedDateBs,
      actionLabel: input.actionLabel,
      reason: cleanReason,
    }),
  });
  return {
    ...state,
    auditLogs,
  };
}

export function computeRetentionStatus(state: KoshLedgerState, nowIso?: string): {
  oldestDateAd: string | null;
  spanYears: number;
  targetYears: number;
  totalAuditRecords: number;
} {
  const dates: string[] = [];
  state.invoices.forEach((i) => dates.push(i.dateAd));
  state.purchases.forEach((p) => dates.push(p.dateAd));
  state.journalEntries.forEach((j) => dates.push(j.dateAd));
  const sorted = dates.filter(Boolean).sort();
  if (sorted.length === 0) {
    return {
      oldestDateAd: null,
      spanYears: 0,
      targetYears: 6,
      totalAuditRecords: state.auditLogs.length,
    };
  }
  const oldest = sorted[0];
  const nowMs = Date.parse(nowIso ?? new Date().toISOString());
  const oldestMs = Date.parse(oldest);
  const spanYears = Number.isFinite(nowMs) && Number.isFinite(oldestMs)
    ? Math.max(0, (nowMs - oldestMs) / (1000 * 60 * 60 * 24 * 365.25))
    : 0;
  return {
    oldestDateAd: oldest,
    spanYears: Number(spanYears.toFixed(1)),
    targetYears: 6,
    totalAuditRecords: state.auditLogs.length,
  };
}

