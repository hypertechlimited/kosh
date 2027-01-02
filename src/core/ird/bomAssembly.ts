import { adToBs, resolvePostingFiscalYear } from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  roundPaisa,
} from '../doubleEntry';
import { type BomComponentInput, computeBomRequirement } from '../erpMath';
import { applyStockAdjustment } from '../inventoryEngine';
import { fromPaisa, toPaisa } from '../money';
import type { JournalLine, KoshLedgerState, StockMovement } from '../types';
import { appendAuditLog, nextSeq } from './auditAndSeq';

export interface PostBomAssemblyInput {
  finishedItemId: string;
  buildQty: number;
  components: readonly BomComponentInput[];
  dateAd: string;
  godownId?: string;
  overheadCostNpr?: number;
  overheadCreditAccount?: '5050' | '1010' | '1020';
  note?: string;
  timestampIso?: string;
}

export interface PostBomAssemblyResult {
  state: KoshLedgerState;
  assemblyRef: string;
  voucherNo: string;
  materialCostNpr: number;
  overheadCostNpr: number;
  finishedTotalCostNpr: number;
  finishedUnitCostNpr: number;
}

/**
 * Posts a Bill-of-Materials assembly build into inventory & double-entry GL:
 * - Validates BOM component availability via computeBomRequirement
 * - Deducts raw-material component SKUs from inventory (ADJUSTMENT_OUT)
 * - Adds finished goods SKU at exact material + optional overhead cost (ADJUSTMENT_IN)
 * - Preserves exact GL 1300 parity (zero paisa drift) and Trial Balance DR = CR
 * - Appends a SHA-256 hash-chained STOCK_ADJUSTMENT audit entry
 */
