import { getNepalFiscalYearFromBs, adToBs } from './bikramSambat';
import { postManualJournal } from './fiscalClosingEngine';
import { fromPaisa, roundNpr, toPaisa } from './money';
import { IMPORT_LIMITS } from './security';
import { KoshLedgerState } from './types';

export interface TallyVoucherLine {
  ledger: string;
  isDeemedPositive: boolean;
  amount: number;
}

export interface TallyVoucher {
  vchType: string;
  voucherNo: string;
  dateAd: string;
  party?: string;
  narration?: string;
  lines: TallyVoucherLine[];
}

export interface TallyLedgerBalance {
  ledger: string;
  closingBalance: number;
}

interface XmlToken {
  tag: string;
  attrs: Record<string, string>;
  kind: 'open' | 'close' | 'self';
  text?: string;
}

function tokenizeXml(xml: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  const pattern = /<([^!?>]+(?:\/)?)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    if (match[2] !== undefined) {
      const text = match[2].trim();
      if (text && tokens.length > 0) tokens[tokens.length - 1].text = text;
      continue;
    }
    const raw = match[1].trim();
    const self = raw.endsWith('/');
    const body = self ? raw.slice(0, -1) : raw;
    const kind: XmlToken['kind'] = self ? 'self' : body.startsWith('/') ? 'close' : 'open';
    const namePart = kind === 'close' ? body.slice(1) : body;
    const spaceIdx = namePart.search(/[\s]/);
    const tag = spaceIdx === -1 ? namePart : namePart.slice(0, spaceIdx);
    const attrs: Record<string, string> = {};
    if (spaceIdx !== -1) {
      const attrPattern = /([A-Za-z_][\w.:-]*)\s*=\s*"([^"]*)"/g;
      let attrMatch: RegExpExecArray | null;
      const attrBlob = namePart.slice(spaceIdx + 1);
      while ((attrMatch = attrPattern.exec(attrBlob)) !== null) {
        attrs[attrMatch[1]] = attrMatch[2];
      }
    }
    tokens.push({ tag, attrs, kind });
  }
  return tokens;
}

function parseAmount(raw: string | undefined): number {
  if (!raw) return NaN;
  const cleaned = raw.replace(/[,\s]|(?:Dr\.?$)|(?:Cr\.?$)/gi, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function parseTallyDate(raw: string | undefined): string {
  if (!raw || !/^\d{8}$/.test(raw.trim())) return '';
  const y = raw.slice(0, 4);
  const m = raw.slice(4, 6);
  const d = raw.slice(6, 8);
  return `${y}-${m}-${d}`;
}

function collectUntil(tokens: XmlToken[], start: number, tag: string): { end: number; inner: XmlToken[] } {
  const inner: XmlToken[] = [];
  let depth = 0;
  let i = start;
  for (; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'open' && tok.tag === tag) depth += 1;
    else if (tok.kind === 'close' && tok.tag === tag) {
      depth -= 1;
      if (depth === 0) break;
    }
    if (depth > 0 && !(depth === 1 && tok.kind === 'open' && tok.tag === tag)) inner.push(tok);
  }
  return { end: i, inner };
}

function innerText(tokens: XmlToken[], tag: string): string | undefined {
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].kind === 'open' && tokens[i].tag === tag) {
      return tokens[i].text;
    }
  }
  return undefined;
}

