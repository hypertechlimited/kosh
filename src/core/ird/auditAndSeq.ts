import {
  adToBs,
  formatBsForCbms,
  formatFyForCbms,
  getNepalFiscalYearFromBs,
  inferTaxSlabSchemeForFy,
  isValidFiscalYearFormat,
  resolveActiveDateAd,
  resolveEffectiveFiscalYear,
} from '../bikramSambat';
import {
  assertBalancedJournal,
  computeBalanceSheet,
  computeTrialBalance,
  DEFAULT_NEPAL_ACCOUNTS,
  roundPaisa,
} from '../doubleEntry';
import { sha256Hex } from '../hash';
import type { CbmsAck } from '../cbmsQueue';
import { IMPORT_LIMITS, safeJsonParse } from '../security';
import {
  Account,
  AuditAction,
  AuditLogEntry,
  CbmPayloadPreview,
  CompanyProfile,
  CreditNote,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  MaterializedViewRow,
  TaxInvoice,
} from '../types';


const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';

export function computeAuditHash(params: {
  seq: number;
  timestampIso: string;
  action: AuditAction;
  entityRef: string;
  actor: string;
  payloadSnapshot: string;
  prevHash: string;
}): string {
  const canonical = [
    params.seq,
    params.timestampIso,
    params.action,
    params.entityRef,
    params.actor,
    params.payloadSnapshot,
    params.prevHash,
  ].join('|');
  return sha256Hex(canonical);
}

export function appendAuditLog(
  logs: AuditLogEntry[],
  params: {
    timestampIso: string;
    dateBs: string;
    action: AuditAction;
    entityType: AuditLogEntry['entityType'];
    entityRef: string;
    actor: string;
    summary: string;
    payloadSnapshot: string;
  }
): AuditLogEntry[] {
  const seq = logs.length + 1;
  const prevHash = logs[logs.length - 1]?.entryHash ?? GENESIS_HASH;
  const entryHash = computeAuditHash({
    seq,
    timestampIso: params.timestampIso,
    action: params.action,
    entityRef: params.entityRef,
    actor: params.actor,
    payloadSnapshot: params.payloadSnapshot,
    prevHash,
  });

  const entry: AuditLogEntry = {
    seq,
    id: `AUD-${String(seq).padStart(5, '0')}`,
    timestampIso: params.timestampIso,
    dateBs: params.dateBs,
    action: params.action,
    entityType: params.entityType,
    entityRef: params.entityRef,
    actor: params.actor,
    summary: params.summary,
    payloadSnapshot: params.payloadSnapshot,
    prevHash,
    entryHash,
  };

  return [...logs, entry];
}

export function verifyAuditChain(logs: AuditLogEntry[]): {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
} {
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];
    if (!entry) break;
    if (entry.seq !== i + 1 || entry.prevHash !== expectedPrev) {
      return { valid: false, checkedCount: i, brokenAtSeq: entry.seq };
    }
    const recomputed = computeAuditHash({
      seq: entry.seq,
      timestampIso: entry.timestampIso,
      action: entry.action,
      entityRef: entry.entityRef,
      actor: entry.actor,
      payloadSnapshot: entry.payloadSnapshot,
      prevHash: entry.prevHash,
    });
    if (recomputed !== entry.entryHash) {
      return { valid: false, checkedCount: i, brokenAtSeq: entry.seq };
    }
    expectedPrev = entry.entryHash;
  }
  return { valid: true, checkedCount: logs.length };
}


export function nextSeq(
  map: Record<string, number> | undefined,
  fy: string,
  fallbackNext = 1
): { seq: number; updated: Record<string, number> } {
  const safeMap = map ?? {};
  const seq = safeMap[fy] ?? Math.max(1, fallbackNext);
  return {
    seq,
    updated: { ...safeMap, [fy]: seq + 1 },
  };
}

export function ensureSystemAccountsPresent(
  accounts: KoshLedgerState['accounts'],
  codes: string[]
): KoshLedgerState['accounts'] {
  const existing = new Set(accounts.map((a) => a.code));
  const missing = DEFAULT_NEPAL_ACCOUNTS.filter(
    (a) => codes.includes(a.code) && !existing.has(a.code)
  );
  if (missing.length === 0) return accounts;
  return [...accounts, ...missing].sort((a, b) => a.code.localeCompare(b.code));
}


