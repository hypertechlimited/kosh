import { adToBs, resolveActiveDateAd } from './bikramSambat';
import { parseCsv } from './csvParser';
import { computePartyBalances, roundPaisa } from './doubleEntry';
import { appendAuditLog, settleUdharo } from './irdEngine';
import { fromPaisa, parseStrictAmount, toPaisa } from './money';
import { recordBankRecon } from './nepalTaxSuite';
import type { ParsedBankLineCandidate } from './plugins/types';
import { IMPORT_LIMITS } from './security';
import { BankReconEntry, KoshLedgerState, PaymentChannel } from './types';

export type StatementPreset =
  | 'FONEPAY'
  | 'ESEWA'
  | 'KHALTI'
  | 'IME_PAY'
  | 'CONNECTIPS'
  | 'NABIL'
  | 'NIC_ASIA'
  | 'GLOBAL_IME'
  | 'SIDDHARTHA'
  | 'SANIMA'
  | 'PRABHU'
  | 'MAHALAXMI'
  | 'GENERIC_BANK';

export const STATEMENT_PRESET_META: ReadonlyArray<{
  code: StatementPreset;
  label: string;
  channel: BankReconEntry['channel'];
}> = [
  { code: 'FONEPAY', label: 'Fonepay QR Statement', channel: 'FONEPAY_QR' },
  { code: 'ESEWA', label: 'eSewa Merchant CSV', channel: 'ESEWA' },
  { code: 'KHALTI', label: 'Khalti Merchant CSV', channel: 'KHALTI' },
  { code: 'IME_PAY', label: 'IME Pay Merchant CSV', channel: 'IME_PAY' },
  { code: 'CONNECTIPS', label: 'connectIPS Statement', channel: 'CONNECTIPS' },
  { code: 'NABIL', label: 'Nabil Bank Statement', channel: 'BANK_TRANSFER' },
  { code: 'NIC_ASIA', label: 'NIC Asia Bank Statement', channel: 'BANK_TRANSFER' },
  { code: 'GLOBAL_IME', label: 'Global IME Bank Statement', channel: 'BANK_TRANSFER' },
  { code: 'SIDDHARTHA', label: 'Siddhartha Bank Statement', channel: 'BANK_TRANSFER' },
  { code: 'SANIMA', label: 'Sanima Bank Statement', channel: 'BANK_TRANSFER' },
  { code: 'PRABHU', label: 'Prabhu Bank Statement', channel: 'BANK_TRANSFER' },
  { code: 'MAHALAXMI', label: 'Mahalaxmi Bikas Bank CSV', channel: 'BANK_TRANSFER' },
  { code: 'GENERIC_BANK', label: 'Generic Bank CSV', channel: 'BANK_DEPOSIT' },
];

export interface ColumnMappingOverride {
  dateColumn?: string;
  referenceColumn?: string;
  descriptionColumn?: string;
  creditColumn?: string;
  debitColumn?: string;
  mdrColumn?: string;
  netColumn?: string;
}

export interface DetectedBankCsvConfig {
  preset: StatementPreset;
  headers: string[];
  mapping: Required<ColumnMappingOverride>;
}

export interface ParsedStatementRow {
  rowIndex: number;
  dateAd: string;
  referenceId: string;
  description: string;
  grossAmount: number;
  mdrFee: number;
  netAmount: number;
  debitAmount?: number;
  direction?: 'CREDIT' | 'DEBIT';
  channel: BankReconEntry['channel'];
}

export type ReconMatchStatus = 'AUTO_MATCHED' | 'SUGGESTED' | 'REVIEW' | 'UNMATCHED' | 'DUPLICATE';
export type ReconMatchTargetType = 'INVOICE' | 'UDHARO_PARTY' | 'JOURNAL_ENTRY' | 'NONE';

export interface MatchedStatementRow {
  row: ParsedStatementRow;
  status: ReconMatchStatus;
  matchTargetType: ReconMatchTargetType;
  confidence: number;
  matchedDocNo?: string;
  matchedDocTotal?: number;
  matchedPartyId?: string;
  matchedPartyName?: string;
  matchedJournalVoucherNo?: string;
  suggestedMdrFee: number;
  prnExactMatch?: boolean;
  reason: string;
}