export function parseTallyVouchers(xml: string): TallyVoucher[] {
  if (new TextEncoder().encode(xml).byteLength > IMPORT_LIMITS.MAX_XML_BYTES) {
    throw new Error('Tally XML file exceeds the 5 MB safety limit. Split the export by month or quarter.');
  }
  const tokens = tokenizeXml(xml);
  const vouchers: TallyVoucher[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (vouchers.length >= IMPORT_LIMITS.MAX_TALLY_VOUCHERS) {
      throw new Error(`Tally XML exceeds the maximum of ${IMPORT_LIMITS.MAX_TALLY_VOUCHERS} vouchers per import.`);
    }
    if (!(tokens[i].kind === 'open' && tokens[i].tag.toUpperCase() === 'VOUCHER')) continue;
    const { inner } = collectUntil(tokens, i, 'VOUCHER');
    const lines: TallyVoucherLine[] = [];
    for (let j = 0; j < inner.length; j += 1) {
      const upper = inner[j].tag.toUpperCase();
      if (!(inner[j].kind === 'open' && upper === 'ALLLEDGERENTRIES.LIST')) continue;
      const entry = collectUntil(inner, j, 'ALLLEDGERENTRIES.LIST').inner;
      const ledger = innerText(entry, 'LEDGERNAME');
      const amount = parseAmount(innerText(entry, 'AMOUNT'));
      const deemed = (innerText(entry, 'ISDEEMEDPOSITIVE') ?? '').toLowerCase() === 'yes';
      if (ledger && Number.isFinite(amount)) {
        lines.push({ ledger, isDeemedPositive: deemed, amount: Math.abs(amount) });
      }
    }
    const voucherNo = innerText(inner, 'VOUCHERNUMBER') ?? '';
    if (!voucherNo.trim() || lines.length < 2) continue;
    vouchers.push({
      vchType: tokens[i].attrs.VCHTYPE ?? innerText(inner, 'VOUCHERTYPENAME') ?? 'Journal',
      voucherNo: voucherNo.trim(),
      dateAd: parseTallyDate(innerText(inner, 'DATE')),
      party: innerText(inner, 'PARTYLEDGERNAME') ?? undefined,
      narration: innerText(inner, 'NARRATION') ?? undefined,
      lines,
    });
  }
  return vouchers;
}

export function parseTallyClosingBalances(xml: string): TallyLedgerBalance[] {
  const tokens = tokenizeXml(xml);
  const balances: TallyLedgerBalance[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (!(tokens[i].kind === 'open' && tokens[i].tag.toUpperCase() === 'LEDGER')) continue;
    const name = tokens[i].attrs.NAME;
    const { inner } = collectUntil(tokens, i, 'LEDGER');
    const closing = parseAmount(innerText(inner, 'CLOSINGBALANCE'));
    if (name && Number.isFinite(closing)) {
      balances.push({ ledger: name, closingBalance: closing });
    }
  }
  return balances;
}

export type TallyLedgerMapping = Record<string, string>;

export interface TallyImportPlanVoucher {
  tallyVoucherNo: string;
  dateAd: string;
  narration: string;
  lines: Array<{ accountCode: string; debit: number; credit: number }>;
}

export interface TallyImportPlan {
  ok: boolean;
  refusals: string[];
  vouchers: TallyImportPlanVoucher[];
  mappedLedgers: string[];
  unmappedLedgers: string[];
  unbalancedVouchers: string[];
  duplicateVouchers: string[];
  totalDebit: number;
  totalCredit: number;
}

const ROUND = (n: number) => roundNpr(n);

export function buildTallyImportPlan(
  xml: string,
  mapping: TallyLedgerMapping,
  state: KoshLedgerState,
  options?: { suspenseAccountCode?: string }
): TallyImportPlan {
  const vouchers = parseTallyVouchers(xml);
  const plan: TallyImportPlan = {
    ok: true,
    refusals: [],
    vouchers: [],
    mappedLedgers: [],
    unmappedLedgers: [],
    unbalancedVouchers: [],
    duplicateVouchers: [],
    totalDebit: 0,
    totalCredit: 0,
  };

  const existingTallyRefs = new Set(
    state.journalEntries.map((j) => j.sourceId).filter((s) => s?.startsWith('tally:'))
  );
  const existingVoucherNos = new Set(state.journalEntries.map((j) => j.voucherNo));

  for (const voucher of vouchers) {
    if (existingTallyRefs.has(`tally:${voucher.voucherNo}`)) {
      plan.duplicateVouchers.push(voucher.voucherNo);
      continue;
    }
    if (existingVoucherNos.has(voucher.voucherNo)) {
      plan.duplicateVouchers.push(voucher.voucherNo);
      continue;
    }

    const totalDebit = ROUND(voucher.lines.reduce((s, l) => s + (l.isDeemedPositive ? l.amount : 0), 0));
    const totalCredit = ROUND(voucher.lines.reduce((s, l) => s + (!l.isDeemedPositive ? l.amount : 0), 0));
    if (Math.abs(totalDebit - totalCredit) > 0.01 || totalDebit <= 0) {
      plan.unbalancedVouchers.push(voucher.voucherNo);
      continue;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(voucher.dateAd)) {
      plan.refusals.push(`${voucher.voucherNo}: unreadable Tally date`);
      plan.ok = false;
      continue;
    }

    const lines: TallyImportPlanVoucher['lines'] = [];
    let voucherUnmapped = false;
    for (const line of voucher.lines) {
      let code = mapping[line.ledger];
      if (!code) {
        if (options?.suspenseAccountCode) {
          code = options.suspenseAccountCode;
          if (!plan.unmappedLedgers.includes(line.ledger)) plan.unmappedLedgers.push(line.ledger);
        } else {
          if (!plan.unmappedLedgers.includes(line.ledger)) plan.unmappedLedgers.push(line.ledger);
          voucherUnmapped = true;
          continue;
        }
      } else if (!plan.mappedLedgers.includes(line.ledger)) {
        plan.mappedLedgers.push(line.ledger);
      }
      if (line.isDeemedPositive) {
        lines.push({ accountCode: code, debit: line.amount, credit: 0 });
      } else {
        lines.push({ accountCode: code, debit: 0, credit: line.amount });
      }
    }

    if (voucherUnmapped) {
      plan.refusals.push(
        `${voucher.voucherNo}: unmapped Tally ledger(s) — map them or allow the Suspense account`
      );
      plan.ok = false;
      continue;
    }

    plan.vouchers.push({
      tallyVoucherNo: voucher.voucherNo,
      dateAd: voucher.dateAd,
      narration: `Tally import ${voucher.vchType} ${voucher.voucherNo}${voucher.narration ? ` · ${voucher.narration}` : ''}`,
      lines,
    });
    plan.totalDebit = ROUND(plan.totalDebit + totalDebit);
    plan.totalCredit = ROUND(plan.totalCredit + totalCredit);
  }

  return plan;
}

