import { adToBs, getNepalFiscalYearFromBs, resolvePostingFiscalYear } from '../bikramSambat';
import { assertBalancedJournal, assertFiniteAmount, assertFiscalYearOpen, roundPaisa } from '../doubleEntry';
import { appendAuditLog, nextSeq } from '../irdEngine';
import { fromPaisa, toPaisa } from '../money';
import type {
  FixedAsset,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  TaxAssetPool,
} from '../types';

export const SCHEDULE_2_POOL_RATES: Record<TaxAssetPool, { ratePercent: number; label: string }> = {
  A: { ratePercent: 5, label: 'Pool A — Buildings & Structures (5% WDV)' },
  B: { ratePercent: 25, label: 'Pool B — Computers, Office Equipment & Furniture (25% WDV)' },
  C: { ratePercent: 20, label: 'Pool C — Automobiles, Buses & Vans (20% WDV)' },
  D: { ratePercent: 15, label: 'Pool D — Machinery & Equipment (15% WDV)' },
  E: { ratePercent: 0, label: 'Pool E — Intangible Assets (Straight-Line Useful Life)' },
};

export function getSchedule2AbsorptionFactor(acquiredDateBs: string, currentFy: string): number {
  const assetFy = getNepalFiscalYearFromBs(acquiredDateBs);
  if (assetFy !== currentFy) {
    return 1; // Prior year opening asset -> 100% absorption
  }
  const month = Number(acquiredDateBs.split('-')[1]);
  if (month >= 4 && month <= 9) return 1; // Shrawan - Poush: 100%
  if (month >= 10 && month <= 12) return 2 / 3; // Magh - Chaitra: 2/3
  return 1 / 3; // Baisakh - Ashadh: 1/3
}

export interface AssetDepreciationRow {
  asset: FixedAsset;
  wdvOpening: number;
  absorptionFactor: number;
  depreciationBase: number;
  annualDepreciation: number;
  closingWdv: number;
  lowPoolWriteOffApplied?: boolean;
}

export function calculateSchedule2Depreciation(
  assets: FixedAsset[],
  currentFy: string
): { rows: AssetDepreciationRow[]; totalDepreciation: number } {
  const activeAssets = assets.filter((a) => !a.isDisposed);
  const rawRows: AssetDepreciationRow[] = activeAssets.map((asset) => {
    const wdvOpening = roundPaisa(Math.max(0, asset.costBasis - asset.accumulatedDepreciation));
    const factor = getSchedule2AbsorptionFactor(asset.acquiredDateBs, currentFy);
    const depBase = roundPaisa(wdvOpening * factor);

    let annualDep = 0;
    if (asset.pool === 'E') {
      const life = Math.max(1, asset.usefulLifeYears ?? 5);
      annualDep = roundPaisa(Math.min(wdvOpening, (asset.costBasis / life) * factor));
    } else {
      annualDep = roundPaisa(Math.min(wdvOpening, depBase * (asset.ratePercent / 100)));
    }

    return {
      asset,
      wdvOpening,
      absorptionFactor: factor,
      depreciationBase: depBase,
      annualDepreciation: annualDep,
      closingWdv: roundPaisa(wdvOpening - annualDep),
    };
  });

  // Schedule 2 Low Pool Balance Rule: if ending WDV of any non-E pool < NPR 2,000, write off entirely
  const poolClosingTotals = new Map<TaxAssetPool, number>();
  for (const r of rawRows) {
    if (r.asset.pool === 'E') continue;
    poolClosingTotals.set(
      r.asset.pool,
      roundPaisa((poolClosingTotals.get(r.asset.pool) ?? 0) + r.closingWdv)
    );
  }

  let totalDepCents = 0;
  const rows = rawRows.map((row) => {
    const poolClosing = poolClosingTotals.get(row.asset.pool) ?? 0;
    if (row.asset.pool !== 'E' && poolClosing > 0 && poolClosing < 2000 && row.closingWdv > 0) {
      const fullWriteOffDep = row.wdvOpening;
      totalDepCents += toPaisa(fullWriteOffDep, 'Schedule 2 write-off');
      return {
        ...row,
        annualDepreciation: fullWriteOffDep,
        closingWdv: 0,
        lowPoolWriteOffApplied: true,
      };
    }
    totalDepCents += toPaisa(row.annualDepreciation, 'Schedule 2 depreciation');
    return row;
  });

  return {
    rows,
    totalDepreciation: fromPaisa(totalDepCents),
  };
}

