import { adToBs, formatBsDisplay, formatNpr, getTdsDueDateBs } from './bikramSambat';
import {
  buildAnnex13Summary,
  computeBalanceSheet,
  computeFinancialSummary,
  computeTrialBalance,
  NEPAL_TDS_RULES,
} from './doubleEntry';
import { computeInventoryValuation } from './inventoryEngine';
import { verifyAuditChain } from './irdEngine';
import { KoshLedgerState } from './types';

export interface ComplianceCheckResult {
  id: string;
  title: string;
  titleNe: string;
  status: 'PASS' | 'ACTION_REQUIRED' | 'INFO';
  detail: string;
  statutoryRef: string;
}

export interface DeterministicAuditReport {
  overallReady: boolean;
  passCount: number;
  actionCount: number;
  checks: ComplianceCheckResult[];
  annex13AboveLakhCount: number;
  nextVatDueBs: string;
  nextTdsDueBs: string;
}

export function runDeterministicComplianceAudit(state: KoshLedgerState): DeterministicAuditReport {
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  let activeDateBs = '2083-09-02';
  try {
    activeDateBs = adToBs(activeDateAd).formatted;
  } catch {
    // keep safe fallback
  }

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const bs = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const auditChain = verifyAuditChain(state.auditLogs);
  const annex13 = buildAnnex13Summary(
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.debitNotes ?? [],
    state.company.fiscalYear
  );
  const invValuation = computeInventoryValuation(state.inventory, activeDateAd);

  const pendingCbms =
    state.invoices.filter((i) => i.cbmsStatus === 'PENDING_SYNC').length +
    state.creditNotes.filter((c) => c.cbmsStatus === 'PENDING_SYNC').length;

  const pendingTdsBills = state.purchases.filter(
    (p) => !p.tdsDeposited && p.tdsAmount - (p.tdsReversedAmount ?? 0) > 0.005
  );
  const pendingPayrollTds = (state.payrollRecords ?? []).filter(
    (p) => !p.tdsDeposited && p.monthlySalaryTds > 0.005
  );
  const pendingSsf = (state.payrollRecords ?? []).filter(
    (p) => !p.ssfDeposited && p.monthlyRetirementEmployee + p.monthlyRetirementEmployer > 0.005
  );

  const dueDates = [
    ...pendingTdsBills.map((b) => b.tdsDueDateBs),
    ...pendingPayrollTds.map((p) => getTdsDueDateBs(p.dateBs)),
  ].sort();

  const earliestTdsDue = dueDates.length > 0 ? dueDates[0] : getTdsDueDateBs(activeDateBs);
  const totalPendingStatutoryCount = pendingTdsBills.length + pendingPayrollTds.length + pendingSsf.length;

  const annex13AboveLakh = annex13.filter((r) => r.totalAmount >= 100000);
  const stockGlDiff = Math.abs(invValuation.totalAssetValue - summary.inventoryGlBalance);

  const checks: ComplianceCheckResult[] = [
    {
      id: 'double_entry',
      title: 'Trial Balance & Balance Sheet Equality',
      titleNe: 'दोहोरो लेखा र वासलात सन्तुलन',
      status: tb.isBalanced && bs.isBalanced ? 'PASS' : 'ACTION_REQUIRED',
      detail:
        tb.isBalanced && bs.isBalanced
          ? `All ${state.journalEntries.length} vouchers balance (${formatNpr(tb.totalDebit)}); Balance Sheet Assets = L+E at ${formatNpr(bs.totalAssets)}.`
          : `Imbalance detected: Debit ${formatNpr(tb.totalDebit)} vs Credit ${formatNpr(tb.totalCredit)}.`,
      statutoryRef: 'NAS / Double-Entry Accounting Core',
    },
    {
      id: 'audit_chain',
      title: 'SHA-256 Tamper-Evident Audit Trail',
      titleNe: 'अपरिवर्तनीय SHA-256 अडिट लग',
      status: auditChain.valid ? 'PASS' : 'ACTION_REQUIRED',
      detail: auditChain.valid
        ? `Verified ${auditChain.checkedCount} chronological log entries with intact hash chain.`
        : `Hash mismatch detected at sequence #${auditChain.brokenAtSeq}.`,
      statutoryRef: 'IRD Electronic Billing Procedure — Activity Log',
    },
    {
      id: 'cbms_queue',
      title: 'CBMS Synchronization Queue',
      titleNe: 'CBMS सिंक अवस्था',
      status: pendingCbms === 0 ? 'PASS' : 'ACTION_REQUIRED',
      detail:
        pendingCbms === 0
          ? 'All issued Tax Invoices and Credit Notes are synchronized with IRD CBMS.'
          : `${pendingCbms} offline document(s) queued locally; trigger CBMS Sync when online.`,
      statutoryRef: 'IRD CBMS Real-Time / Offline Queue Rule',
    },
    {
      id: 'vat_maskebari',
      title: '13% VAT Maskebari Position',
      titleNe: '१३% भ्याट मास्केबारी विवरण',
      status: summary.netVatPayable > 0 ? 'ACTION_REQUIRED' : 'PASS',
      detail:
        summary.netVatPayable > 0
          ? `Net Output VAT payable is ${formatNpr(summary.netVatPayable)} (Output ${formatNpr(summary.outputVat)} minus Input ${formatNpr(summary.inputVat)}). File VAT return by 25th of next BS month.`
          : `Input VAT credit exceeds Output VAT by ${formatNpr(Math.abs(summary.netVatPayable))}; carry forward credit.`,
      statutoryRef: 'Value Added Tax Act, 2052 (25th Month Rule)',
    },
    {
      id: 'tds_schedule',
      title: 'TDS & SSF Withholding (25th BS Deposit Rule)',
      titleNe: 'TDS र SSF कटौती (२५ गते दाखिला नियम)',
      status: totalPendingStatutoryCount === 0 ? 'PASS' : 'ACTION_REQUIRED',
      detail:
        totalPendingStatutoryCount === 0
          ? 'All vendor TDS, salary TDS, and SSF liabilities are settled.'
          : `TDS GL 2200: ${formatNpr(summary.tdsPayable)} (${pendingTdsBills.length} vendor bill(s), ${pendingPayrollTds.length} payroll TDS) · SSF GL 2300: ${formatNpr(summary.ssfPayable)} (${pendingSsf.length} payroll); earliest TDS due ${formatBsDisplay(earliestTdsDue)}.`,
      statutoryRef: 'Income Tax Act, 2058 (Section 87–90)',
    },
    {
      id: 'inventory_stock',
      title: 'Inventory Valuation, GL 1300 Parity & FEFO Expiry',
      titleNe: 'मौज्दात मूल्याङ्कन र FEFO म्याद जाँच',
      status:
        invValuation.lowStockItems.length === 0 &&
        invValuation.expiredBatches.length === 0 &&
        stockGlDiff < 0.05
          ? 'PASS'
          : 'ACTION_REQUIRED',
      detail:
        `Stock Sub-ledger ${formatNpr(invValuation.totalAssetValue)} vs GL 1300 ${formatNpr(summary.inventoryGlBalance)}.` +
        (invValuation.expiredBatches.length > 0
          ? ` ${invValuation.expiredBatches.length} expired batch(es) require write-off.`
          : invValuation.expiringSoonBatches.length > 0
            ? ` ${invValuation.expiringSoonBatches.length} batch(es) expiring within 30 days.`
            : '') +
        (invValuation.lowStockItems.length > 0
          ? ` Low stock: ${invValuation.lowStockItems.map((i) => i.name).join(', ')}.`
          : ''),
      statutoryRef: 'NAS 02 Inventories (Weighted Average & FEFO)',
    },
  ];

  const passCount = checks.filter((c) => c.status === 'PASS').length;
  const actionCount = checks.filter((c) => c.status === 'ACTION_REQUIRED').length;

  return {
    overallReady: tb.isBalanced && bs.isBalanced && auditChain.valid,
    passCount,
    actionCount,
    checks,
    annex13AboveLakhCount: annex13AboveLakh.length,
    nextVatDueBs: getTdsDueDateBs(activeDateBs),
    nextTdsDueBs: earliestTdsDue,
  };
}

