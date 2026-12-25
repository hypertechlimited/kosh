import { IMPORT_LIMITS, safeJsonParse } from '../security';
import type { CustomBankParserSpec, ParsedBankLineCandidate } from './types';

const MAX_SPEC_BYTES = 128 * 1024;
const WORKER_TIMEOUT_MS = 2000;

const ALLOWED_CHANNELS = [
  'CASH',
  'FONEPAY_QR',
  'ESEWA',
  'KHALTI',
  'IME_PAY',
  'CONNECTIPS',
  'CARD_POS',
  'BANK_TRANSFER',
  'CHEQUE',
] as const;

export interface ParsedBankCsvResult {
  rows: ParsedBankLineCandidate[];
  rejectedCount: number;
  error?: string;
}

function cleanColumnName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return undefined;
  return trimmed;
}

export function validateCustomBankParserSpec(rawJson: string): {
  valid: boolean;
  spec?: CustomBankParserSpec;
  error?: string;
} {
  if (!rawJson.trim()) {
    return { valid: false, error: 'Custom plug manifest JSON is empty.' };
  }
  if (rawJson.length > MAX_SPEC_BYTES) {
    return { valid: false, error: 'Custom plug JSON exceeds 128 KB size limit.' };
  }
  let parsed: unknown;
  try {
    parsed = safeJsonParse(rawJson, MAX_SPEC_BYTES);
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Malformed JSON.',
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, error: 'Plug manifest must be a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  const dateColumn = cleanColumnName(obj.dateColumn);
  const referenceColumn = cleanColumnName(obj.referenceColumn);
  const creditColumn = cleanColumnName(obj.creditColumn);
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';

  if (
    typeof obj.id !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{2,48}$/.test(obj.id) ||
    !name ||
    name.length > 80 ||
    obj.slot !== 'BANK_PARSER' ||
    !dateColumn ||
    !referenceColumn ||
    !creditColumn
  ) {
    return {
      valid: false,
      error:
        'Invalid custom BANK_PARSER manifest: requires kebab-case id, name (<=80 chars), slot="BANK_PARSER", dateColumn, referenceColumn, and creditColumn.',
    };
  }
  const caps = Array.isArray(obj.capabilities) ? obj.capabilities : [];
  if (caps.length !== 1 || caps[0] !== 'parse:bank-statement') {
    return {
      valid: false,
      error: 'Sandboxed custom CSV parser may only request ["parse:bank-statement"] capability.',
    };
  }

  const defaultChannel =
    typeof obj.defaultChannel === 'string' &&
    (ALLOWED_CHANNELS as readonly string[]).includes(obj.defaultChannel)
      ? (obj.defaultChannel as CustomBankParserSpec['defaultChannel'])
      : 'BANK_TRANSFER';

  const descriptionColumn = cleanColumnName(obj.descriptionColumn);
  const debitColumn = cleanColumnName(obj.debitColumn);
  const mdrColumn = cleanColumnName(obj.mdrColumn);
  const netColumn = cleanColumnName(obj.netColumn);

  return {
    valid: true,
    spec: {
      id: obj.id,
      name,
      version:
        typeof obj.version === 'string' && obj.version.trim() && obj.version.trim().length <= 24
          ? obj.version.trim()
          : '1.0.0',
      slot: 'BANK_PARSER',
      capabilities: ['parse:bank-statement'],
      delimiter: obj.delimiter === ';' ? ';' : ',',
      dateColumn,
      referenceColumn,
      ...(descriptionColumn ? { descriptionColumn } : {}),
      creditColumn,
      ...(debitColumn ? { debitColumn } : {}),
      ...(mdrColumn ? { mdrColumn } : {}),
      ...(netColumn ? { netColumn } : {}),
      defaultChannel,
    },
  };
}

/**
 * Self-contained, pure, zero-eval RFC-4180 quote-aware CSV parser using integer paisa math.
 * Serialized verbatim into the isolated Blob Web Worker via `.toString()` so Worker and
 * synchronous fallback always execute the exact same logic (zero drift).
 */
export function parseBankCsvCore(
  spec: CustomBankParserSpec,
  csvText: string,
  maxBytes: number,
  maxRows: number
): ParsedBankCsvResult {
  const input = String(csvText || '').replace(/^\uFEFF/, '');
  if (input.length > maxBytes) {
    return {
      rows: [],
      rejectedCount: 0,
      error: 'Statement CSV exceeds maximum allowed size.',
    };
  }

  const delim = spec.delimiter === ';' ? ';' : ',';
  const cleaned = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // RFC-4180 quote-aware matrix parser
  const matrix: string[][] = [];
  let currentRow: string[] = [];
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
    } else if (ch === delim) {
      currentRow.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      currentRow.push(field.trim());
      if (currentRow.some((c) => c.length > 0)) {
        matrix.push(currentRow);
        if (matrix.length - 1 > maxRows) {
          return {
            rows: [],
            rejectedCount: 0,
            error: 'Statement CSV exceeds maximum row limit (' + maxRows + ').',
          };
        }
      }
      currentRow = [];
      field = '';
    } else {
      field += ch;
    }
  }
  currentRow.push(field.trim());
  if (currentRow.some((c) => c.length > 0)) {
    matrix.push(currentRow);
  }

  if (matrix.length < 2) {
    return { rows: [], rejectedCount: 0 };
  }

  // Strict non-negative integer-paisa parser (returns null on malformed / negative / NaN values)
  const parseStrictPaisa = (raw: string | undefined): { ok: boolean; paisa: number } => {
    if (raw === undefined) return { ok: true, paisa: 0 };
    const stripped = String(raw)
      .trim()
      .replace(/^(?:NPR|Rs\.?)\s*/i, '')
      .replace(/,/g, '')
      .trim();
    if (stripped === '') return { ok: true, paisa: 0 };
    if (!/^\d+(?:\.\d{1,2})?$/.test(stripped)) {
      return { ok: false, paisa: 0 };
    }
    const parts = stripped.split('.');
    const rupees = Number(parts[0]);
    const sub = parts[1] ? Number(parts[1].padEnd(2, '0')) : 0;
    if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(sub)) {
      return { ok: false, paisa: 0 };
    }
    const paisa = rupees * 100 + sub;
    if (!Number.isSafeInteger(paisa)) {
      return { ok: false, paisa: 0 };
    }
    return { ok: true, paisa };
  };

  const headers = matrix[0].map((h) => h.toLowerCase());
  const dIdx = headers.indexOf(String(spec.dateColumn).toLowerCase());
  const rIdx = headers.indexOf(String(spec.referenceColumn).toLowerCase());
  const cIdx = headers.indexOf(String(spec.creditColumn).toLowerCase());
  const descIdx = spec.descriptionColumn ? headers.indexOf(String(spec.descriptionColumn).toLowerCase()) : -1;
  const debIdx = spec.debitColumn ? headers.indexOf(String(spec.debitColumn).toLowerCase()) : -1;
  const mdrIdx = spec.mdrColumn ? headers.indexOf(String(spec.mdrColumn).toLowerCase()) : -1;
  const netIdx = spec.netColumn ? headers.indexOf(String(spec.netColumn).toLowerCase()) : -1;

  if (dIdx === -1 || rIdx === -1 || cIdx === -1) {
    return {
      rows: [],
      rejectedCount: 0,
      error: 'Required CSV columns not found (' + spec.dateColumn + ', ' + spec.referenceColumn + ', ' + spec.creditColumn + ').',
    };
  }

  const rows: ParsedBankLineCandidate[] = [];
  let rejectedCount = 0;

  for (let i = 1; i < matrix.length; i += 1) {
    const cols = matrix[i];
    const creditRes = parseStrictPaisa(cols[cIdx]);
    const debitRes = debIdx !== -1 ? parseStrictPaisa(cols[debIdx]) : { ok: true, paisa: 0 };
    const mdrRes = mdrIdx !== -1 ? parseStrictPaisa(cols[mdrIdx]) : { ok: true, paisa: 0 };
    const netRes = netIdx !== -1 ? parseStrictPaisa(cols[netIdx]) : { ok: true, paisa: 0 };

    if (!creditRes.ok || !debitRes.ok || !mdrRes.ok || !netRes.ok) {
      rejectedCount += 1;
      continue;
    }
    if (creditRes.paisa <= 0 && debitRes.paisa <= 0) {
      continue;
    }
    const cleanText = (val: string | undefined, maxLen: number) => {
      const src = String(val || '');
      let out = '';
      for (let k = 0; k < src.length; k += 1) {
        const code = src.charCodeAt(k);
        out += code <= 0x1f || code === 0x7f ? ' ' : src[k];
      }
      return out.trim().slice(0, maxLen);
    };

    const row: ParsedBankLineCandidate = {
      dateAd: cleanText(cols[dIdx], 10),
      referenceId: cleanText(cols[rIdx], 80) || 'ROW-' + i,
      description: descIdx !== -1 && cols[descIdx] ? cleanText(cols[descIdx], 160) : cleanText(spec.name, 80),
      creditAmount: creditRes.paisa / 100,
      debitAmount: debitRes.paisa / 100,
      channelHint: spec.defaultChannel,
    };
    if (mdrIdx !== -1 && mdrRes.paisa > 0 && mdrRes.paisa < creditRes.paisa) {
      row.mdrFee = mdrRes.paisa / 100;
    }
    if (netIdx !== -1 && netRes.paisa > 0) {
      row.netAmount = netRes.paisa / 100;
    }
    rows.push(row);
  }

  return { rows, rejectedCount };
}