export function addFixedAsset(
  state: KoshLedgerState,
  input: {
    name: string;
    pool: TaxAssetPool;
    acquiredDateAd: string;
    costBasis: number;
    usefulLifeYears?: number;
    paymentMethod?: 'BANK_QR' | 'CAPITAL';
    timestampIso?: string;
  }
): { state: KoshLedgerState; asset: FixedAsset } {
  if (!input.name.trim() || input.costBasis <= 0) {
    throw new Error('Asset name and positive cost basis are required.');
  }
  const bsParts = adToBs(input.acquiredDateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const assetNum = state.nextAssetSeq ?? (state.fixedAssets?.length ?? 0) + 1;
  const assetCode = `FA-${input.pool}-${String(assetNum).padStart(3, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const costBasis = roundPaisa(input.costBasis);

  const asset: FixedAsset = {
    id: `fa_${assetCode}_${assetNum}`,
    assetCode,
    name: input.name.trim(),
    pool: input.pool,
    ratePercent:
      input.pool === 'E'
        ? roundPaisa(100 / Math.max(1, input.usefulLifeYears ?? 5))
        : SCHEDULE_2_POOL_RATES[input.pool].ratePercent,
    acquiredDateAd: input.acquiredDateAd,
    acquiredDateBs: bsParts.formatted,
    costBasis,
    accumulatedDepreciation: 0,
    usefulLifeYears: input.pool === 'E' ? Math.max(1, input.usefulLifeYears ?? 5) : undefined,
    isDisposed: false,
  };

  const creditAcc = input.paymentMethod === 'CAPITAL' ? '3010' : '1020';
  const jLines: JournalLine[] = [
    { accountCode: '1400', debit: costBasis, credit: 0, narration: `Capitalized ${assetCode} (${asset.name})` },
    { accountCode: creditAcc, debit: 0, credit: costBasis, narration: `Asset acquisition ${assetCode}` },
  ];
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.acquiredDateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEPRECIATION',
    sourceId: asset.id,
    narration: `Acquired Fixed Asset ${assetCode}: ${asset.name} (Pool ${asset.pool})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'ADD_FIXED_ASSET',
    entityType: 'FIXED_ASSET',
    entityRef: assetCode,
    actor: state.company.operatorName,
    summary: `Capitalized Fixed Asset ${assetCode} (${asset.name}, Pool ${asset.pool}) for NPR ${costBasis.toFixed(2)}`,
    payloadSnapshot: JSON.stringify({
      assetCode,
      name: asset.name,
      pool: asset.pool,
      costBasis,
      acquiredDateBs: bsParts.formatted,
    }),
  });

  return {
    asset,
    state: {
      ...state,
      fixedAssets: [...(state.fixedAssets ?? []), asset],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextAssetSeq: assetNum + 1,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function runSchedule2Depreciation(
  state: KoshLedgerState,
  dateAd: string,
  timestampIso?: string
): { state: KoshLedgerState; totalDepreciation: number } {
  const assets = state.fixedAssets ?? [];
  const activeAssets = assets.filter((a) => !a.isDisposed);
  if (activeAssets.length === 0) {
    throw new Error('No active Fixed Assets registered to depreciate.');
  }
  const bsParts = adToBs(dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  if (
    state.journalEntries.some(
      (je) => je.sourceType === 'DEPRECIATION' && je.sourceId === `DEP-${fiscalYear}`
    )
  ) {
    throw new Error(`Schedule 2 depreciation for FY ${fiscalYear} has already been posted.`);
  }

  const calc = calculateSchedule2Depreciation(assets, fiscalYear);
  if (calc.totalDepreciation <= 0) {
    throw new Error('All registered assets have zero depreciable value remaining.');
  }

  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = timestampIso ?? new Date().toISOString();

  const jLines: JournalLine[] = [
    {
      accountCode: '5070',
      debit: calc.totalDepreciation,
      credit: 0,
      narration: `Schedule 2 Tax Depreciation FY ${fiscalYear}`,
    },
    {
      accountCode: '1410',
      debit: 0,
      credit: calc.totalDepreciation,
      narration: `Accumulated Depreciation Pools A-E`,
    },
  ];
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEPRECIATION',
    sourceId: `DEP-${fiscalYear}`,
    narration: `Schedule 2 Income Tax Depreciation (${activeAssets.length} active assets) FY ${fiscalYear}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const depById = new Map(calc.rows.map((r) => [r.asset.id, r.annualDepreciation]));
  const updatedAssets = assets.map((asset) => {
    const dep = depById.get(asset.id) ?? 0;
    return dep > 0
      ? {
          ...asset,
          accumulatedDepreciation: roundPaisa(asset.accumulatedDepreciation + dep),
        }
      : asset;
  });

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'POST_DEPRECIATION',
    entityType: 'FIXED_ASSET',
    entityRef: voucherNo,
    actor: state.company.operatorName,
    summary: `Posted Schedule 2 depreciation of NPR ${calc.totalDepreciation.toFixed(2)} across ${activeAssets.length} fixed asset(s)`,
    payloadSnapshot: JSON.stringify({
      voucherNo,
      fiscalYear,
      totalDepreciation: calc.totalDepreciation,
    }),
  });

  return {
    totalDepreciation: calc.totalDepreciation,
    state: {
      ...state,
      fixedAssets: updatedAssets,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function disposeFixedAsset(
  state: KoshLedgerState,
  input: {
    assetId: string;
    dateAd: string;
    disposalProceeds: number;
    paymentMethod?: 'CASH' | 'BANK_QR';
    reasonDetail: string;
    timestampIso?: string;
  }
): {
  state: KoshLedgerState;
  gainOrLoss: number;
  poolDissolved: boolean;
} {
  const assets = state.fixedAssets ?? [];
  const target = assets.find((a) => a.id === input.assetId);
  if (!target) {
    throw new Error('Fixed Asset not found.');
  }
  if (target.isDisposed) {
    throw new Error(`Asset ${target.assetCode} is already disposed.`);
  }
  const validatedProceeds = assertFiniteAmount(input.disposalProceeds, 'Disposal proceeds');
  if (validatedProceeds < 0) {
    throw new Error('Disposal proceeds cannot be negative.');
  }
  const proceeds = roundPaisa(validatedProceeds);
  if (!input.reasonDetail.trim()) {
    throw new Error('Disposal reason is required for audit trail.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const bookWdv = roundPaisa(Math.max(0, target.costBasis - target.accumulatedDepreciation));
  const gainOrLoss = roundPaisa(proceeds - bookWdv);
  const remainingInSamePool = assets.filter(
    (a) => !a.isDisposed && a.id !== target.id && a.pool === target.pool
  );
  const poolDissolved = remainingInSamePool.length === 0;

  const cashOrBankAcc = input.paymentMethod === 'CASH' ? '1010' : '1020';
  const jLines: JournalLine[] = [
    {
      accountCode: '1400',
      debit: 0,
      credit: target.costBasis,
      narration: `Derecognize cost of ${target.assetCode}`,
    },
  ];
  if (proceeds > 0) {
    jLines.push({
      accountCode: cashOrBankAcc,
      debit: proceeds,
      credit: 0,
      narration: `Disposal proceeds for ${target.assetCode}`,
    });
  }
  if (target.accumulatedDepreciation > 0) {
    jLines.push({
      accountCode: '1410',
      debit: target.accumulatedDepreciation,
      credit: 0,
      narration: `Clear accumulated depreciation on ${target.assetCode}`,
    });
  }
  if (gainOrLoss > 0) {
    jLines.push({
      accountCode: '4030',
      debit: 0,
      credit: gainOrLoss,
      narration: `Schedule 2 Balancing Charge / Disposal Gain (${target.assetCode})`,
    });
  } else if (gainOrLoss < 0) {
    jLines.push({
      accountCode: '5090',
      debit: Math.abs(gainOrLoss),
      credit: 0,
      narration: poolDissolved
        ? `Schedule 2 Pool ${target.pool} Dissolution Terminal Allowance (${target.assetCode})`
        : `Loss on Disposal of ${target.assetCode}`,
    });
  }
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEPRECIATION',
    sourceId: `DISP-${target.id}`,
    narration: `Disposed Fixed Asset ${target.assetCode} (${target.name}): Proceeds NPR ${proceeds.toFixed(2)}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const updatedAssets = assets.map((a) =>
    a.id === target.id
      ? {
          ...a,
          isDisposed: true,
          disposedDateAd: input.dateAd,
          disposedDateBs: bsParts.formatted,
          disposalProceeds: proceeds,
        }
      : a
  );

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'DISPOSE_FIXED_ASSET',
    entityType: 'FIXED_ASSET',
    entityRef: target.assetCode,
    actor: state.company.operatorName,
    summary: `Disposed ${target.assetCode} for NPR ${proceeds.toFixed(2)} (WDV ${bookWdv.toFixed(2)}, ${gainOrLoss >= 0 ? 'Gain' : 'Loss'} NPR ${Math.abs(gainOrLoss).toFixed(2)}${poolDissolved ? ', Pool Dissolved' : ''})`,
    payloadSnapshot: JSON.stringify({
      assetCode: target.assetCode,
      proceeds,
      bookWdv,
      gainOrLoss,
      poolDissolved,
      reason: input.reasonDetail,
    }),
  });

  return {
    gainOrLoss,
    poolDissolved,
    state: {
      ...state,
      fixedAssets: updatedAssets,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}
