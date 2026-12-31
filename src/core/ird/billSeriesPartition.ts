/**
 * Multi-counter offline bill-series partitioning for Nepali retail/wholesale shops.
 * Guarantees two offline POS terminals (e.g., POS-A and POS-B) never allocate
 * colliding IRD invoice numbers while disconnected.
 */
import { err, ok, type DomainError, type Result } from '../result';

export interface CounterBillSeries {
  readonly terminalId: string;
  readonly prefix: string;
  readonly fiscalYear: string;
  readonly rangeStart: number;
  readonly rangeEnd: number;
  readonly nextSeq: number;
}

const TERMINAL_RE = /^[A-Z0-9]{1,8}$/;
const FY_RE = /^\d{4}\/\d{2}$/;

export function normalizeTerminalId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function createCounterBillSeries(params: {
  terminalId: string;
  fiscalYear: string;
  rangeStart: number;
  rangeEnd: number;
  docPrefix?: string;
}): Result<CounterBillSeries, DomainError> {
  const terminalId = normalizeTerminalId(params.terminalId);
  if (!TERMINAL_RE.test(terminalId)) {
    return err({
      code: 'INVALID_TERMINAL_ID',
      message: 'Terminal ID must be 1–8 alphanumeric characters (e.g. POSA, C1, HQ).',
    });
  }
  if (!FY_RE.test(params.fiscalYear.trim())) {
    return err({
      code: 'INVALID_FISCAL_YEAR',
      message: 'Fiscal year must match YYYY/YY (e.g. 2083/84).',
    });
  }
  if (
    !Number.isInteger(params.rangeStart) ||
    !Number.isInteger(params.rangeEnd) ||
    params.rangeStart < 1 ||
    params.rangeEnd < params.rangeStart
  ) {
    return err({
      code: 'INVALID_RANGE',
      message: 'Bill series range must be positive integers with rangeEnd >= rangeStart.',
    });
  }
  const docPrefix = (params.docPrefix?.trim().toUpperCase() || 'TI').replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return ok({
    terminalId,
    prefix: `${docPrefix}-${terminalId}`,
    fiscalYear: params.fiscalYear.trim(),
    rangeStart: params.rangeStart,
    rangeEnd: params.rangeEnd,
    nextSeq: params.rangeStart,
  });
}

export function checkSeriesOverlap(
  existing: readonly CounterBillSeries[],
  candidate: CounterBillSeries
): Result<{ disjoint: true }, DomainError> {
  for (const s of existing) {
    if (s.fiscalYear !== candidate.fiscalYear) continue;
    if (s.terminalId === candidate.terminalId) {
      return err({
        code: 'DUPLICATE_TERMINAL',
        message: `Terminal "${candidate.terminalId}" already has an allocated series in FY ${candidate.fiscalYear}.`,
      });
    }
    const sDocPrefix = s.prefix.split('-')[0];
    const cDocPrefix = candidate.prefix.split('-')[0];
    if (sDocPrefix === cDocPrefix) {
      const overlaps =
        candidate.rangeStart <= s.rangeEnd && candidate.rangeEnd >= s.rangeStart;
      if (overlaps) {
        return err({
          code: 'SERIES_OVERLAP',
          message: `Range ${candidate.rangeStart}–${candidate.rangeEnd} overlaps ${s.terminalId} (${s.rangeStart}–${s.rangeEnd}).`,
        });
      }
    }
  }
  return ok({ disjoint: true });
}

export function allocateNextSeriesBillNo(series: CounterBillSeries): Result<{
  billNo: string;
  updatedSeries: CounterBillSeries;
}, DomainError> {
  if (series.nextSeq > series.rangeEnd) {
    return err({
      code: 'SERIES_EXHAUSTED',
      message: `Offline bill range for ${series.terminalId} (${series.rangeStart}–${series.rangeEnd}) is exhausted. Reconnect to allocate a new block.`,
    });
  }
  const seqStr = String(series.nextSeq).padStart(5, '0');
  const billNo = `${series.prefix}-${series.fiscalYear}-${seqStr}`;
  return ok({
    billNo,
    updatedSeries: { ...series, nextSeq: series.nextSeq + 1 },
  });
}

export function detectCrossTerminalBillCollisions(billNos: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const raw of billNos) {
    const key = raw.trim().toUpperCase();
    if (!key) continue;
    if (seen.has(key)) duplicates.add(raw);
    else seen.add(key);
  }
  return [...duplicates];
}
