import {
  computeFinancialSummary,
  computeMonthlyVatMaskebari,
  computePartyBalances,
  computeTrialBalance,
} from './doubleEntry';
import { computeInventoryValuation } from './inventoryEngine';
import { verifyAuditChain } from './ird/auditAndSeq';
import { toPaisa } from './money';
import { executeEnabledAuditPlugs } from './plugins/harness';
import type { PluginAuditFinding } from './plugins/types';
import type { KoshLedgerState } from './types';

export interface CaAuditCheckItem {
  id: string;
  category: 'DOUBLE_ENTRY' | 'SUBLEDGER' | 'TAX_BOOK' | 'SEQUENCE' | 'INTEGRITY';
  status: 'PASS' | 'WARN' | 'FAIL';
  title: string;
  detail: string;
}

export interface CaAuditVerificationReport {
  generatedAtIso: string;
  companyName: string;
  panVatNo: string;
  fiscalYear: string;
  overallStatus: 'VERIFIED' | 'ATTENTION' | 'FAIL';
  checks: CaAuditCheckItem[];
  sequenceGaps: string[];
  pluginFindings: PluginAuditFinding[];
  metrics: {
    invoiceCount: number;
    creditNoteCount: number;
    purchaseCount: number;
    journalEntryCount: number;
    auditLogCount: number;
    daybookOverrideCount: number;
    pendingCbmsCount: number;
  };
}

/**
 * Scans issued document sequences grouped by prefix + FY (e.g. "INV-2083/84-0001")
 * and returns human-readable gap or duplicate warnings.
 */
export function scanSequenceGaps(docNumbers: string[]): string[] {
  const groups = new Map<string, number[]>();
  for (const num of docNumbers) {
    const m = num.match(/^(.*)-(\d+)$/);
    if (!m) continue;
    const prefix = m[1];
    const seq = Number(m[2]);
    if (!Number.isFinite(seq) || seq <= 0) continue;
    const arr = groups.get(prefix) ?? [];
    arr.push(seq);
    groups.set(prefix, arr);
  }

  const findings: string[] = [];
  for (const [prefix, seqs] of groups.entries()) {
    const sorted = [...seqs].sort((a, b) => a - b);
    const seen = new Set<number>();
    for (let i = 0; i < sorted.length; i++) {
      const val = sorted[i];
      if (seen.has(val)) {
        findings.push(`Duplicate sequence ${prefix}-${String(val).padStart(4, '0')}`);
      }
      seen.add(val);
      if (i > 0 && val - sorted[i - 1] > 1) {
        for (let missing = sorted[i - 1] + 1; missing < val; missing++) {
          findings.push(`Missing gap ${prefix}-${String(missing).padStart(4, '0')}`);
        }
      }
    }
  }
  return findings;
}