const PRESET_CHANNELS: Record<StatementPreset, BankReconEntry['channel']> = {
  FONEPAY: 'FONEPAY_QR',
  ESEWA: 'ESEWA',
  KHALTI: 'KHALTI',
  IME_PAY: 'IME_PAY',
  CONNECTIPS: 'CONNECTIPS',
  NABIL: 'BANK_TRANSFER',
  NIC_ASIA: 'BANK_TRANSFER',
  GLOBAL_IME: 'BANK_TRANSFER',
  SIDDHARTHA: 'BANK_TRANSFER',
  SANIMA: 'BANK_TRANSFER',
  PRABHU: 'BANK_TRANSFER',
  MAHALAXMI: 'BANK_TRANSFER',
  GENERIC_BANK: 'BANK_DEPOSIT',
};

/** Canonical parser lives in `./csvParser`; kept as the public alias for existing callers/tests. */
export const parseCsvMatrix = parseCsv;

function parseMoneyCell(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw
    .trim()
    .replace(/^(?:NPR|Rs\.?)\s*/i, '')
    .trim();
  if (!trimmed) return 0;
  const parsed = parseStrictAmount(trimmed, { label: 'Statement cell', allowEmpty: false });
  return parsed.ok ? parsed.value : 0;
}

export function mapCustomParserCandidatesToStatementRows(
  candidates: ParsedBankLineCandidate[],
  fallbackDateAd: string,
  fallbackChannel: BankReconEntry['channel'] = 'BANK_TRANSFER'
): ParsedStatementRow[] {
  const rows: ParsedStatementRow[] = [];
  candidates.forEach((cand, idx) => {
    if (!Number.isFinite(cand.creditAmount) || cand.creditAmount <= 0) return;
    const grossPaisa = toPaisa(cand.creditAmount);
    const feePaisa =
      cand.mdrFee !== undefined && Number.isFinite(cand.mdrFee) && cand.mdrFee > 0
        ? toPaisa(cand.mdrFee)
        : cand.netAmount !== undefined &&
            Number.isFinite(cand.netAmount) &&
            cand.netAmount > 0 &&
            cand.netAmount < cand.creditAmount
          ? grossPaisa - toPaisa(cand.netAmount)
          : 0;
    const safeFeePaisa = feePaisa >= grossPaisa ? 0 : Math.max(0, feePaisa);
    const netPaisa = grossPaisa - safeFeePaisa;
    const channel: BankReconEntry['channel'] =
      cand.channelHint && cand.channelHint !== 'CASH' && cand.channelHint !== 'CARD_POS' && cand.channelHint !== 'CHEQUE'
        ? cand.channelHint
        : fallbackChannel;

    rows.push({
      rowIndex: idx + 1,
      dateAd: normalizeDateAd(cand.dateAd, fallbackDateAd),
      referenceId: cand.referenceId.trim() || `PLUG-${idx + 1}`,
      description: cand.description.trim(),
      grossAmount: fromPaisa(grossPaisa),
      mdrFee: fromPaisa(safeFeePaisa),
      netAmount: fromPaisa(netPaisa),
      direction: 'CREDIT',
      channel,
    });
  });
  return rows;
}

function normalizeDateAd(raw: string | undefined, fallbackDateAd: string): string {
  if (!raw) return fallbackDateAd;
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso && iso[1] && iso[2] && iso[3]) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (slash && slash[1] && slash[2] && slash[3]) {
    return `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`;
  }
  return fallbackDateAd;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().trim());
  for (const cand of candidates) {
    if (!cand) continue;
    const exact = lower.indexOf(cand.toLowerCase().trim());
    if (exact !== -1) return exact;
  }
  for (const cand of candidates) {
    if (!cand) continue;
    const partial = lower.findIndex((h) => h.includes(cand.toLowerCase().trim()));
    if (partial !== -1) return partial;
  }
  return -1;
}