export function applyCbmsAcks(
  state: KoshLedgerState,
  acks: CbmsAck[],
  timestampIso?: string
): { state: KoshLedgerState; appliedCount: number } {
  if (acks.length === 0) {
    return { state, appliedCount: 0 };
  }
  const nowIso = timestampIso ?? new Date().toISOString();
  const invoiceAcks = new Map(
    acks.filter((a) => a.docType === 'INVOICE').map((a) => [a.docNo, a])
  );
  const creditNoteAcks = new Map(
    acks.filter((a) => a.docType === 'CREDIT_NOTE').map((a) => [a.docNo, a])
  );
  let appliedCount = 0;

  const updatedInvoices = state.invoices.map((i) => {
    const ack = invoiceAcks.get(i.billNo);
    if (ack && i.cbmsStatus === 'PENDING_SYNC') {
      appliedCount += 1;
      return {
        ...i,
        cbmsStatus: 'SYNCED' as const,
        cbmsAckId: ack.ackId,
        cbmsSyncedAtIso: ack.syncedAtIso,
      };
    }
    return i;
  });

  const updatedCns = state.creditNotes.map((c) => {
    const ack = creditNoteAcks.get(c.creditNoteNo);
    if (ack && c.cbmsStatus === 'PENDING_SYNC') {
      appliedCount += 1;
      return {
        ...c,
        cbmsStatus: 'SYNCED' as const,
        cbmsAckId: ack.ackId,
        cbmsSyncedAtIso: ack.syncedAtIso,
      };
    }
    return c;
  });

  const dateBs = adToBs(nowIso.slice(0, 10)).formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'SYNC_CBMS',
    entityType: 'CBMS',
    entityRef: `BATCH-${appliedCount}`,
    actor: state.company.operatorName,
    summary: `Recorded ${appliedCount} IRD CBMS acknowledgement(s)`,
    payloadSnapshot: JSON.stringify({
      acks: acks.map((a) => ({ docType: a.docType, docNo: a.docNo, ackId: a.ackId })),
    }),
  });

  return {
    appliedCount,
    state: {
      ...state,
      invoices: updatedInvoices,
      creditNotes: updatedCns,
      auditLogs,
    },
  };
}

export function buildCbmsPayload(
  state: KoshLedgerState,
  doc: { type: 'INVOICE'; invoice: TaxInvoice } | { type: 'CREDIT_NOTE'; creditNote: CreditNote }
): CbmPayloadPreview {
  if (doc.type === 'INVOICE') {
    const inv = doc.invoice;
    return {
      username: `cbms_${state.company.panVatNo}`,
      password: '********',
      seller_pan: state.company.panVatNo,
      buyer_pan: inv.customerPan || '',
      buyer_name: inv.customerName,
      fiscal_year: formatFyForCbms(inv.fiscalYear),
      invoice_number: inv.billNo,
      invoice_date: formatBsForCbms(inv.dateBs),
      total_sales: inv.totalAmount,
      taxable_sales_vat: inv.taxableAmount,
      vat: inv.vatAmount,
      excisable_amount: inv.excisableAmount ?? 0,
      excise: inv.exciseAmount ?? 0,
      taxable_sales_hst: inv.hstTaxableAmount ?? 0,
      hst: inv.hstAmount ?? 0,
      amount_for_esf: inv.esfBaseAmount ?? 0,
      esf: inv.esfAmount ?? 0,
      export_sales: inv.exportSalesAmount ?? 0,
      tax_exempted_sales: inv.nonTaxableAmount,
      isrealtime: inv.cbmsStatus === 'SYNCED',
      datetimeClient: inv.createdAtIso,
    };
  }

  const cn = doc.creditNote;
  const neg = (v?: number) => (v && v > 0 ? -v : 0);
  return {
    username: `cbms_${state.company.panVatNo}`,
    password: '********',
    seller_pan: state.company.panVatNo,
    buyer_pan: cn.customerPan || '',
    buyer_name: cn.customerName,
    fiscal_year: formatFyForCbms(cn.fiscalYear),
    invoice_number: cn.creditNoteNo,
    invoice_date: formatBsForCbms(cn.dateBs),
    total_sales: -cn.totalAmount,
    taxable_sales_vat: -cn.taxableAmount,
    vat: -cn.vatAmount,
    excisable_amount: neg(cn.excisableAmount),
    excise: neg(cn.exciseAmount),
    taxable_sales_hst: neg(cn.hstTaxableAmount),
    hst: neg(cn.hstAmount),
    amount_for_esf: neg(cn.esfBaseAmount),
    esf: neg(cn.esfAmount),
    export_sales: neg(cn.exportSalesAmount),
    tax_exempted_sales: -cn.nonTaxableAmount,
    isrealtime: cn.cbmsStatus === 'SYNCED',
    datetimeClient: cn.createdAtIso,
  };
}


