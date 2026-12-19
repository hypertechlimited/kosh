import { roundPaisa } from './doubleEntry';
import { recordBankRecon } from './nepalTaxSuite';
import { IMPORT_LIMITS } from './security';
import { BankReconEntry, KoshLedgerState } from './types';

export type StatementPreset = 'FONEPAY' | 'ESEWA' | 'CONNECTIPS' | 'GENERIC_BANK';

export interface ParsedStatementRow {
  rowIndex: number;
  dateAd: string;
  referenceId: string;
  description: string;
  grossAmount: number;
  mdrFee: number;
  netAmount: number;
  channel: BankReconEntry['channel'];
}

export type ReconMatchStatus = 'AUTO_MATCHED' | 'REVIEW' | 'UNMATCHED' | 'DUPLICATE';

export interface MatchedStatementRow {
  row: ParsedStatementRow;
  status: ReconMatchStatus;
  confidence: number;
  matchedDocNo?: string;
  matchedDocTotal?: number;
  suggestedMdrFee: number;
  reason: string;
}

const PRESET_CHANNELS: Record<StatementPreset, BankReconEntry['channel']> = {
  FONEPAY: 'FONEPAY_QR',
  ESEWA: 'ESEWA',
  CONNECTIPS: 'CONNECTIPS',
  GENERIC_BANK: 'BANK_DEPOSIT',
};

/**
 * RFC-4180 CSV line parser handling quoted fields and escaped quotes.
 */
export function parseCsvMatrix(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"' && cleaned[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function parseMoneyCell(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[NPRnprRs.,\s]+/g, (m) => (m === '.' ? '.' : '')).replace(/,/g, '');
  const numeric = Number(cleaned.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(numeric) ? roundPaisa(numeric) : 0;
}

function normalizeDateAd(raw: string | undefined, fallbackDateAd: string): string {
  if (!raw) return fallbackDateAd;
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (slash) {
    return `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`;
  }
  return fallbackDateAd;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().trim());
  for (const cand of candidates) {
    const exact = lower.indexOf(cand);
    if (exact !== -1) return exact;
  }
  for (const cand of candidates) {
    const partial = lower.findIndex((h) => h.includes(cand));
    if (partial !== -1) return partial;
  }
  return -1;
}

export function parseBankStatementCsv(
  csvText: string,
  preset: StatementPreset,
  fallbackDateAd: string
): { rows: ParsedStatementRow[]; error?: string } {
  if (new TextEncoder().encode(csvText).byteLength > IMPORT_LIMITS.MAX_CSV_BYTES) {
    return { rows: [], error: 'Statement CSV exceeds the 2 MB limit. Split it into monthly files.' };
  }
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { rows: [], error: 'Statement CSV must include a header row and at least one transaction row.' };
  }
  if (matrix.length - 1 > IMPORT_LIMITS.MAX_CSV_ROWS) {
    return { rows: [], error: `Statement CSV has too many rows (max ${IMPORT_LIMITS.MAX_CSV_ROWS}).` };
  }

  const headers = matrix[0];
  const dateIdx = findColumnIndex(headers, ['date', 'txn date', 'transaction date', 'value date']);
  const refIdx = findColumnIndex(headers, ['reference', 'ref', 'trace id', 'txn id', 'prn', 'id', 'rrn']);
  const descIdx = findColumnIndex(headers, ['description', 'remarks', 'narration', 'particulars', 'merchant', 'note']);
  const grossIdx = findColumnIndex(headers, ['gross', 'amount', 'bill amount', 'txn amount', 'credit', 'deposit']);
  const feeIdx = findColumnIndex(headers, ['mdr', 'fee', 'commission', 'charge', 'service charge']);
  const netIdx = findColumnIndex(headers, ['net', 'settled', 'credited', 'net amount']);

  if (grossIdx === -1 && netIdx === -1) {
    return {
      rows: [],
      error: 'Could not detect an Amount / Credit / Net column. Expected headers like Date, Reference, Description, Gross, MDR, Net.',
    };
  }

  const channel = PRESET_CHANNELS[preset];
  const rows: ParsedStatementRow[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const cols = matrix[i];
    const grossRaw = grossIdx !== -1 ? parseMoneyCell(cols[grossIdx]) : 0;
    const netRaw = netIdx !== -1 ? parseMoneyCell(cols[netIdx]) : 0;
    const feeRaw = feeIdx !== -1 ? Math.max(0, parseMoneyCell(cols[feeIdx])) : 0;

    const gross = grossRaw > 0 ? grossRaw : netRaw > 0 ? roundPaisa(netRaw + feeRaw) : 0;
    if (gross <= 0) continue;

    const mdrFee = feeRaw > 0 ? feeRaw : netRaw > 0 && gross > netRaw ? roundPaisa(gross - netRaw) : 0;
    const netAmount = netRaw > 0 ? netRaw : roundPaisa(Math.max(0, gross - mdrFee));
    const dateAd = normalizeDateAd(dateIdx !== -1 ? cols[dateIdx] : undefined, fallbackDateAd);
    const refRaw = refIdx !== -1 ? cols[refIdx] : '';
    const referenceId = refRaw.trim() || `${preset}-${dateAd.replace(/-/g, '')}-${i}`;
    const description = descIdx !== -1 ? cols[descIdx] || '' : '';

    rows.push({
      rowIndex: i,
      dateAd,
      referenceId,
      description,
      grossAmount: gross,
      mdrFee: mdrFee >= gross ? 0 : mdrFee,
      netAmount,
      channel,
    });
  }

  if (rows.length === 0) {
    return { rows: [], error: 'No positive credit/settlement rows found in the uploaded CSV.' };
  }

  return { rows };
}