export function autoDetectBankCsvConfig(csvText: string): DetectedBankCsvConfig {
  const matrix = parseCsvMatrix(csvText);
  const headers = matrix[0] ?? [];
  const lowerJoined = `${headers.join(' ')} ${(matrix.slice(1, 5).flat().join(' '))}`.toLowerCase();

  let preset: StatementPreset = 'GENERIC_BANK';
  if (lowerJoined.includes('prn') || lowerJoined.includes('fonepay')) preset = 'FONEPAY';
  else if (lowerJoined.includes('esewa') || lowerJoined.includes('transaction code')) preset = 'ESEWA';
  else if (lowerJoined.includes('pidx') || lowerJoined.includes('khalti')) preset = 'KHALTI';
  else if (lowerJoined.includes('ime pay') || lowerJoined.includes('imepay')) preset = 'IME_PAY';
  else if (lowerJoined.includes('connectips') || lowerJoined.includes('cips')) preset = 'CONNECTIPS';
  else if (lowerJoined.includes('nabil')) preset = 'NABIL';
  else if (lowerJoined.includes('nic asia') || lowerJoined.includes('nicasia')) preset = 'NIC_ASIA';
  else if (lowerJoined.includes('global ime') || lowerJoined.includes('gibl')) preset = 'GLOBAL_IME';
  else if (lowerJoined.includes('siddhartha')) preset = 'SIDDHARTHA';
  else if (lowerJoined.includes('sanima')) preset = 'SANIMA';
  else if (lowerJoined.includes('prabhu')) preset = 'PRABHU';
  else if (lowerJoined.includes('mahalaxmi')) preset = 'MAHALAXMI';

  const pickHeader = (cands: string[]) => {
    const idx = findColumnIndex(headers, cands);
    return idx >= 0 ? (headers[idx] ?? '') : '';
  };

  return {
    preset,
    headers,
    mapping: {
      dateColumn: pickHeader(['date', 'txn date', 'tran date', 'transaction date', 'value date', 'posted date']),
      referenceColumn: pickHeader([
        'prn', 'pidx', 'trace id', 'txn id', 'tran id', 'ref id', 'merchant ref',
        'reference', 'ref', 'cheque/ref', 'rrn', 'idx', 'id',
      ]),
      descriptionColumn: pickHeader([
        'description', 'particulars', 'particular', 'remarks', 'narration', 'merchant', 'details', 'note',
      ]),
      creditColumn: pickHeader([
        'gross', 'gross amount', 'credit amount', 'deposit amt', 'deposit', 'credit', 'cr', 'txn amount', 'bill amount', 'amount',
      ]),
      debitColumn: pickHeader(['debit', 'debit amount', 'withdrawal', 'dr', 'paid']),
      mdrColumn: pickHeader(['mdr', 'fee', 'commission', 'charge', 'service charge']),
      netColumn: pickHeader(['net', 'net amount', 'settled', 'credited']),
    },
  };
}

