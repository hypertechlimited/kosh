/**
 * IRD Field-Inspection Rehearsal Engine.
 * Runs deterministic, offline audit checks aligned with docs/CBMS_READINESS.md
 * without ever fabricating CBMS sync acknowledgements.
 */
import { roundPaisa } from '../doubleEntry';
import { computeTrialBalance } from '../ledger/statements';
import { verifyAuditChain } from './auditAndSeq';
import { detectCrossTerminalBillCollisions } from './billSeriesPartition';
import type { KoshLedgerState } from '../types';

export type RehearsalStatus = 'PASS' | 'WARN' | 'FAIL';

export interface RehearsalCheckItem {
  readonly id: string;
  readonly titleEn: string;
  readonly titleNe: string;
  readonly status: RehearsalStatus;
  readonly detailEn: string;
  readonly detailNe: string;
  readonly targetSection?: 'settings' | 'invoices' | 'reports' | 'compliance';
  readonly targetSubTab?: string;
}

export interface RehearsalReport {
  readonly checkedAtIso: string;
  readonly fiscalYear: string;
  readonly passCount: number;
  readonly warnCount: number;
  readonly failCount: number;
  readonly items: readonly RehearsalCheckItem[];
}

export function runIrdInspectionRehearsal(
  state: KoshLedgerState,
  nowIso: string = new Date().toISOString()
): RehearsalReport {
  const items: RehearsalCheckItem[] = [];

  // 1. Company PAN/VAT 9-digit validity
  const cleanPan = (state.company.panVatNo ?? '').trim();
  const panValid = /^\d{9}$/.test(cleanPan);
  items.push({
    id: 'company-pan',
    titleEn: 'Seller 9-Digit PAN / VAT Registration',
    titleNe: 'बिक्रेताको ९-अंकीय प्यान / भ्याट दर्ता',
    status: panValid ? 'PASS' : 'FAIL',
    detailEn: panValid
      ? `Verified PAN ${cleanPan} on seller profile.`
      : `PAN "${cleanPan || 'empty'}" must be exactly 9 digits before IRD inspection.`,
    detailNe: panValid
      ? `बिक्रेता प्यान ${cleanPan} प्रमाणित छ।`
      : 'निरिक्षण अघि प्यान नम्बर ठ्याक्कै ९ अंकको हुनुपर्छ।',
    targetSection: 'settings',
    targetSubTab: 'business',
  });

  // 2. Duplicate / colliding invoice numbers
  const billNos = state.invoices.map((i) => i.billNo);
  const duplicates = detectCrossTerminalBillCollisions(billNos);
  items.push({
    id: 'bill-continuity',
    titleEn: 'Invoice Number Uniqueness',
    titleNe: 'बीजक नम्बर अद्वितीयता',
    status: duplicates.length === 0 ? 'PASS' : 'FAIL',
    detailEn:
      duplicates.length === 0
        ? `Checked ${billNos.length} issued invoice(s); zero duplicates detected.`
        : `Duplicate bill number(s) found: ${duplicates.slice(0, 5).join(', ')}.`,
    detailNe:
      duplicates.length === 0
        ? `${billNos.length} बीजक जाँचियो; दोहोरिएको नम्बर छैन।`
        : `दोहोरिएको बीजक नम्बर भेटियो: ${duplicates.slice(0, 5).join(', ')}।`,
    targetSection: 'invoices',
  });

  // 3. Buyer PAN enforcement for invoices > NPR 10,000
  const missingBuyerPan = state.invoices.filter((inv) => {
    const pan = (inv.customerPan ?? '').trim();
    return inv.totalAmount > 10000 && !/^\d{9}$/.test(pan);
  });
  items.push({
    id: 'buyer-pan-threshold',
    titleEn: 'Buyer PAN on Bills Above NPR 10,000',
    titleNe: 'रू १०,००० माथिका बिलमा क्रेताको प्यान',
    status: missingBuyerPan.length === 0 ? 'PASS' : 'WARN',
    detailEn:
      missingBuyerPan.length === 0
        ? 'All invoices above NPR 10,000 include a valid 9-digit buyer PAN.'
        : `${missingBuyerPan.length} invoice(s) exceed NPR 10,000 without a 9-digit buyer PAN.`,
    detailNe:
      missingBuyerPan.length === 0
        ? 'रू १०,००० माथिका सबै बिलमा मान्य प्यान छ।'
        : `${missingBuyerPan.length} बिलमा ९-अंकीय क्रेता प्यान छैन।`,
    targetSection: 'invoices',
  });

  // 4. Arithmetic consistency across invoices (Taxable + Exempt + VAT + Excise/HST/ESF = Total)
  const mathMismatch = state.invoices.filter((inv) => {
    const taxable = Number.isFinite(inv.taxableAmount) ? inv.taxableAmount : 0;
    const exempt = Number.isFinite(inv.nonTaxableAmount) ? inv.nonTaxableAmount : 0;
    const vat = Number.isFinite(inv.vatAmount) ? inv.vatAmount : 0;
    const excise = Number.isFinite(inv.exciseAmount) ? (inv.exciseAmount ?? 0) : 0;
    const hst = Number.isFinite(inv.hstAmount) ? (inv.hstAmount ?? 0) : 0;
    const esf = Number.isFinite(inv.esfAmount) ? (inv.esfAmount ?? 0) : 0;
    const computed = roundPaisa(taxable + exempt + vat + excise + hst + esf);
    return Math.abs(computed - roundPaisa(inv.totalAmount)) > 0.01;
  });
  items.push({
    id: 'invoice-arithmetic',
    titleEn: 'Invoice Tax & Total Arithmetic Parity',
    titleNe: 'बीजक कर र जम्मा रकम गणितीय शुद्धता',
    status: mathMismatch.length === 0 ? 'PASS' : 'FAIL',
    detailEn:
      mathMismatch.length === 0
        ? `All ${state.invoices.length} invoice(s) satisfy taxable + exempt + VAT = total (±0.01).`
        : `${mathMismatch.length} invoice(s) show rounding or sum variance.`,
    detailNe:
      mathMismatch.length === 0
        ? `सबै ${state.invoices.length} बीजकको जोडफाँट मिल्यो।`
        : `${mathMismatch.length} बीजकमा रकम फरक देखियो।`,
    targetSection: 'compliance',
    targetSubTab: 'prefiling',
  });

  // 5. Trial Balance equality (DR === CR)
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const tbDiff = roundPaisa(Math.abs(tb.totalDebit - tb.totalCredit));
  items.push({
    id: 'trial-balance-eq',
    titleEn: 'Double-Entry Trial Balance Equality',
    titleNe: 'सन्तुलन परीक्षण (डेबिट = क्रेडिट)',
    status: tb.isBalanced ? 'PASS' : 'FAIL',
    detailEn: tb.isBalanced
      ? `Balanced at ${tb.rows.length} active account(s) (DR ${tb.totalDebit.toFixed(2)} = CR ${tb.totalCredit.toFixed(2)}).`
      : `Out of balance by NPR ${tbDiff.toFixed(2)}.`,
    detailNe: tb.isBalanced
      ? 'ट्रायल ब्यालेन्स पूर्ण रूपमा सन्तुलित छ।'
      : `रू ${tbDiff.toFixed(2)} को असन्तुलन भेटियो।`,
    targetSection: 'reports',
    targetSubTab: 'trial',
  });

  // 6. Tamper-evident SHA-256 audit hash chain
  const auditCheck = verifyAuditChain(state.auditLogs);
  items.push({
    id: 'audit-chain',
    titleEn: 'SHA-256 Audit Log Hash Chain',
    titleNe: 'SHA-256 अडिट लग ह्यास चेन',
    status: auditCheck.valid ? 'PASS' : 'FAIL',
    detailEn: auditCheck.valid
      ? `${auditCheck.checkedCount} audit entry(ies) verified with zero tampering.`
      : `Chain break detected at sequence #${auditCheck.brokenAtSeq}.`,
    detailNe: auditCheck.valid
      ? `${auditCheck.checkedCount} अडिट अभिलेख सुरक्षित प्रमाणित भए।`
      : `क्रम संख्या #${auditCheck.brokenAtSeq} मा ह्यास बेमेल भेटियो।`,
    targetSection: 'compliance',
    targetSubTab: 'audit',
  });

  // 7. Honest CBMS Queue Disclosure (never fabricate SYNCED status)
  const pendingBills = state.invoices.filter((i) => i.cbmsStatus !== 'SYNCED');
  const fakeAckHits = state.invoices.filter(
    (i) => i.cbmsStatus === 'SYNCED' && typeof i.cbmsAckId === 'string' && i.cbmsAckId.startsWith('CBMS-ACK-')
  );
  items.push({
    id: 'cbms-honesty',
    titleEn: 'CBMS Synchronization Honesty & Queue',
    titleNe: 'CBMS सिंक प्रमाणिकता र अफलाइन लाम',
    status: fakeAckHits.length > 0 ? 'FAIL' : pendingBills.length > 0 ? 'WARN' : 'PASS',
    detailEn:
      fakeAckHits.length > 0
        ? `${fakeAckHits.length} invoice(s) contain placeholder acknowledgement IDs.`
        : pendingBills.length > 0
          ? `${pendingBills.length} invoice(s) honestly held in offline CBMS queue pending IRD sandbox/live relay.`
          : 'Zero unsent bills or placeholder acknowledgements.',
    detailNe:
      fakeAckHits.length > 0
        ? `${fakeAckHits.length} बीजकमा नक्कली सिंक नम्बर भेटियो।`
        : pendingBills.length > 0
          ? `${pendingBills.length} बीजक अफलाइन CBMS लाममा सुरक्षित छन्।`
          : 'सबै बीजक स्पष्ट स्थितिमा छन्।',
    targetSection: 'compliance',
    targetSubTab: 'materialized',
  });

  const passCount = items.filter((i) => i.status === 'PASS').length;
  const warnCount = items.filter((i) => i.status === 'WARN').length;
  const failCount = items.filter((i) => i.status === 'FAIL').length;

  return {
    checkedAtIso: nowIso,
    fiscalYear: state.company.fiscalYear,
    passCount,
    warnCount,
    failCount,
    items,
  };
}