export function updateCompanyProfile(
  state: KoshLedgerState,
  updates: Partial<CompanyProfile>,
  timestampIso?: string
): KoshLedgerState {
  const cleanPan = updates.panVatNo !== undefined ? updates.panVatNo.trim() : state.company.panVatNo;
  if (cleanPan && !/^\d{9}$/.test(cleanPan)) {
    throw new Error('Company PAN/VAT number must be exactly 9 digits.');
  }
  const nextMode = updates.fiscalYearMode ?? state.company.fiscalYearMode ?? 'AUTO';
  const candidateManualFy =
    updates.manualFiscalYear !== undefined
      ? updates.manualFiscalYear.trim()
      : state.company.manualFiscalYear?.trim();
  if (nextMode === 'MANUAL' && (!candidateManualFy || !isValidFiscalYearFormat(candidateManualFy))) {
    throw new Error('Manual Fiscal Year must follow YYYY/YY format (e.g. 2084/85).');
  }
  const nextActiveDateAd = updates.activeDateAd ?? state.company.activeDateAd;
  const fyResolution = resolveEffectiveFiscalYear({
    ...(nextActiveDateAd !== undefined ? { activeDateAd: nextActiveDateAd } : {}),
    fiscalYearMode: nextMode,
    ...(candidateManualFy !== undefined ? { manualFiscalYear: candidateManualFy } : {}),
    fallbackFiscalYear: state.company.fiscalYear,
  });
  const previousFy = state.company.fiscalYear;
  const nextCompany: CompanyProfile = {
    ...state.company,
    ...updates,
    legalName: updates.legalName !== undefined ? updates.legalName.trim() || state.company.legalName : state.company.legalName,
    tradeName: updates.tradeName !== undefined ? updates.tradeName.trim() || state.company.tradeName : state.company.tradeName,
    panVatNo: cleanPan,
    address: updates.address !== undefined ? updates.address.trim() : state.company.address,
    phone: updates.phone !== undefined ? updates.phone.trim() : state.company.phone,
    operatorName: updates.operatorName !== undefined ? updates.operatorName.trim() || state.company.operatorName : state.company.operatorName,
    fiscalYear: fyResolution.fiscalYear,
    fiscalYearMode: fyResolution.mode,
    ...(fyResolution.mode === 'MANUAL' && candidateManualFy ? { manualFiscalYear: candidateManualFy } : {}),
  };
  if (fyResolution.mode !== 'MANUAL') {
    delete nextCompany.manualFiscalYear;
  }

  const ensureFySeq = (map: Record<string, number> | undefined, fy: string): Record<string, number> => ({
    ...(map ?? {}),
    ...(map && map[fy] ? {} : { [fy]: 1 }),
  });

  const activeFy = nextCompany.fiscalYear;
  const nowIso = timestampIso ?? new Date().toISOString();
  const refBs = adToBs(resolveActiveDateAd(nextCompany.activeDateAd)).formatted;
  let auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: refBs,
    action: 'UPDATE_COMPANY',
    entityType: 'COMPANY',
    entityRef: nextCompany.panVatNo,
    actor: nextCompany.operatorName,
    summary: `Updated company profile for ${nextCompany.legalName} (FY ${nextCompany.fiscalYear} · ${nextCompany.fiscalYearMode})`,
    payloadSnapshot: JSON.stringify(nextCompany),
  });
  if (
    previousFy !== nextCompany.fiscalYear ||
    (updates.fiscalYearMode === 'MANUAL' && state.company.fiscalYearMode !== 'MANUAL')
  ) {
    auditLogs = appendAuditLog(auditLogs, {
      timestampIso: nowIso,
      dateBs: refBs,
      action: 'OVERRIDE_FISCAL_YEAR',
      entityType: 'COMPANY',
      entityRef: nextCompany.fiscalYear,
      actor: nextCompany.operatorName,
      summary: `Active Fiscal Year set to ${nextCompany.fiscalYear} (${nextCompany.fiscalYearMode}${fyResolution.detectedFiscalYear !== nextCompany.fiscalYear ? `, date detected ${fyResolution.detectedFiscalYear}` : ''})`,
      payloadSnapshot: JSON.stringify({
        previousFy,
        nextFy: nextCompany.fiscalYear,
        mode: nextCompany.fiscalYearMode,
        detectedFy: fyResolution.detectedFiscalYear,
        activeDateAd: nextCompany.activeDateAd,
      }),
    });
  }
  return {
    ...state,
    company: nextCompany,
    nextInvoiceSeqByFy: ensureFySeq(state.nextInvoiceSeqByFy, activeFy),
    nextQuotationSeqByFy: ensureFySeq(state.nextQuotationSeqByFy, activeFy),
    nextChallanSeqByFy: ensureFySeq(state.nextChallanSeqByFy, activeFy),
    nextGatePassSeqByFy: ensureFySeq(state.nextGatePassSeqByFy, activeFy),
    nextVehicleEntrySeqByFy: ensureFySeq(state.nextVehicleEntrySeqByFy, activeFy),
    nextCreditNoteSeqByFy: ensureFySeq(state.nextCreditNoteSeqByFy, activeFy),
    nextDebitNoteSeqByFy: ensureFySeq(state.nextDebitNoteSeqByFy, activeFy),
    nextVoucherSeqByFy: ensureFySeq(state.nextVoucherSeqByFy, activeFy),
    auditLogs,
  };
}