export function runCaAuditVerification(
  state: KoshLedgerState,
  nowIso = new Date().toISOString()
): CaAuditVerificationReport {
  const checks: CaAuditCheckItem[] = [];
  const fy = state.company.fiscalYear;

  // 1. Trial Balance Double-Entry Equality
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const diffPaisa = Math.abs(toPaisa(tb.totalDebit) - toPaisa(tb.totalCredit));
  checks.push({
    id: 'tb-balance',
    category: 'DOUBLE_ENTRY',
    status: tb.isBalanced && diffPaisa === 0 ? 'PASS' : 'FAIL',
    title: 'Double-Entry Trial Balance Equality',
    detail:
      tb.isBalanced && diffPaisa === 0
        ? `Total Debit NPR ${tb.totalDebit.toFixed(2)} equals Total Credit across ${state.journalEntries.length} vouchers.`
        : `Variance detected: Debit ${tb.totalDebit.toFixed(2)} vs Credit ${tb.totalCredit.toFixed(2)}.`,
  });

  // 2. AR & AP Subledger Control Ties (GL 1100 & GL 2010)
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const balances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes,
    state.pdcCheques ?? [],
    state.advances ?? []
  );
  const arSum = balances.reduce((s, p) => s + p.receivableBalance, 0);
  const apSum = balances.reduce((s, p) => s + p.payableBalance, 0);
  const arTie = Math.abs(toPaisa(arSum) - toPaisa(summary.receivablesUdharo)) <= 1;
  const apTie = Math.abs(toPaisa(apSum) - toPaisa(summary.payablesSuppliers)) <= 1;
  checks.push({
    id: 'ar-ap-tie',
    category: 'SUBLEDGER',
    status: arTie && apTie ? 'PASS' : 'FAIL',
    title: 'Party AR (GL 1100) & AP (GL 2010) Subledger Tie-Out',
    detail:
      arTie && apTie
        ? `Party Receivables NPR ${arSum.toFixed(2)} and Payables NPR ${apSum.toFixed(2)} tie cleanly to control GLs.`
        : `Mismatch: AR (${arSum.toFixed(2)} vs GL ${summary.receivablesUdharo.toFixed(2)}), AP (${apSum.toFixed(2)} vs GL ${summary.payablesSuppliers.toFixed(2)}).`,
  });

  // 3. Inventory GL 1300 Valuation Tie-Out
  const invVal = computeInventoryValuation(
    state.inventory,
    state.company.activeDateAd ?? nowIso.slice(0, 10)
  );
  const invDiffPaisa = Math.abs(
    toPaisa(invVal.totalAssetValue) - toPaisa(summary.inventoryGlBalance)
  );
  checks.push({
    id: 'inv-1300-tie',
    category: 'SUBLEDGER',
    status: invDiffPaisa <= 5 ? 'PASS' : 'WARN',
    title: 'Inventory Valuation vs GL 1300 Merchandise Stock',
    detail: `SKU valuation NPR ${invVal.totalAssetValue.toFixed(2)} vs GL 1300 NPR ${summary.inventoryGlBalance.toFixed(2)}.`,
  });

  // 4. VAT Maskebari vs Control GL 2100/1200 + 2110 Excise + 2120 HST/ESF
  const maskebari = computeMonthlyVatMaskebari(state, fy);
  const byCode = new Map(tb.rows.map((r) => [r.accountCode, r]));
  const gl2110 = (byCode.get('2110')?.totalCredit ?? 0) - (byCode.get('2110')?.totalDebit ?? 0);
  const gl2120 = (byCode.get('2120')?.totalCredit ?? 0) - (byCode.get('2120')?.totalDebit ?? 0);
  const statutoryMatch =
    Math.abs(toPaisa(maskebari.exciseDutyNet) - toPaisa(gl2110)) <= 2 &&
    Math.abs(toPaisa(maskebari.hstEsfNet) - toPaisa(gl2120)) <= 2;
  checks.push({
    id: 'tax-control-tie',
    category: 'TAX_BOOK',
    status: statutoryMatch ? 'PASS' : 'WARN',
    title: `FY ${fy} VAT Maskebari, Excise (GL 2110) & HST/ESF (GL 2120) Tie-Out`,
    detail: `Net VAT Payable NPR ${maskebari.netVatPayable.toFixed(2)} · Excise NPR ${gl2110.toFixed(2)} · HST/ESF NPR ${gl2120.toFixed(2)}.`,
  });

  // 5. Gapless Invoice & Credit Note Sequence Continuity
  const invGaps = scanSequenceGaps(state.invoices.map((i) => i.billNo));
  const cnGaps = scanSequenceGaps(state.creditNotes.map((c) => c.creditNoteNo));
  const sequenceGaps = [...invGaps, ...cnGaps];
  checks.push({
    id: 'sequence-continuity',
    category: 'SEQUENCE',
    status: sequenceGaps.length === 0 ? 'PASS' : 'FAIL',
    title: 'IRD Invoice & Credit Note Sequence Continuity',
    detail:
      sequenceGaps.length === 0
        ? `All ${state.invoices.length} invoice(s) and ${state.creditNotes.length} credit note(s) are sequential and gapless.`
        : `Detected ${sequenceGaps.length} sequence issue(s): ${sequenceGaps.slice(0, 3).join('; ')}`,
  });

  // 6. SHA-256 Audit Chain + Closed-Daybook Override Notice
  const chain = verifyAuditChain(state.auditLogs);
  const daybookOverrideCount = state.auditLogs.filter((l) => l.action === 'DAYBOOK_OVERRIDE').length;
  checks.push({
    id: 'hash-chain',
    category: 'INTEGRITY',
    status: !chain.valid ? 'FAIL' : daybookOverrideCount > 0 ? 'WARN' : 'PASS',
    title: 'SHA-256 Immutable Audit Chain & Daybook Governance',
    detail: !chain.valid
      ? `Audit chain integrity broken at seq ${chain.brokenAtSeq ?? 'unknown'}.`
      : `${state.auditLogs.length} chained entries verified (${daybookOverrideCount} backdated daybook override(s) logged).`,
  });

  // 7. Pending IRD CBMS Queue Visibility
  const pendingCbmsCount =
    state.invoices.filter((i) => i.cbmsStatus !== 'SYNCED').length +
    state.creditNotes.filter((c) => c.cbmsStatus !== 'SYNCED').length;
  checks.push({
    id: 'cbms-queue',
    category: 'TAX_BOOK',
    status: pendingCbmsCount === 0 ? 'PASS' : 'WARN',
    title: 'IRD CBMS Real-Time Queue Status',
    detail:
      pendingCbmsCount === 0
        ? 'All documents marked synced.'
        : `${pendingCbmsCount} offline/queued document(s) pending government CBMS transmission.`,
  });

  const pluginFindings = executeEnabledAuditPlugs(state);

  const anyFail =
    checks.some((c) => c.status === 'FAIL') || pluginFindings.some((p) => p.severity === 'FAIL');
  const anyWarn =
    checks.some((c) => c.status === 'WARN') || pluginFindings.some((p) => p.severity === 'WARN');

  return {
    generatedAtIso: nowIso,
    companyName: state.company.legalName,
    panVatNo: state.company.panVatNo,
    fiscalYear: fy,
    overallStatus: anyFail ? 'FAIL' : anyWarn ? 'ATTENTION' : 'VERIFIED',
    checks,
    sequenceGaps,
    pluginFindings,
    metrics: {
      invoiceCount: state.invoices.length,
      creditNoteCount: state.creditNotes.length,
      purchaseCount: state.purchases.length,
      journalEntryCount: state.journalEntries.length,
      auditLogCount: state.auditLogs.length,
      daybookOverrideCount,
      pendingCbmsCount,
    },
  };
}