export function parseBankStatementCsv(
  csvText: string,
  preset: StatementPreset,
  fallbackDateAd: string,
  options?: {
    columnMapping?: ColumnMappingOverride;
    includeDebits?: boolean;
  }
): { rows: ParsedStatementRow[]; headers: string[]; error?: string } {
  if (new TextEncoder().encode(csvText).byteLength > IMPORT_LIMITS.MAX_CSV_BYTES) {
    return { rows: [], headers: [], error: 'Statement CSV exceeds the 2 MB limit. Split it into monthly files.' };
  }
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { rows: [], headers: [], error: 'Statement CSV must include a header row and at least one transaction row.' };
  }
  if (matrix.length - 1 > IMPORT_LIMITS.MAX_CSV_ROWS) {
    return { rows: [], headers: [], error: `Statement CSV has too many rows (max ${IMPORT_LIMITS.MAX_CSV_ROWS}).` };
  }

  const headers = matrix[0] ?? [];
  const map = options?.columnMapping;

  const resolveIdx = (explicit: string | undefined, defaults: string[]) =>
    explicit?.trim() ? findColumnIndex(headers, [explicit.trim(), ...defaults]) : findColumnIndex(headers, defaults);

  const dateIdx = resolveIdx(map?.dateColumn, [
    'date', 'txn date', 'tran date', 'transaction date', 'value date', 'posted date',
  ]);
  const refIdx = resolveIdx(map?.referenceColumn, [
    'prn', 'pidx', 'trace id', 'txn id', 'tran id', 'ref id', 'merchant ref',
    'reference', 'ref', 'cheque/ref', 'rrn', 'idx', 'id',
  ]);
  const descIdx = resolveIdx(map?.descriptionColumn, [
    'description', 'particulars', 'particular', 'remarks', 'narration', 'merchant', 'details', 'note',
  ]);
  const grossIdx = resolveIdx(map?.creditColumn, [
    'gross', 'gross amount', 'credit amount', 'deposit amt', 'deposit', 'credit', 'cr', 'txn amount', 'bill amount', 'amount',
  ]);
  const debitIdx = resolveIdx(map?.debitColumn, ['debit', 'debit amount', 'withdrawal', 'dr', 'paid']);
  const feeIdx = resolveIdx(map?.mdrColumn, ['mdr', 'fee', 'commission', 'charge', 'service charge']);
  const netIdx = resolveIdx(map?.netColumn, ['net', 'net amount', 'settled', 'credited']);

  if (grossIdx === -1 && netIdx === -1 && (!options?.includeDebits || debitIdx === -1)) {
    return {
      rows: [],
      headers,
      error:
        'Could not detect an Amount / Credit / Deposit / Net column. Expected headers like Date, Reference/PRN, Description, Gross/Credit, MDR, Net.',
    };
  }

  const channel = PRESET_CHANNELS[preset];
  const rows: ParsedStatementRow[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const cols = matrix[i] ?? [];
    const grossRaw = grossIdx !== -1 ? parseMoneyCell(cols[grossIdx]) : 0;
    const netRaw = netIdx !== -1 ? parseMoneyCell(cols[netIdx]) : 0;
    const feeRaw = feeIdx !== -1 ? Math.max(0, parseMoneyCell(cols[feeIdx])) : 0;
    const debitRaw = debitIdx !== -1 ? Math.max(0, parseMoneyCell(cols[debitIdx])) : 0;

    const gross = grossRaw > 0 ? grossRaw : netRaw > 0 ? roundPaisa(netRaw + feeRaw) : 0;
    const dateAd = normalizeDateAd(dateIdx !== -1 ? cols[dateIdx] : undefined, fallbackDateAd);
    const refRaw = refIdx !== -1 ? cols[refIdx] || '' : '';
    const referenceId = refRaw.trim() || `${preset}-${dateAd.replace(/-/g, '')}-${i}`;
    const description = descIdx !== -1 ? cols[descIdx] || '' : '';

    if (gross > 0) {
      const mdrFee = feeRaw > 0 ? feeRaw : netRaw > 0 && gross > netRaw ? roundPaisa(gross - netRaw) : 0;
      const netAmount = netRaw > 0 ? netRaw : roundPaisa(Math.max(0, gross - mdrFee));
      rows.push({
        rowIndex: i,
        dateAd,
        referenceId,
        description,
        grossAmount: gross,
        mdrFee: mdrFee >= gross ? 0 : mdrFee,
        netAmount,
        direction: 'CREDIT',
        channel,
      });
    } else if (options?.includeDebits && debitRaw > 0) {
      rows.push({
        rowIndex: i,
        dateAd,
        referenceId,
        description,
        grossAmount: debitRaw,
        mdrFee: 0,
        netAmount: debitRaw,
        debitAmount: debitRaw,
        direction: 'DEBIT',
        channel,
      });
    }
  }

  if (rows.length === 0) {
    return { rows: [], headers, error: 'No matching settlement rows found in the uploaded CSV.' };
  }

  return { rows, headers };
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
    .filter((inv) => {
      if (inv.status === 'REVERSED') return false;
      if (inv.paymentMode === 'BANK_QR' || inv.paymentMode === 'UDHARO_CREDIT') return true;
      return inv.paymentMode === 'SPLIT' && (inv.splitBreakdown?.bankQr ?? 0) > 0;
    })
    .map((inv) => ({
      docNo: inv.billNo,
      dateAd: inv.dateAd,
      total:
        inv.paymentMode === 'SPLIT'
          ? roundPaisa(inv.splitBreakdown?.bankQr ?? 0)
          : inv.totalAmount,
      customerName: inv.customerName.toLowerCase(),
      paymentMode: inv.paymentMode,
      paymentReferenceId: inv.paymentReferenceId?.trim().toLowerCase() ?? '',
      paymentVerificationStatus: inv.paymentVerificationStatus,
    }));

  const partyBalances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes,
    state.pdcCheques ?? [],
    state.advances ?? []
  ).filter((b) => b.receivableBalance > 0.01);

  const bankJournals = state.journalEntries
    .filter((je) => je.lines.some((l) => l.accountCode === '1020' || l.accountCode === '1025'))
    .map((je) => {
      const bankDebit = roundPaisa(
        je.lines
          .filter((l) => l.accountCode === '1020' || l.accountCode === '1025')
          .reduce((s, l) => s + l.debit, 0)
      );
      const bankCredit = roundPaisa(
        je.lines
          .filter((l) => l.accountCode === '1020' || l.accountCode === '1025')
          .reduce((s, l) => s + l.credit, 0)
      );
      return {
        voucherNo: je.voucherNo,
        dateAd: je.dateAd,
        narration: je.narration.toLowerCase(),
        referenceNo: je.referenceNo?.trim().toLowerCase() ?? '',
        sourceId: je.sourceId.trim().toLowerCase(),
        bankDebit,
        bankCredit,
      };
    });

  return rows.map((row) => {
    const rowRefLower = row.referenceId.trim().toLowerCase();
    const dupKey = `${row.channel}:${rowRefLower}`;
    if (existingRefs.has(dupKey) || existingRefs.has(rowRefLower)) {
      return {
        row,
        status: 'DUPLICATE',
        matchTargetType: 'NONE',
        confidence: 100,
        suggestedMdrFee: row.mdrFee,
        reason: 'Reference already reconciled',
      };
    }

    const haystack = `${row.referenceId} ${row.description}`.toLowerCase();

    // If debit row, attempt Journal credit match on 1020/1025
    if (row.direction === 'DEBIT') {
      let bestJe: { voucherNo: string; amount: number; score: number; reason: string } | null = null;
      for (const je of bankJournals) {
        if (je.bankCredit <= 0) continue;
        let score = 0;
        const reasons: string[] = [];
        if (Math.abs(je.bankCredit - row.grossAmount) <= 0.05) {
          score += 50;
          reasons.push('Exact withdrawal amount');
        }
        const days = dayDiff(je.dateAd, row.dateAd);
        if (days <= 3) {
          score += days === 0 ? 20 : 12;
          reasons.push(days === 0 ? 'Same day' : `Within ${days}d`);
        }
        if (je.voucherNo && haystack.includes(je.voucherNo.toLowerCase())) {
          score += 30;
          reasons.push('Voucher ref');
        }
        if (score > (bestJe?.score ?? 0)) {
          bestJe = { voucherNo: je.voucherNo, amount: je.bankCredit, score, reason: reasons.join(' · ') };
        }
      }
      if (bestJe && bestJe.score >= 55) {
        return {
          row,
          status: bestJe.score >= 70 ? 'AUTO_MATCHED' : 'REVIEW',
          matchTargetType: 'JOURNAL_ENTRY',
          confidence: Math.min(100, bestJe.score),
          matchedDocNo: bestJe.voucherNo,
          matchedDocTotal: bestJe.amount,
          matchedJournalVoucherNo: bestJe.voucherNo,
          suggestedMdrFee: 0,
          reason: `Bank withdrawal matched GL entry (${bestJe.reason})`,
        };
      }
      return {
        row,
        status: 'UNMATCHED',
        matchTargetType: 'NONE',
        confidence: bestJe?.score ?? 0,
        suggestedMdrFee: 0,
        reason: 'Bank debit/withdrawal — review before posting',
      };
    }

    // Candidate 1: Invoice matching
    let bestInv: {
      doc: (typeof candidateDocs)[number];
      score: number;
      reason: string;
      fee: number;
      prnExact: boolean;
    } | null = null;

    for (const doc of candidateDocs) {
      let score = 0;
      let prnExact = false;
      const reasons: string[] = [];

      if (
        doc.paymentReferenceId &&
        doc.paymentReferenceId.length >= 4 &&
        (rowRefLower === doc.paymentReferenceId || haystack.includes(doc.paymentReferenceId))
      ) {
        score += 60;
        prnExact = true;
        reasons.push('PRN/Txn ID exact match');
      }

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
      } else if (row.grossAmount > 0 && row.grossAmount < doc.total && dayDiff(doc.dateAd, row.dateAd) <= 3) {
        score += 22;
        reasons.push('Partial amount within ±3 days');
      }

      const days = dayDiff(doc.dateAd, row.dateAd);
      if (days === 0) {
        score += 15;
        if (reasons.length > 0 && !prnExact) reasons.push('Same day');
      } else if (days <= 3) {
        score += 10;
        if (reasons.length > 0 && !prnExact) reasons.push(`Within ${days}d`);
      } else if (days <= 7) {
        score += 4;
      }

      if (doc.customerName.length > 3 && haystack.includes(doc.customerName)) {
        score += 10;
        reasons.push('Party name');
      }

      if (score > (bestInv?.score ?? 0)) {
        bestInv = {
          doc,
          score: Math.min(100, score),
          reason: reasons.join(' · '),
          fee: suggestedFee,
          prnExact,
        };
      }
    }

    // Candidate 2: Customer Udharo Receivable Balance match
    let bestUdharo: {
      partyId: string;
      partyName: string;
      receivable: number;
      score: number;
      reason: string;
    } | null = null;

    for (const pb of partyBalances) {
      let score = 0;
      const reasons: string[] = [];
      const pName = pb.party.name.trim().toLowerCase();
      const pPhone = pb.party.phone.replace(/\D+/g, '');
      const pPan = pb.party.panVatNo.trim().toLowerCase();

      if (pName.length >= 3 && haystack.includes(pName)) {
        score += 48;
        reasons.push('Customer name in statement');
      }
      if (pPhone.length >= 7 && haystack.includes(pPhone.slice(-7))) {
        score += 36;
        reasons.push('Phone ref');
      }
      if (pPan.length >= 5 && haystack.includes(pPan)) {
        score += 36;
        reasons.push('PAN ref');
      }
      const amtDiff = Math.abs(pb.receivableBalance - row.grossAmount);
      if (amtDiff <= 0.05) {
        score += 42;
        reasons.push('Exact Udharo balance');
      } else if (row.grossAmount > 0 && row.grossAmount < pb.receivableBalance && score >= 36) {
        score += 22;
        reasons.push('Partial Udharo settlement');
      }

      if (score > (bestUdharo?.score ?? 0)) {
        bestUdharo = {
          partyId: pb.party.id,
          partyName: pb.party.name,
          receivable: pb.receivableBalance,
          score: Math.min(100, score),
          reason: reasons.join(' · '),
        };
      }
    }

    // Candidate 3: Existing Posted Bank/QR Journal Entry (1020 / 1025)
    let bestJournal: {
      voucherNo: string;
      amount: number;
      score: number;
      reason: string;
    } | null = null;

    for (const je of bankJournals) {
      if (je.bankDebit <= 0) continue;
      let score = 0;
      const reasons: string[] = [];

      if (je.voucherNo && haystack.includes(je.voucherNo.toLowerCase())) {
        score += 48;
        reasons.push('Voucher No match');
      }
      if (je.referenceNo.length >= 4 && (rowRefLower === je.referenceNo || haystack.includes(je.referenceNo))) {
        score += 55;
        reasons.push('Journal ref match');
      }
      if (Math.abs(je.bankDebit - row.grossAmount) <= 0.05 || Math.abs(je.bankDebit - row.netAmount) <= 0.05) {
        score += 40;
        reasons.push('Exact GL amount');
      }
      const days = dayDiff(je.dateAd, row.dateAd);
      if (days === 0) {
        score += 18;
        reasons.push('Same day');
      } else if (days <= 3) {
        score += 10;
        reasons.push(`Within ${days}d`);
      }

      if (score > (bestJournal?.score ?? 0)) {
        bestJournal = {
          voucherNo: je.voucherNo,
          amount: je.bankDebit,
          score: Math.min(100, score),
          reason: reasons.join(' · '),
        };
      }
    }

    // Pick strongest candidate across Invoice > Udharo > Journal
    if (bestInv && (bestInv.prnExact || bestInv.score >= 70)) {
      return {
        row,
        status: 'AUTO_MATCHED',
        matchTargetType: 'INVOICE',
        confidence: bestInv.score,
        matchedDocNo: bestInv.doc.docNo,
        matchedDocTotal: bestInv.doc.total,
        suggestedMdrFee: bestInv.fee,
        prnExactMatch: bestInv.prnExact,
        reason: bestInv.reason || 'Matched invoice by PRN, amount & date',
      };
    }

    if (bestUdharo && bestUdharo.score >= 70) {
      return {
        row,
        status: 'AUTO_MATCHED',
        matchTargetType: 'UDHARO_PARTY',
        confidence: bestUdharo.score,
        matchedDocNo: bestUdharo.partyName,
        matchedDocTotal: bestUdharo.receivable,
        matchedPartyId: bestUdharo.partyId,
        matchedPartyName: bestUdharo.partyName,
        suggestedMdrFee: row.mdrFee,
        reason: `Udharo party match (${bestUdharo.reason})`,
      };
    }

    if (bestJournal && bestJournal.score >= 70) {
      return {
        row,
        status: 'AUTO_MATCHED',
        matchTargetType: 'JOURNAL_ENTRY',
        confidence: bestJournal.score,
        matchedDocNo: bestJournal.voucherNo,
        matchedDocTotal: bestJournal.amount,
        matchedJournalVoucherNo: bestJournal.voucherNo,
        suggestedMdrFee: row.mdrFee,
        reason: `GL Journal match (${bestJournal.reason})`,
      };
    }

    if (bestInv && bestInv.score >= 55) {
      return {
        row,
        status: 'REVIEW',
        matchTargetType: 'INVOICE',
        confidence: bestInv.score,
        matchedDocNo: bestInv.doc.docNo,
        matchedDocTotal: bestInv.doc.total,
        suggestedMdrFee: bestInv.fee,
        reason: bestInv.reason || 'Matched by amount & date',
      };
    }

    if (bestUdharo && bestUdharo.score >= 48) {
      return {
        row,
        status: bestUdharo.score >= 58 ? 'REVIEW' : 'SUGGESTED',
        matchTargetType: 'UDHARO_PARTY',
        confidence: bestUdharo.score,
        matchedDocNo: bestUdharo.partyName,
        matchedDocTotal: bestUdharo.receivable,
        matchedPartyId: bestUdharo.partyId,
        matchedPartyName: bestUdharo.partyName,
        suggestedMdrFee: row.mdrFee,
        reason: `Udharo party candidate (${bestUdharo.reason})`,
      };
    }

    if (bestJournal && bestJournal.score >= 50) {
      return {
        row,
        status: bestJournal.score >= 58 ? 'REVIEW' : 'SUGGESTED',
        matchTargetType: 'JOURNAL_ENTRY',
        confidence: bestJournal.score,
        matchedDocNo: bestJournal.voucherNo,
        matchedDocTotal: bestJournal.amount,
        matchedJournalVoucherNo: bestJournal.voucherNo,
        suggestedMdrFee: row.mdrFee,
        reason: `Journal entry candidate (${bestJournal.reason})`,
      };
    }

    if (bestInv && bestInv.score >= 30 && dayDiff(bestInv.doc.dateAd, row.dateAd) <= 3) {
      return {
        row,
        status: 'SUGGESTED',
        matchTargetType: 'INVOICE',
        confidence: bestInv.score,
        matchedDocNo: bestInv.doc.docNo,
        matchedDocTotal: bestInv.doc.total,
        suggestedMdrFee: bestInv.fee,
        reason: bestInv.reason || 'Partial match suggestion (±3 days)',
      };
    }

    return {
      row,
      status: 'UNMATCHED',
      matchTargetType: 'NONE',
      confidence: Math.max(bestInv?.score ?? 0, bestUdharo?.score ?? 0, bestJournal?.score ?? 0),
      suggestedMdrFee: row.mdrFee,
      reason: 'No matching invoice, party receivable, or GL entry found — can post standalone',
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
    matchTargetType?: ReconMatchTargetType;
    matchedPartyId?: string;
    matchedJournalVoucherNo?: string;
  }>,
  timestampIso?: string
): {
  state: KoshLedgerState;
  postedCount: number;
  skippedCount: number;
  verifiedInvoiceCount: number;
  autoSettledUdharoCount: number;
  errors: string[];
} {
  let working = state;
  let postedCount = 0;
  let skippedCount = 0;
  let verifiedInvoiceCount = 0;
  let autoSettledUdharoCount = 0;
  const errors: string[] = [];
  const nextRefs = new Set(state.importedBankRefs ?? []);
  const matchedBillNos = new Set<string>();
  const matchedRefIds = new Map<string, string>();

  const mapReconChannelToPaymentChannel = (ch: BankReconEntry['channel']): PaymentChannel => {
    if (ch === 'BANK_DEPOSIT') return 'BANK_TRANSFER';
    return ch;
  };

  for (const item of items) {
    try {
      const cleanRef = item.referenceId.trim();

      // If matched to an already-posted Journal Entry, record recon without posting duplicate GL 1020 debit
      if (item.matchTargetType === 'JOURNAL_ENTRY' && item.matchedJournalVoucherNo) {
        const res = recordBankRecon(working, {
          dateAd: item.dateAd,
          channel: item.channel,
          referenceId: item.referenceId,
          grossSettlement: item.grossSettlement,
          mdrFee: item.mdrFee,
          linkedDocNo: item.matchedJournalVoucherNo,
          settleFromClearingAccount: false,
          timestampIso,
        });
        working = res.state;
        // Tag recon entry's matchedVoucherNo to the existing GL voucher if no MDR fee voucher was needed
        if (working.bankReconEntries[0] && !working.bankReconEntries[0].matchedVoucherNo) {
          working = {
            ...working,
            bankReconEntries: [
              { ...working.bankReconEntries[0], matchedVoucherNo: item.matchedJournalVoucherNo },
              ...working.bankReconEntries.slice(1),
            ],
          };
        }
        nextRefs.add(cleanRef.toLowerCase());
        if (cleanRef) matchedRefIds.set(cleanRef.toLowerCase(), cleanRef);
        postedCount += 1;
        continue;
      }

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
      nextRefs.add(cleanRef.toLowerCase());

      const alreadySettledWithRef = working.udharoSettlements.some(
        (s) => s.referenceId && s.referenceId.trim().toLowerCase() === cleanRef.toLowerCase()
      );

      // Case A: Direct Udharo Party match -> automatically post RECEIPT_FROM_CUSTOMER
      if (item.matchTargetType === 'UDHARO_PARTY' && item.matchedPartyId && !alreadySettledWithRef) {
        const settled = settleUdharo(working, {
          dateAd: item.dateAd,
          partyId: item.matchedPartyId,
          direction: 'RECEIPT_FROM_CUSTOMER',
          amount: item.grossSettlement,
          method: 'BANK_QR',
          paymentChannel: mapReconChannelToPaymentChannel(item.channel),
          referenceId: cleanRef,
          referenceNote: `Auto-settled Udharo balance from ${item.channel} CSV (${cleanRef})`,
          timestampIso,
        });
        working = settled.state;
        autoSettledUdharoCount += 1;
      } else if (item.linkedDocNo?.trim()) {
        // Case B: Matched an Invoice (including UDHARO_CREDIT)
        const linkedNo = item.linkedDocNo.trim().toUpperCase();
        matchedBillNos.add(linkedNo);

        const linkedInv = working.invoices.find(
          (inv) =>
            inv.status !== 'REVERSED' &&
            inv.billNo.toUpperCase() === linkedNo &&
            inv.paymentMode === 'UDHARO_CREDIT'
        );
        if (linkedInv && !alreadySettledWithRef) {
          const settled = settleUdharo(working, {
            dateAd: item.dateAd,
            partyId: linkedInv.partyId,
            direction: 'RECEIPT_FROM_CUSTOMER',
            amount: item.grossSettlement,
            method: 'BANK_QR',
            paymentChannel: mapReconChannelToPaymentChannel(item.channel),
            referenceId: cleanRef,
            referenceNote: `Auto-settled from ${item.channel} CSV match for ${linkedInv.billNo}`,
            timestampIso,
          });
          working = settled.state;
          autoSettledUdharoCount += 1;
        }
      }

      if (cleanRef) {
        matchedRefIds.set(cleanRef.toLowerCase(), cleanRef);
      }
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

  const verifiedBills: string[] = [];
  const updatedInvoices = working.invoices.map((inv) => {
    if (inv.status === 'REVERSED') return inv;
    if (inv.paymentVerificationStatus === 'STATEMENT_MATCHED' || inv.paymentVerificationStatus === 'VERIFIED_BRIDGE') {
      return inv;
    }
    const billHit = matchedBillNos.has(inv.billNo.toUpperCase());
    const prnLower = inv.paymentReferenceId?.trim().toLowerCase() ?? '';
    const prnHit = Boolean(prnLower && matchedRefIds.has(prnLower));
    if (billHit || prnHit) {
      verifiedBills.push(inv.billNo);
      return {
        ...inv,
        paymentVerificationStatus: 'STATEMENT_MATCHED' as const,
      };
    }
    return inv;
  });

  if (verifiedBills.length > 0) {
    verifiedInvoiceCount = verifiedBills.length;
    const nowIso = timestampIso ?? new Date().toISOString();
    const dateBs = adToBs(resolveActiveDateAd(working.company.activeDateAd)).formatted;
    working = {
      ...working,
      invoices: updatedInvoices,
      auditLogs: appendAuditLog(working.auditLogs, {
        timestampIso: nowIso,
        dateBs,
        action: 'BANK_RECON',
        entityType: 'TAX_INVOICE',
        entityRef: verifiedBills.slice(0, 3).join(', '),
        actor: working.company.operatorName,
        summary: `Verified ${verifiedBills.length} invoice(s) as STATEMENT_MATCHED via bank/wallet CSV${autoSettledUdharoCount > 0 ? ` (auto-settled ${autoSettledUdharoCount} Udharo receipt(s))` : ''}`,
        payloadSnapshot: JSON.stringify({ verifiedBills, autoSettledUdharoCount }),
      }),
    };
  }

  return {
    state: {
      ...working,
      importedBankRefs: Array.from(nextRefs),
    },
    postedCount,
    skippedCount,
    verifiedInvoiceCount,
    autoSettledUdharoCount,
    errors,
  };
}