export function createCustomAccount(
  state: KoshLedgerState,
  input: {
    code: string;
    name: string;
    nameNe?: string;
    type: Account['type'];
    timestampIso?: string;
  }
): { state: KoshLedgerState; account: Account } {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!/^\d{4}$/.test(code)) {
    throw new Error('GL Account code must be a 4-digit number (e.g. 5120).');
  }
  if (!name) {
    throw new Error('Account name is required.');
  }
  if (state.accounts.some((a) => a.code === code)) {
    throw new Error(`Account code ${code} already exists.`);
  }
  const normalBalance: Account['normalBalance'] =
    input.type === 'ASSET' || input.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
  const account: Account = {
    code,
    name,
    nameNe: input.nameNe?.trim() || name,
    type: input.type,
    normalBalance,
    isSystem: false,
  };
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(resolveActiveDateAd(state.company.activeDateAd)).formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'CREATE_ACCOUNT',
    entityType: 'ACCOUNT',
    entityRef: code,
    actor: state.company.operatorName,
    summary: `Created custom GL account ${code} (${name}) [${input.type}]`,
    payloadSnapshot: JSON.stringify(account),
  });
  return {
    account,
    state: {
      ...state,
      accounts: [...state.accounts, account].sort((a, b) => a.code.localeCompare(b.code)),
      auditLogs,
    },
  };
}

