import { addAdDays, adToBs, getNepalFiscalYearFromBs, resolveActiveDateAd } from './bikramSambat';
import { computeUdharoAging, roundPaisa } from './doubleEntry';
import { getFilingDeadlines, type FilingDeadline } from './shareTemplates';
import type { ChequePdcRecord, KoshLedgerState } from './types';

/** Proposed budget direction / early readiness watch (NPR 10 crore). */
export const CBMS_EARLY_WARNING_NPR = 100_000_000;
/** IRD Nepal mandatory CBMS real-time e-billing annual turnover threshold (NPR 20 crore). */
export const CBMS_TURNOVER_THRESHOLD_NPR = 200_000_000;
/** Warning threshold at 80% of the NPR 20 crore mandate (NPR 16 crore). */
export const CBMS_WARNING_RATIO = 0.8;

export interface OverdueUdharoAlert {
  partyId: string;
  partyName: string;
  phone: string;
  overdueAmountNpr: number;
  totalReceivableNpr: number;
  oldestBucket: '31-60d' | '61-90d' | '90+d';
}

export interface CbmsTurnoverStatus {
  fiscalYear: string;
  annualTurnoverNpr: number;
  thresholdNpr: number;
  ratio: number;
  percent: number;
  tier: 'NORMAL' | 'APPROACHING' | 'MANDATORY';
}

export interface DueTodaySummary {
  activeDateAd: string;
  activeDateBs: string;
  overdueUdharo: OverdueUdharoAlert[];
  overdueUdharoTotalNpr: number;
  maturingPdcs: ChequePdcRecord[];
  maturingPdcTotalNpr: number;
  urgentDeadlines: FilingDeadline[];
  cbmsTurnover: CbmsTurnoverStatus;
  totalActionCount: number;
}

export function computeCbmsTurnoverStatus(
  state: KoshLedgerState,
  activeDateAd: string
): CbmsTurnoverStatus {
  const activeBs = adToBs(activeDateAd).formatted;
  const fiscalYear = state.company.fiscalYear || getNepalFiscalYearFromBs(activeBs);
  const turnover = roundPaisa(
    state.invoices
      .filter((inv) => inv.fiscalYear === fiscalYear && inv.status !== 'REVERSED')
      .reduce((sum, inv) => sum + inv.totalAmount, 0)
  );
  const ratio = turnover / CBMS_TURNOVER_THRESHOLD_NPR;
  const percent = Math.min(100, Math.round(ratio * 1000) / 10);
  const tier: CbmsTurnoverStatus['tier'] =
    ratio >= 1 ? 'MANDATORY' : ratio >= CBMS_WARNING_RATIO ? 'APPROACHING' : 'NORMAL';

  return {
    fiscalYear,
    annualTurnoverNpr: turnover,
    thresholdNpr: CBMS_TURNOVER_THRESHOLD_NPR,
    ratio,
    percent,
    tier,
  };
}

export function computeDueTodaySummary(
  state: KoshLedgerState,
  asOfDateAd?: string
): DueTodaySummary {
  const activeDateAd = resolveActiveDateAd(asOfDateAd ?? state.company.activeDateAd);
  const activeDateBs = adToBs(activeDateAd).formatted;
  const weekAheadAd = addAdDays(activeDateAd, 7);

  const overdueUdharo: OverdueUdharoAlert[] = computeUdharoAging(state, activeDateBs)
    .map((row): OverdueUdharoAlert | null => {
      const overdue = roundPaisa(row.rec31to60 + row.rec61to90 + row.rec90Plus);
      if (overdue < 0.01) return null;
      const oldestBucket: OverdueUdharoAlert['oldestBucket'] =
        row.rec90Plus > 0 ? '90+d' : row.rec61to90 > 0 ? '61-90d' : '31-60d';
      return {
        partyId: row.party.id,
        partyName: row.party.name,
        phone: row.party.phone ?? '',
        overdueAmountNpr: overdue,
        totalReceivableNpr: roundPaisa(row.receivableTotal),
        oldestBucket,
      };
    })
    .filter((item): item is OverdueUdharoAlert => item !== null)
    .sort((a, b) => b.overdueAmountNpr - a.overdueAmountNpr);

  const overdueUdharoTotalNpr = roundPaisa(
    overdueUdharo.reduce((sum, item) => sum + item.overdueAmountNpr, 0)
  );

  const maturingPdcs = (state.pdcCheques ?? [])
    .filter(
      (pdc) =>
        (pdc.status === 'IN_HAND' || pdc.status === 'DEPOSITED') &&
        pdc.maturityDateAd <= weekAheadAd
    )
    .sort((a, b) => a.maturityDateAd.localeCompare(b.maturityDateAd));

  const maturingPdcTotalNpr = roundPaisa(
    maturingPdcs.reduce((sum, pdc) => sum + pdc.amount, 0)
  );

  const urgentDeadlines = getFilingDeadlines(state, activeDateAd).filter(
    (d) => d.status === 'OVERDUE' || d.status === 'DUE_SOON'
  );

  const cbmsTurnover = computeCbmsTurnoverStatus(state, activeDateAd);

  return {
    activeDateAd,
    activeDateBs,
    overdueUdharo,
    overdueUdharoTotalNpr,
    maturingPdcs,
    maturingPdcTotalNpr,
    urgentDeadlines,
    cbmsTurnover,
    totalActionCount:
      overdueUdharo.length + maturingPdcs.length + urgentDeadlines.length,
  };
}