/** Pure deterministic declarative CSV evaluator (zero eval / zero dynamic code). */
export function evaluateBankParserSpecSync(
  spec: CustomBankParserSpec,
  csvText: string
): ParsedBankLineCandidate[] {
  return parseBankCsvCore(spec, csvText, IMPORT_LIMITS.MAX_CSV_BYTES, IMPORT_LIMITS.MAX_CSV_ROWS).rows;
}

/**
 * Executes a declarative bank CSV plug inside an isolated browser Web Worker
 * when Worker + Blob are available (no DOM, no IndexedDB, timeout-guarded),
 * falling back to pure deterministic evaluation in non-Worker runtimes.
 */
export async function runSandboxedBankParserSpec(
  spec: CustomBankParserSpec,
  csvText: string
): Promise<{ rows: ParsedBankLineCandidate[]; rejectedCount: number; error?: string; executedInWorker: boolean }> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    const res = parseBankCsvCore(spec, csvText, IMPORT_LIMITS.MAX_CSV_BYTES, IMPORT_LIMITS.MAX_CSV_ROWS);
    return { ...res, executedInWorker: false };
  }

  const workerSource = `
    const parseBankCsvCore = ${parseBankCsvCore.toString()};
    self.onmessage = function(ev) {
      try {
        const { spec, csvText, maxBytes, maxRows } = ev.data;
        const result = parseBankCsvCore(spec, csvText, maxBytes, maxRows);
        self.postMessage({ ok: true, result });
      } catch (err) {
        self.postMessage({ ok: false, error: err && err.message ? err.message : 'Worker failure' });
      }
    };
  `;

  const blob = new Blob([workerSource], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);

  return new Promise((resolve) => {
    let settled = false;
    const worker = new Worker(blobUrl);
    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    };
    const fallback = () => {
      const res = parseBankCsvCore(spec, csvText, IMPORT_LIMITS.MAX_CSV_BYTES, IMPORT_LIMITS.MAX_CSV_ROWS);
      resolve({ ...res, executedInWorker: false });
    };
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        fallback();
      }
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = (ev) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      const data = ev.data as { ok?: boolean; result?: ParsedBankCsvResult; error?: string };
      if (data?.ok && data.result && Array.isArray(data.result.rows)) {
        resolve({ ...data.result, executedInWorker: true });
      } else {
        fallback();
      }
    };

    worker.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      fallback();
    };

    worker.postMessage({
      spec,
      csvText,
      maxBytes: IMPORT_LIMITS.MAX_CSV_BYTES,
      maxRows: IMPORT_LIMITS.MAX_CSV_ROWS,
    });
  });
}