export function createFreshBusinessLedger(input: {
  legalName: string;
  tradeName?: string;
  panVatNo: string;
  address: string;
  phone: string;
  operatorName: string;
  activeDateAd: string;
  openingCash?: number;
  openingBank?: number;
  taxSlabScheme?: CompanyProfile['taxSlabScheme'];
  isVatRegistered?: boolean;
  businessMode?: CompanyProfile['businessMode'];
  timestampIso?: string;
}): KoshLedgerState {
  const cleanName = input.legalName.trim();
  const cleanPan = input.panVatNo.trim();
  if (!cleanName) throw new Error('Business legal name is required.');
  if (!/^\d{9}$/.test(cleanPan)) throw new Error('Nepal PAN/VAT must be exactly 9 digits.');

  const bsParts = adToBs(input.activeDateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const cash = roundPaisa(Math.max(0, input.openingCash ?? 0));
  const bank = roundPaisa(Math.max(0, input.openingBank ?? 0));
  const totalCap = roundPaisa(cash + bank);

  const journalEntries: JournalEntry[] = [];
  if (totalCap > 0) {
    const lines: JournalLine[] = [];
    if (cash > 0) lines.push({ accountCode: '1010', debit: cash, credit: 0, narration: 'Opening Cash in Hand' });
    if (bank > 0) lines.push({ accountCode: '1020', debit: bank, credit: 0, narration: 'Opening Bank Balance' });
    lines.push({ accountCode: '3010', debit: 0, credit: totalCap, narration: 'Opening Owner Capital' });
    assertBalancedJournal(lines);
    journalEntries.push({
      id: `je_opening_${fiscalYear.replace('/', '_')}`,
      voucherNo: `OP-${fiscalYear}-0001`,
      dateAd: input.activeDateAd,
      dateBs: bsParts.formatted,
      fiscalYear,
      sourceType: 'OPENING',
      sourceId: 'opening',
      narration: `Opening Capital & Cash/Bank Balances (${bsParts.display})`,
      lines,
      createdAtIso: nowIso,
      createdBy: input.operatorName.trim() || 'Administrator',
    });
  }

  const auditLogs = appendAuditLog([], {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'START_FRESH_LEDGER',
    entityType: 'SYSTEM',
    entityRef: cleanPan,
    actor: input.operatorName.trim() || 'Administrator',
    summary: `Initialized clean business ledger for ${cleanName} (FY ${fiscalYear})`,
    payloadSnapshot: JSON.stringify({ legalName: cleanName, panVatNo: cleanPan, fiscalYear, openingCapital: totalCap }),
  });

  return {
    version: 3,
    company: {
      legalName: cleanName,
      tradeName: input.tradeName?.trim() || cleanName,
      panVatNo: cleanPan,
      address: input.address.trim() || 'Kathmandu, Nepal',
      phone: input.phone.trim() || '-',
      fiscalYear,
      fiscalYearMode: 'AUTO',
      activeDateAd: input.activeDateAd,
      irdAuthorizationRef: 'IRD-CBMS-LOCAL',
      operatorName: input.operatorName.trim() || 'Administrator',
      terminalId: '',
      taxSlabScheme: input.taxSlabScheme ?? inferTaxSlabSchemeForFy(fiscalYear),
      isVatRegistered: input.isVatRegistered ?? true,
      businessMode: input.businessMode ?? 'ALL',
      blockOverCreditLimit: false,
    },
    accounts: DEFAULT_NEPAL_ACCOUNTS.map((a) => ({ ...a })),
    parties: [
      {
        id: 'p_walkin',
        name: 'Retail Walk-in Customer',
        panVatNo: '',
        isVatRegistered: false,
        role: 'CUSTOMER',
        phone: '-',
        address: 'Counter Sales',
        creditLimitNpr: 0,
      },
    ],
    inventory: [],
    stockMovements: [],
    invoices: [],
    quotations: [],
    challans: [],
    gatePasses: [],
    vehicleEntries: [],
    creditNotes: [],
    purchases: [],
    debitNotes: [],
    udharoSettlements: [],
    fixedAssets: [],
    payrollRecords: [],
    bankReconEntries: [],
    journalEntries,
    closedFiscalYears: [],
    auditLogs,
    nextInvoiceSeqByFy: { [fiscalYear]: 1 },
    nextQuotationSeqByFy: { [fiscalYear]: 1 },
    nextChallanSeqByFy: { [fiscalYear]: 1 },
    nextGatePassSeqByFy: { [fiscalYear]: 1 },
    nextVehicleEntrySeqByFy: { [fiscalYear]: 1 },
    nextCreditNoteSeqByFy: { [fiscalYear]: 1 },
    nextDebitNoteSeqByFy: { [fiscalYear]: 1 },
    nextVoucherSeqByFy: { [fiscalYear]: 1 },
    nextPurchaseSeqByFy: { [fiscalYear]: 1 },
    nextUdharoSeqByFy: { [fiscalYear]: 1 },
    nextPayrollSeqByFy: { [fiscalYear]: 1 },
    nextStockAdjSeqByFy: { [fiscalYear]: 1 },
    nextAssetSeq: 1,
  };
}

export function verifyAndPrepareRestore(
  rawJson: string,
  timestampIso?: string
): {
  valid: boolean;
  error?: string;
  state?: KoshLedgerState;
  summary?: {
    companyName: string;
    panVatNo: string;
    fiscalYear: string;
    invoiceCount: number;
    voucherCount: number;
    auditEntries: number;
  };
} {
  try {
    const parsed = safeJsonParse<KoshLedgerState>(rawJson, IMPORT_LIMITS.MAX_BACKUP_BYTES);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.company ||
      !Array.isArray(parsed.accounts) ||
      !Array.isArray(parsed.journalEntries) ||
      !Array.isArray(parsed.auditLogs)
    ) {
      return { valid: false, error: 'Invalid Kosh backup structure: missing company, accounts, journals, or audit logs.' };
    }

    const chainCheck = verifyAuditChain(parsed.auditLogs);
    if (!chainCheck.valid) {
      return {
        valid: false,
        error: `Backup rejected: SHA-256 audit chain integrity failed at sequence #${chainCheck.brokenAtSeq}.`,
      };
    }

    const tb = computeTrialBalance(parsed.accounts, parsed.journalEntries);
    if (!tb.isBalanced) {
      return {
        valid: false,
        error: `Backup rejected: Trial Balance is unbalanced (Dr ${tb.totalDebit.toFixed(2)} vs Cr ${tb.totalCredit.toFixed(2)}).`,
      };
    }

    const bs = computeBalanceSheet(parsed.accounts, parsed.journalEntries, parsed.purchases ?? []);
    if (!bs.isBalanced) {
      return {
        valid: false,
        error: `Backup rejected: Balance Sheet equation Assets = L+E failed.`,
      };
    }

    const nowIso = timestampIso ?? new Date().toISOString();
    const dateBs = adToBs(resolveActiveDateAd(parsed.company.activeDateAd)).formatted;
    const restoredAuditLogs = appendAuditLog(parsed.auditLogs, {
      timestampIso: nowIso,
      dateBs,
      action: 'RESTORE_BACKUP',
      entityType: 'SYSTEM',
      entityRef: parsed.company.panVatNo,
      actor: parsed.company.operatorName,
      summary: `Verified & restored offline JSON backup (${parsed.invoices?.length ?? 0} invoices, ${parsed.journalEntries.length} vouchers)`,
      payloadSnapshot: JSON.stringify({
        pan: parsed.company.panVatNo,
        fy: parsed.company.fiscalYear,
        auditCount: parsed.auditLogs.length,
      }),
    });

    const fy = parsed.company.fiscalYear;
    const restoredState: KoshLedgerState = {
      ...parsed,
      company: {
        ...parsed.company,
        taxSlabScheme: parsed.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED',
      },
      parties: Array.isArray(parsed.parties) ? parsed.parties : [],
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      quotations: Array.isArray(parsed.quotations) ? parsed.quotations : [],
      challans: Array.isArray(parsed.challans) ? parsed.challans : [],
      gatePasses: Array.isArray(parsed.gatePasses) ? parsed.gatePasses : [],
      creditNotes: Array.isArray(parsed.creditNotes) ? parsed.creditNotes : [],
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
      debitNotes: Array.isArray(parsed.debitNotes) ? parsed.debitNotes : [],
      udharoSettlements: Array.isArray(parsed.udharoSettlements) ? parsed.udharoSettlements : [],
      fixedAssets: Array.isArray(parsed.fixedAssets) ? parsed.fixedAssets : [],
      payrollRecords: Array.isArray(parsed.payrollRecords) ? parsed.payrollRecords : [],
      bankReconEntries: Array.isArray(parsed.bankReconEntries) ? parsed.bankReconEntries : [],
      closedFiscalYears: Array.isArray(parsed.closedFiscalYears) ? parsed.closedFiscalYears : [],
      nextInvoiceSeqByFy: parsed.nextInvoiceSeqByFy ?? { [fy]: 1 },
      nextQuotationSeqByFy: parsed.nextQuotationSeqByFy ?? { [fy]: 1 },
      nextChallanSeqByFy: parsed.nextChallanSeqByFy ?? { [fy]: 1 },
      nextGatePassSeqByFy: parsed.nextGatePassSeqByFy ?? { [fy]: 1 },
      nextCreditNoteSeqByFy: parsed.nextCreditNoteSeqByFy ?? { [fy]: 1 },
      nextDebitNoteSeqByFy: parsed.nextDebitNoteSeqByFy ?? { [fy]: 1 },
      nextVoucherSeqByFy: parsed.nextVoucherSeqByFy ?? { [fy]: 1 },
      nextPurchaseSeqByFy: parsed.nextPurchaseSeqByFy ?? { [fy]: 1 },
      nextUdharoSeqByFy: parsed.nextUdharoSeqByFy ?? { [fy]: 1 },
      nextPayrollSeqByFy: parsed.nextPayrollSeqByFy ?? { [fy]: 1 },
      nextStockAdjSeqByFy: parsed.nextStockAdjSeqByFy ?? { [fy]: 1 },
      auditLogs: restoredAuditLogs,
    };

    return {
      valid: true,
      state: restoredState,
      summary: {
        companyName: parsed.company.legalName,
        panVatNo: parsed.company.panVatNo,
        fiscalYear: parsed.company.fiscalYear,
        invoiceCount: parsed.invoices?.length ?? 0,
        voucherCount: parsed.journalEntries.length,
        auditEntries: restoredAuditLogs.length,
      },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? `Backup parse error: ${err.message}` : 'Failed to parse JSON backup.',
    };
  }
}