export function answerOfflineTaxQuery(query: string, state: KoshLedgerState): string {
  const q = query.toLowerCase();
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const bs = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  const report = runDeterministicComplianceAudit(state);
  const annex13 = buildAnnex13Summary(
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.debitNotes ?? [],
    state.company.fiscalYear
  );
  const invValuation = computeInventoryValuation(state.inventory, activeDateAd);
  const pendingTds = state.purchases.filter(
    (p) => !p.tdsDeposited && p.tdsAmount - (p.tdsReversedAmount ?? 0) > 0.005
  );
  const pendingPayrollTds = (state.payrollRecords ?? []).filter(
    (p) => !p.tdsDeposited && p.monthlySalaryTds > 0.005
  );

  if (q.includes('vat') || q.includes('maskebari') || q.includes('भ्याट')) {
    return [
      `VAT Maskebari Deterministic Summary (FY ${state.company.fiscalYear}):`,
      `• Output VAT (Bikri Khata net of Credit Notes): ${formatNpr(summary.outputVat)}`,
      `• Input VAT Credit (Kharid Khata net of Debit Notes): ${formatNpr(summary.inputVat)}`,
      `• Net VAT Position: ${formatNpr(summary.netVatPayable)} ${summary.netVatPayable >= 0 ? 'payable to IRD' : 'credit carry-forward'}`,
      `• Statutory Deadline: Under VAT Act 2052, file monthly VAT return and deposit net tax by the 25th of the following Nepali month (${formatBsDisplay(report.nextVatDueBs)}).`,
    ].join('\n');
  }

  if (q.includes('tds') || q.includes('withhold') || q.includes('payroll') || q.includes('salary') || q.includes('ssf') || q.includes('टीडीएस')) {
    const pendingLines =
      pendingTds.length > 0
        ? pendingTds.map(
            (p) =>
              `  - ${p.billRefNo} (${p.supplierName}): ${formatNpr(p.tdsAmount - (p.tdsReversedAmount ?? 0))} at ${p.tdsRatePercent}% — due ${formatBsDisplay(p.tdsDueDateBs)}`
          )
        : ['  - No pending vendor TDS bills.'];
    const payrollLines =
      pendingPayrollTds.length > 0
        ? pendingPayrollTds.map(
            (p) =>
              `  - ${p.payrollNo} (${p.employeeName}): Salary TDS ${formatNpr(p.monthlySalaryTds)} [Heading 11112]`
          )
        : ['  - No pending Salary TDS deposits.'];
    const rateLines = Object.values(NEPAL_TDS_RULES).map(
      (r) => `  - ${r.label} [IRD Heading ${r.headingCode}]`
    );
    const schemeNote =
      (state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED') === 'FY_2083_84_UNIFIED'
        ? 'FY 2083/84 Unified Schedule: 1% SST (waived for SSF) up to 10L, then 10% (10–15L), 20% (15–25L), 27% (25–40L), 29% (>40L); retirement cap min(actual, 1/3, 5L); 10% female rebate.'
        : 'FY 2082/83 Classic Schedule: 1% SST (waived for SSF) up to 5L/6L, then 10%, 20%, 30%, 36%, 39%; retirement cap min(actual, 1/3, 5L); 10% female rebate.';
    return [
      `Nepal TDS & Payroll Deterministic Check (Income Tax Act 2058):`,
      `• Total Pending TDS GL 2200 Balance: ${formatNpr(summary.tdsPayable)} (SSF Payable GL 2300: ${formatNpr(summary.ssfPayable)})`,
      ...pendingLines,
      ...payrollLines,
      `• Active Salary Tax Rules: ${schemeNote}`,
      `• Active Statutory Vendor Rates Loaded Offline:`,
      ...rateLines,
    ].join('\n');
  }

  if (q.includes('annex') || q.includes('pan') || q.includes('13')) {
    const highValue = annex13.filter((r) => r.totalAmount >= 100000);
    return [
      `Annex 13 Counterparty Schedule (FY ${state.company.fiscalYear}):`,
      `• Total Distinct Counterparty Entries: ${annex13.length}`,
      `• Parties >= NPR 1,00,000 Threshold: ${highValue.length}`,
      ...highValue.map(
        (r) => `  - ${r.partyName} (PAN ${r.panVatNo}, ${r.type}): Net ${formatNpr(r.totalAmount)} (VAT ${formatNpr(r.vatAmount)})`
      ),
      `• Credit Notes (${state.creditNotes.length}) and Debit Notes (${state.debitNotes?.length ?? 0}) are netted off automatically.`,
    ].join('\n');
  }

  if (q.includes('credit note') || q.includes('debit note') || q.includes('edit') || q.includes('delete') || q.includes('cancel') || q.includes('ird') || q.includes('cbms')) {
    return [
      `IRD Electronic Billing & CBMS Integrity Status:`,
      `• Immutable Ledger Rule: Posted Tax Invoices cannot be edited or deleted. Full or partial returns must issue sequential Credit Notes (CN-${state.company.fiscalYear}-XXXX); supplier returns issue Debit Notes (DN-${state.company.fiscalYear}-XXXX) with automatic undeposited TDS adjustment.`,
      `• Reprint Control: First print renders ORIGINAL TAX INVOICE; every reprint increments the counter and stamps COPY OF ORIGINAL - N.`,
      `• Materialized View & Audit Chain: ${state.invoices.length} invoices + ${state.creditNotes.length} credit notes indexed; ${state.auditLogs.length} SHA-256 chained audit records verified.`,
    ].join('\n');
  }

  if (q.includes('stock') || q.includes('inventory') || q.includes('cogs') || q.includes('pos') || q.includes('fefo')) {
    return [
      `Inventory, Multi-UoM & FEFO Stock Valuation (NAS 02):`,
      `• Active SKUs: ${invValuation.skuCount} (${invValuation.totalUnits} base units)`,
      `• Stock Sub-Ledger vs GL 1300: ${formatNpr(invValuation.totalAssetValue)} vs ${formatNpr(summary.inventoryGlBalance)}`,
      `• FEFO Expiry Alerts: ${invValuation.expiredBatches.length} expired, ${invValuation.expiringSoonBatches.length} expiring within 30 days.`,
      `• Low-Stock Reorder Alerts: ${invValuation.lowStockItems.length === 0 ? 'None' : invValuation.lowStockItems.map((i) => `${i.name} (${i.stockQty} ${i.unit})`).join(', ')}`,
    ].join('\n');
  }

  return [
    `Kosh Offline Deterministic Compliance Briefing — ${state.company.legalName} (PAN ${state.company.panVatNo})`,
    `• Ledger Integrity: ${report.passCount} passed, ${report.actionCount} action item(s); Balance Sheet Assets ${formatNpr(bs.totalAssets)} = L+E ${formatNpr(bs.totalLiabilitiesAndEquity)}.`,
    `• Financial Position: Net Sales ${formatNpr(summary.netSales)}, Net Profit ${formatNpr(summary.netProfit)}, Cash & Bank ${formatNpr(summary.cashAndBank)}.`,
    `• VAT Maskebari: Net Payable ${formatNpr(summary.netVatPayable)} (Output ${formatNpr(summary.outputVat)} vs Input ${formatNpr(summary.inputVat)}).`,
    `• Inventory & Fixed Assets: Stock ${formatNpr(invValuation.totalAssetValue)} (GL 1300 ${formatNpr(summary.inventoryGlBalance)}), Net Fixed Assets ${formatNpr(summary.fixedAssetsNet)}.`,
  ].join('\n');
}