export interface TallyApplyResult {
  state: KoshLedgerState;
  importedVoucherNos: string[];
  importedCount: number;
}

export function applyTallyImport(state: KoshLedgerState, plan: TallyImportPlan): TallyApplyResult {
  if (!plan.ok) {
    throw new Error('Refusing to import: the plan has unresolved mappings. Review the report first.');
  }
  let working = state;
  const importedVoucherNos: string[] = [];
  for (const planned of plan.vouchers) {
    const fy = getNepalFiscalYearFromBs(adToBs(planned.dateAd).formatted);
    const closed = working.closedFiscalYears?.some((c) => c.fiscalYear === fy);
    if (closed) continue;
    const res = postManualJournal(working, {
      dateAd: planned.dateAd,
      narration: planned.narration,
      lines: planned.lines,
      timestampIso: new Date().toISOString(),
    });
    const journal = { ...res.journal, sourceId: `tally:${planned.tallyVoucherNo}` };
    working = {
      ...res.state,
      journalEntries: res.state.journalEntries.map((j) =>
        j.id === journal.id ? journal : j
      ),
    };
    importedVoucherNos.push(planned.tallyVoucherNo);
  }
  return { state: working, importedVoucherNos, importedCount: importedVoucherNos.length };
}

export interface TallyParityRow {
  ledger: string;
  accountCode: string;
  tallyClosing: number;
  koshDelta: number;
  matches: boolean;
}

export function checkTrialBalanceParity(
  stateBefore: KoshLedgerState,
  stateAfter: KoshLedgerState,
  closingBalances: TallyLedgerBalance[],
  mapping: TallyLedgerMapping
): { ok: boolean; rows: TallyParityRow[] } {
  const netByCode = (state: KoshLedgerState, code: string): number => {
    let cents = 0;
    for (const entry of state.journalEntries ?? []) {
      for (const line of entry.lines) {
        if (line.accountCode !== code) continue;
        cents += toPaisa(line.debit, 'Tally debit') - toPaisa(line.credit, 'Tally credit');
      }
    }
    return fromPaisa(cents);
  };

  const rows: TallyParityRow[] = closingBalances.map((balance) => {
    const code = mapping[balance.ledger];
    if (!code) {
      return { ledger: balance.ledger, accountCode: '', tallyClosing: balance.closingBalance, koshDelta: NaN, matches: false };
    }
    const delta = ROUND(netByCode(stateAfter, code) - netByCode(stateBefore, code));
    return {
      ledger: balance.ledger,
      accountCode: code,
      tallyClosing: balance.closingBalance,
      koshDelta: delta,
      matches: Math.abs(delta - balance.closingBalance) < 0.01,
    };
  });

  return { ok: rows.every((r) => r.matches), rows };
}