export function buildMaterializedView(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[]
): MaterializedViewRow[] {
  const invoiceRows: MaterializedViewRow[] = invoices.map((inv) => ({
    fiscalYear: inv.fiscalYear,
    billNo: inv.billNo,
    documentType: 'TAX_INVOICE',
    customerName: inv.customerName,
    customerPan: inv.customerPan || 'N/A',
    billDateAd: inv.dateAd,
    billDateBs: inv.dateBs,
    amount: inv.grossAmount,
    discount: inv.discountAmount,
    taxableAmount: inv.taxableAmount,
    taxAmount: inv.vatAmount,
    totalAmount: inv.totalAmount,
    syncedWithIrd: inv.cbmsStatus === 'SYNCED',
    isPrinted: inv.printCount > 0,
    isActive: inv.status !== 'REVERSED',
    printedTime: inv.lastPrintedIso ?? '-',
    enteredBy: inv.enteredBy,
  }));

  const cnRows: MaterializedViewRow[] = creditNotes.map((cn) => ({
    fiscalYear: cn.fiscalYear,
    billNo: cn.creditNoteNo,
    documentType: 'CREDIT_NOTE',
    customerName: cn.customerName,
    customerPan: cn.customerPan || 'N/A',
    billDateAd: cn.dateAd,
    billDateBs: cn.dateBs,
    amount: -roundPaisa(cn.taxableAmount + cn.nonTaxableAmount),
    discount: 0,
    taxableAmount: -cn.taxableAmount,
    taxAmount: -cn.vatAmount,
    totalAmount: -cn.totalAmount,
    syncedWithIrd: cn.cbmsStatus === 'SYNCED',
    isPrinted: true,
    isActive: true,
    printedTime: cn.createdAtIso,
    enteredBy: cn.enteredBy,
  }));

  return [...invoiceRows, ...cnRows].sort(
    (a, b) => b.billDateAd.localeCompare(a.billDateAd) || b.billNo.localeCompare(a.billNo)
  );
}