export function postBomAssembly(
  state: KoshLedgerState,
  input: PostBomAssemblyInput
): PostBomAssemblyResult {
  const safeBuildQty = assertFiniteAmount(input.buildQty, 'Build quantity');
  if (safeBuildQty <= 0) {
    throw new Error('Build quantity must be greater than zero.');
  }
  const finishedItem = state.inventory.find((i) => i.id === input.finishedItemId);
  if (!finishedItem) {
    throw new Error('Finished goods SKU not found in inventory.');
  }
  if (input.components.length === 0) {
    throw new Error('Add at least one raw-material component to assemble.');
  }

  const seenIds = new Set<string>();
  for (const comp of input.components) {
    if (comp.itemId === finishedItem.id) {
      throw new Error(`Finished SKU "${finishedItem.sku}" cannot consume itself as a component.`);
    }
    if (seenIds.has(comp.itemId)) {
      throw new Error('Duplicate raw-material component line detected. Combine quantities first.');
    }
    seenIds.add(comp.itemId);
  }

  const overheadCost = assertFiniteAmount(input.overheadCostNpr ?? 0, 'Conversion overhead cost');
  if (overheadCost < 0) {
    throw new Error('Conversion overhead cost cannot be negative.');
  }
  const overheadPaisa = toPaisa(overheadCost, 'Conversion overhead cost');

  // Pre-flight check using the shared BOM engine for clear shortage errors
  const req = computeBomRequirement(state.inventory, input.components, safeBuildQty);
  if (!req.canBuild) {
    const first = req.shortages[0];
    throw new Error(
      first
        ? `Insufficient stock for ${first.sku}: need ${first.requiredQty} ${first.unit}, on hand ${first.onHandQty} ${first.unit}.`
        : 'Insufficient raw-material stock to complete assembly.'
    );
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const adjSeqResult = nextSeq(state.nextStockAdjSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const assemblyRef = `BOM-${fiscalYear}-${String(adjSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  let movementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const targetGodownId = input.godownId?.trim() || undefined;

  let workingInventory = state.inventory;
  let workingMovements = state.stockMovements;
  let materialCostPaisa = 0;

  for (const comp of req.components) {
    const outRes = applyStockAdjustment(workingInventory, workingMovements, {
      itemId: comp.itemId,
      direction: 'ADJUSTMENT_OUT',
      qty: comp.requiredQty,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      referenceNo: assemblyRef,
      ...(targetGodownId ? { godownId: targetGodownId } : {}),
      movementSeq,
    });
    workingInventory = outRes.inventory;
    workingMovements = outRes.movements;
    materialCostPaisa += toPaisa(outRes.adjustmentValue, `Component cost (${comp.sku})`);
    movementSeq += 1;
  }

  const finishedTotalPaisa = materialCostPaisa + overheadPaisa;
  const finishedTotalNpr = fromPaisa(finishedTotalPaisa);
  const finishedIdx = workingInventory.findIndex((i) => i.id === finishedItem.id);
  const currentFinished = workingInventory[finishedIdx];
  if (finishedIdx === -1 || !currentFinished) {
    throw new Error('Finished goods SKU disappeared during assembly posting.');
  }

  const oldFinishedValuePaisa = toPaisa(
    currentFinished.stockQty * currentFinished.weightedAvgCost,
    `Finished value (${currentFinished.sku})`
  );
  const newFinishedQty = roundPaisa(currentFinished.stockQty + safeBuildQty);
  const newFinishedValuePaisa = oldFinishedValuePaisa + finishedTotalPaisa;
  const newFinishedWac = newFinishedQty > 0 ? fromPaisa(newFinishedValuePaisa) / newFinishedQty : 0;
  const buildUnitCost = roundPaisa(finishedTotalNpr / safeBuildQty);

  const nextGodownMap: Record<string, number> | undefined = currentFinished.stockByGodown
    ? { ...currentFinished.stockByGodown }
    : targetGodownId && targetGodownId !== 'MAIN'
      ? { MAIN: currentFinished.stockQty }
      : undefined;
  if (nextGodownMap) {
    const gKey = targetGodownId ?? 'MAIN';
    nextGodownMap[gKey] = roundPaisa((nextGodownMap[gKey] ?? 0) + safeBuildQty);
  }

  const nextBatches = currentFinished.batches
    ? [
        ...currentFinished.batches.map((b) => ({ ...b })),
        {
          id: `batch_bom_${currentFinished.id}_${assemblyRef}`,
          batchNo: assemblyRef,
          qty: safeBuildQty,
          unitCost: buildUnitCost,
          ...(targetGodownId ? { godownId: targetGodownId } : {}),
        },
      ]
    : undefined;

  const updatedFinished = {
    ...currentFinished,
    stockQty: newFinishedQty,
    weightedAvgCost: newFinishedWac,
    ...(nextGodownMap ? { stockByGodown: nextGodownMap } : {}),
    ...(nextBatches ? { batches: nextBatches } : {}),
  };
  workingInventory = [...workingInventory];
  workingInventory[finishedIdx] = updatedFinished;

  const finishedMovement: StockMovement = {
    id: `mov_${movementSeq}_${assemblyRef}_${currentFinished.sku}`,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    itemId: currentFinished.id,
    sku: currentFinished.sku,
    itemName: currentFinished.name,
    movementType: 'ADJUSTMENT_IN',
    qtyDelta: safeBuildQty,
    unitCost: buildUnitCost,
    totalCost: finishedTotalNpr,
    referenceNo: assemblyRef,
    batchNo: assemblyRef,
    ...(targetGodownId ? { godownId: targetGodownId } : {}),
  };
  workingMovements = [finishedMovement, ...workingMovements];
  movementSeq += 1;

  const materialCostNpr = fromPaisa(materialCostPaisa);
  const overheadCreditAccount = input.overheadCreditAccount ?? '5050';
  const jLines: JournalLine[] = [
    {
      accountCode: '1300',
      debit: finishedTotalNpr,
      credit: 0,
      narration: `Assembled ${safeBuildQty} ${currentFinished.unit} of ${currentFinished.sku} (${assemblyRef})`,
    },
    ...(materialCostPaisa > 0
      ? [
          {
            accountCode: '1300',
            debit: 0,
            credit: materialCostNpr,
            narration: `Raw materials consumed for ${assemblyRef}`,
          },
        ]
      : []),
    ...(overheadPaisa > 0
      ? [
          {
            accountCode: overheadCreditAccount,
            debit: 0,
            credit: fromPaisa(overheadPaisa),
            narration: `Conversion/assembly overhead (${assemblyRef})`,
          },
        ]
      : []),
  ];

  const journalEntries =
    finishedTotalPaisa > 0
      ? (() => {
          assertBalancedJournal(jLines);
          return [
            {
              id: `je_${voucherNo}`,
              voucherNo,
              dateAd: input.dateAd,
              dateBs: bsParts.formatted,
              fiscalYear,
              sourceType: 'STOCK_ADJUSTMENT' as const,
              sourceId: assemblyRef,
              narration: `BOM Assembly ${currentFinished.sku} × ${safeBuildQty}${input.note?.trim() ? ` — ${input.note.trim()}` : ''}`,
              lines: jLines,
              createdAtIso: nowIso,
              createdBy: state.company.operatorName,
            },
            ...state.journalEntries,
          ];
        })()
      : state.journalEntries;

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'STOCK_ADJUSTMENT',
    entityType: 'INVENTORY',
    entityRef: assemblyRef,
    actor: state.company.operatorName,
    summary: `Assembled ${safeBuildQty} ${currentFinished.unit} of ${currentFinished.sku} from ${req.components.length} component(s) (NPR ${finishedTotalNpr.toFixed(2)})`,
    payloadSnapshot: JSON.stringify({
      assemblyRef,
      finishedSku: currentFinished.sku,
      buildQty: safeBuildQty,
      materialCostNpr,
      overheadCostNpr: fromPaisa(overheadPaisa),
      finishedTotalNpr,
      components: req.components.map((c) => ({ sku: c.sku, qty: c.requiredQty, cost: c.extendedCostNpr })),
    }),
  });

  return {
    assemblyRef,
    voucherNo,
    materialCostNpr,
    overheadCostNpr: fromPaisa(overheadPaisa),
    finishedTotalCostNpr: finishedTotalNpr,
    finishedUnitCostNpr: buildUnitCost,
    state: {
      ...state,
      inventory: workingInventory,
      stockMovements: workingMovements,
      journalEntries,
      auditLogs,
      nextStockAdjSeqByFy: adjSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
      nextMovementSeq: movementSeq,
      nextBatchSeq: (state.nextBatchSeq ?? 1) + 1,
    },
  };
}
