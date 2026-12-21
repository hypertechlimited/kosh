import { safeJsonParse } from '../security';
import type { CustomBankParserSpec, ParsedBankLineCandidate } from './types';

const MAX_SPEC_BYTES = 128 * 1024;
const WORKER_TIMEOUT_MS = 2000;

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
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Plug manifest must be a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{2,48}$/.test(obj.id) ||
    typeof obj.name !== 'string' ||
    !obj.name.trim() ||
    obj.slot !== 'BANK_PARSER' ||
    typeof obj.dateColumn !== 'string' ||
    typeof obj.referenceColumn !== 'string' ||
    typeof obj.creditColumn !== 'string'
  ) {
    return {
      valid: false,
      error:
        'Invalid custom BANK_PARSER manifest: requires kebab-case id, name, slot="BANK_PARSER", dateColumn, referenceColumn, and creditColumn.',
    };
  }
  const caps = Array.isArray(obj.capabilities) ? obj.capabilities : [];
  if (caps.length !== 1 || caps[0] !== 'parse:bank-statement') {
    return {
      valid: false,
      error: 'Sandboxed custom CSV parser may only request ["parse:bank-statement"] capability.',
    };
  }

  return {
    valid: true,
    spec: {
      id: obj.id,
      name: obj.name.trim(),
      version: typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '1.0.0',
      slot: 'BANK_PARSER',
      capabilities: ['parse:bank-statement'],
      delimiter: obj.delimiter === ';' ? ';' : ',',
      dateColumn: obj.dateColumn.trim(),
      referenceColumn: obj.referenceColumn.trim(),
      descriptionColumn: typeof obj.descriptionColumn === 'string' ? obj.descriptionColumn.trim() : undefined,
      creditColumn: obj.creditColumn.trim(),
      debitColumn: typeof obj.debitColumn === 'string' ? obj.debitColumn.trim() : undefined,
      defaultChannel:
        typeof obj.defaultChannel === 'string' &&
        ['CASH', 'FONEPAY_QR', 'ESEWA', 'KHALTI', 'IME_PAY', 'CONNECTIPS', 'CARD_POS', 'BANK_TRANSFER', 'CHEQUE'].includes(obj.defaultChannel)
          ? (obj.defaultChannel as CustomBankParserSpec['defaultChannel'])
          : 'BANK_TRANSFER',
    },
  };
}

/** Pure deterministic declarative CSV evaluator (zero eval / zero dynamic code). */
export function evaluateBankParserSpecSync(
  spec: CustomBankParserSpec,
  csvText: string
): ParsedBankLineCandidate[] {
  const delim = spec.delimiter ?? ',';
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const split = (line: string) => line.split(delim).map((c) => c.replace(/^"|"$/g, '').trim());
  const headers = split(lines[0]).map((h) => h.toLowerCase());
  const dIdx = headers.indexOf(spec.dateColumn.toLowerCase());
  const rIdx = headers.indexOf(spec.referenceColumn.toLowerCase());
  const cIdx = headers.indexOf(spec.creditColumn.toLowerCase());
  const descIdx = spec.descriptionColumn ? headers.indexOf(spec.descriptionColumn.toLowerCase()) : -1;
  const debIdx = spec.debitColumn ? headers.indexOf(spec.debitColumn.toLowerCase()) : -1;

  if (dIdx === -1 || rIdx === -1 || cIdx === -1) return [];

  const rows: ParsedBankLineCandidate[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = split(lines[i]);
    const credit = Number((cols[cIdx] ?? '').replace(/,/g, '')) || 0;
    const debit = debIdx !== -1 ? Number((cols[debIdx] ?? '').replace(/,/g, '')) || 0 : 0;
    if (credit <= 0 && debit <= 0) continue;
    rows.push({
      dateAd: (cols[dIdx] ?? '').slice(0, 10),
      referenceId: cols[rIdx] || `ROW-${i}`,
      description: descIdx !== -1 && cols[descIdx] ? cols[descIdx] : spec.name,
      creditAmount: Math.round(credit * 100) / 100,
      debitAmount: Math.round(debit * 100) / 100,
      channelHint: spec.defaultChannel,
    });
  }
  return rows;
}

/**
 * Executes a declarative bank CSV plug inside an isolated browser Web Worker
 * when Worker + Blob are available (no DOM, no IndexedDB, timeout-guarded),
 * falling back to pure deterministic evaluation in non-Worker runtimes.
 */
export async function runSandboxedBankParserSpec(
  spec: CustomBankParserSpec,
  csvText: string
): Promise<{ rows: ParsedBankLineCandidate[]; executedInWorker: boolean }> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    return { rows: evaluateBankParserSpecSync(spec, csvText), executedInWorker: false };
  }

  const workerSource = `
    self.onmessage = function(ev) {
      try {
        const { spec, csvText } = ev.data;
        const delim = spec.delimiter === ';' ? ';' : ',';
        const lines = String(csvText || '').split(/\\r?\\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length < 2) { self.postMessage({ ok: true, rows: [] }); return; }
        const split = (line) => line.split(delim).map(c => c.replace(/^"|"$/g, '').trim());
        const headers = split(lines[0]).map(h => h.toLowerCase());
        const dIdx = headers.indexOf(spec.dateColumn.toLowerCase());
        const rIdx = headers.indexOf(spec.referenceColumn.toLowerCase());
        const cIdx = headers.indexOf(spec.creditColumn.toLowerCase());
        const descIdx = spec.descriptionColumn ? headers.indexOf(spec.descriptionColumn.toLowerCase()) : -1;
        const debIdx = spec.debitColumn ? headers.indexOf(spec.debitColumn.toLowerCase()) : -1;
        if (dIdx === -1 || rIdx === -1 || cIdx === -1) { self.postMessage({ ok: true, rows: [] }); return; }
        const rows = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = split(lines[i]);
          const credit = Number((cols[cIdx] || '').replace(/,/g, '')) || 0;
          const debit = debIdx !== -1 ? Number((cols[debIdx] || '').replace(/,/g, '')) || 0 : 0;
          if (credit <= 0 && debit <= 0) continue;
          rows.push({
            dateAd: (cols[dIdx] || '').slice(0, 10),
            referenceId: cols[rIdx] || ('ROW-' + i),
            description: descIdx !== -1 && cols[descIdx] ? cols[descIdx] : spec.name,
            creditAmount: Math.round(credit * 100) / 100,
            debitAmount: Math.round(debit * 100) / 100,
            channelHint: spec.defaultChannel
          });
        }
        self.postMessage({ ok: true, rows });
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
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve({ rows: evaluateBankParserSpecSync(spec, csvText), executedInWorker: false });
      }
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = (ev) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      const data = ev.data as { ok?: boolean; rows?: ParsedBankLineCandidate[] };
      if (data?.ok && Array.isArray(data.rows)) {
        resolve({ rows: data.rows, executedInWorker: true });
      } else {
        resolve({ rows: evaluateBankParserSpecSync(spec, csvText), executedInWorker: false });
      }
    };

    worker.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve({ rows: evaluateBankParserSpecSync(spec, csvText), executedInWorker: false });
    };

    worker.postMessage({ spec, csvText });
  });
}