function dayDiff(a: string, b: string): number {
  const am = Date.parse(a);
  const bm = Date.parse(b);
  if (!Number.isFinite(am) || !Number.isFinite(bm)) return 999;
  return Math.abs(Math.floor((am - bm) / (1000 * 60 * 60 * 24)));
}

export function matchStatementRowsToLedger(
  rows: ParsedStatementRow[],
  state: KoshLedgerState
): MatchedStatementRow[] {
  const existingRefs = new Set([
    ...(state.bankReconEntries ?? []).map((e) => `${e.channel}:${e.referenceId.trim().toLowerCase()}`),
    ...(state.importedBankRefs ?? []).map((r) => r.trim().toLowerCase()),
  ]);

  const candidateDocs = state.invoices
    .filter((inv) => inv.status !== 'REVERSED' && (inv.paymentMode === 'BANK_QR' || inv.paymentMode === 'UDHARO_CREDIT'))
    .map((inv) => ({
      docNo: inv.billNo,
      dateAd: inv.dateAd,
      total: inv.totalAmount,
      customerName: inv.customerName.toLowerCase(),
      paymentMode: inv.paymentMode,
    }));

  return rows.map((row) => {
    const dupKey = `${row.channel}:${row.referenceId.trim().toLowerCase()}`;
    if (existingRefs.has(dupKey) || existingRefs.has(row.referenceId.trim().toLowerCase())) {
      return {
        row,
        status: 'DUPLICATE',
        confidence: 100,
        suggestedMdrFee: row.mdrFee,
        reason: 'Reference already reconciled',
      };
    }

    const haystack = `${row.referenceId} ${row.description}`.toLowerCase();
    let best: { doc: (typeof candidateDocs)[number]; score: number; reason: string; fee: number } | null = null;

    for (const doc of candidateDocs) {
      let score = 0;
      const reasons: string[] = [];

      if (haystack.includes(doc.docNo.toLowerCase())) {
        score += 55;
        reasons.push('Invoice ref match');
      }
      const amtDiff = Math.abs(doc.total - row.grossAmount);
      const netDiff = Math.abs(doc.total - row.netAmount);
      let suggestedFee = row.mdrFee;

      if (amtDiff <= 0.05) {
        score += 45;
        reasons.push('Exact gross amount');
      } else if (netDiff <= 0.05) {
        score += 40;
        reasons.push('Exact net amount');
      } else if (row.netAmount < doc.total && doc.total - row.netAmount <= doc.total * 0.04) {
        score += 28;
        suggestedFee = roundPaisa(doc.total - row.netAmount);
        reasons.push('Within 4% MDR variance');
      }

      const days = dayDiff(doc.dateAd, row.dateAd);
      if (days === 0) score += 15;
      else if (days <= 3) score += 10;
      else if (days <= 7) score += 4;

      if (doc.customerName.length > 3 && haystack.includes(doc.customerName)) {
        score += 10;
        reasons.push('Party name');
      }

      if (score > (best?.score ?? 0)) {
        best = { doc, score: Math.min(100, score), reason: reasons.join(' · '), fee: suggestedFee };
      }
    }

    if (best && best.score >= 55) {
      return {
        row,
        status: best.score >= 70 ? 'AUTO_MATCHED' : 'REVIEW',
        confidence: best.score,
        matchedDocNo: best.doc.docNo,
        matchedDocTotal: best.doc.total,
        suggestedMdrFee: best.fee,
        reason: best.reason || 'Matched by amount & date',
      };
    }

    return {
      row,
      status: 'UNMATCHED',
      confidence: best?.score ?? 0,
      suggestedMdrFee: row.mdrFee,
      reason: 'No matching invoice found — can still post as standalone settlement',
    };
  });
}

export function postMatchedBankReconBatch(
  state: KoshLedgerState,
  items: Array<{
    dateAd: string;
    channel: BankReconEntry['channel'];
    referenceId: string;
    grossSettlement: number;
    mdrFee: number;
    linkedDocNo?: string;
  }>,
  timestampIso?: string
): { state: KoshLedgerState; postedCount: number; skippedCount: number; errors: string[] } {
  let working = state;
  let postedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];
  const nextRefs = new Set(state.importedBankRefs ?? []);

  for (const item of items) {
    try {
      const res = recordBankRecon(working, {
        dateAd: item.dateAd,
        channel: item.channel,
        referenceId: item.referenceId,
        grossSettlement: item.grossSettlement,
        mdrFee: item.mdrFee,
        linkedDocNo: item.linkedDocNo,
        timestampIso,
      });
      working = res.state;
      nextRefs.add(item.referenceId.trim().toLowerCase());
      postedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('duplicate')) {
        skippedCount += 1;
      } else {
        errors.push(`${item.referenceId}: ${msg}`);
      }
    }
  }

  return {
    state: {
      ...working,
      importedBankRefs: Array.from(nextRefs),
    },
    postedCount,
    skippedCount,
    errors,
  };
}
