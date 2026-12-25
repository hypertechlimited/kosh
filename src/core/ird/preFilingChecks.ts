import { roundPaisa } from '../ledger/constantsAndGuards';
import type { NavSection } from '../navigation';
import type { KoshLedgerState, Language } from '../types';

export type PreFilingAnnex = 'ANNEX_5' | 'ANNEX_7' | 'ANNEX_13';
export type PreFilingSeverity = 'blocker' | 'warning';

export interface PreFilingIssue {
  id: string;
  annex: PreFilingAnnex;
  severity: PreFilingSeverity;
  code: string;
  titleEn: string;
  titleNe: string;
  detailEn: string;
  detailNe: string;
  entityType: 'invoice' | 'purchase' | 'party' | 'credit_note' | 'debit_note';
  entityId: string;
  docRef: string;
  targetSection: NavSection;
  targetSubTab?: string;
}

export interface PreFilingAnnexSummary {
  annex: PreFilingAnnex;
  labelEn: string;
  labelNe: string;
  blockerCount: number;
  warningCount: number;
  totalCount: number;
  status: 'ready' | 'attention' | 'blocker';
}

export interface PreFilingReport {
  fiscalYear: string;
  issues: PreFilingIssue[];
  annexSummaries: PreFilingAnnexSummary[];
  blockerCount: number;
  warningCount: number;
  totalCount: number;
  isFilingReady: boolean;
  issuesByInvoiceId: Record<string, PreFilingIssue[]>;
  issuesByPurchaseId: Record<string, PreFilingIssue[]>;
  issuesByPartyId: Record<string, PreFilingIssue[]>;
}

const VALID_PAN_RE = /^\d{9}$/;
const ANNEX_13_DISCLOSURE_THRESHOLD_NPR = 100_000;
const TAX_TOLERANCE_NPR = 0.05;

function pushToMap(map: Record<string, PreFilingIssue[]>, key: string, issue: PreFilingIssue) {
  if (!map[key]) map[key] = [];
  map[key].push(issue);
}

function parseBillSequence(billNo: string): { prefix: string; seq: number } | null {
  const match = /^(.*)-(\d+)$/.exec(billNo.trim());
  if (!match) return null;
  return { prefix: match[1], seq: Number(match[2]) };
}

/**
 * Deterministic IRD Nepal pre-filing validation across:
 * - Annex 5 (Sales Register / बिक्री खाता)
 * - Annex 7 (Purchase Register / खरिद खाता)
 * - Annex 13 (Party-wise Disclosure Summary / अनुसूची १३)
 */
export function runPreFilingChecks(
  state: KoshLedgerState,
  fiscalYearOverride?: string
): PreFilingReport {
  const fiscalYear = fiscalYearOverride ?? state.company.fiscalYear;
  const issues: PreFilingIssue[] = [];
  const issuesByInvoiceId: Record<string, PreFilingIssue[]> = {};
  const issuesByPurchaseId: Record<string, PreFilingIssue[]> = {};
  const issuesByPartyId: Record<string, PreFilingIssue[]> = {};

  const fyInvoices = state.invoices.filter((i) => i.fiscalYear === fiscalYear);
  const fyPurchases = state.purchases.filter((p) => p.fiscalYear === fiscalYear);
  const fyCreditNotes = state.creditNotes.filter((c) => c.fiscalYear === fiscalYear);
  const fyDebitNotes = (state.debitNotes ?? []).filter((d) => d.fiscalYear === fiscalYear);

  // ── ANNEX 5: SALES REGISTER ──────────────────────────────────────────
  const seenBillNos = new Map<string, string>();
  const seqByPrefix = new Map<string, { seq: number; billNo: string; id: string }[]>();

  for (const inv of fyInvoices) {
    // 1. Duplicate bill number
    if (seenBillNos.has(inv.billNo)) {
      const issue: PreFilingIssue = {
        id: `a5-dup-${inv.id}`,
        annex: 'ANNEX_5',
        severity: 'blocker',
        code: 'DUP_BILL_NO',
        titleEn: 'Duplicate Invoice Number',
        titleNe: 'दोहोरिएको बीजक नम्बर',
        detailEn: `Bill ${inv.billNo} appears more than once in FY ${fiscalYear}.`,
        detailNe: `बीजक ${inv.billNo} आ.व. ${fiscalYear} मा एकपटक भन्दा बढी देखियो।`,
        entityType: 'invoice',
        entityId: inv.id,
        docRef: inv.billNo,
        targetSection: 'invoices',
      };
      issues.push(issue);
      pushToMap(issuesByInvoiceId, inv.id, issue);
    } else {
      seenBillNos.set(inv.billNo, inv.id);
    }

    // Track serial sequence per prefix
    const parsedSeq = parseBillSequence(inv.billNo);
    if (parsedSeq) {
      const list = seqByPrefix.get(parsedSeq.prefix) ?? [];
      list.push({ seq: parsedSeq.seq, billNo: inv.billNo, id: inv.id });
      seqByPrefix.set(parsedSeq.prefix, list);
    }

    // 2. Customer PAN format (when provided)
    const cleanPan = (inv.customerPan ?? '').trim();
    if (cleanPan.length > 0 && !VALID_PAN_RE.test(cleanPan)) {
      const issue: PreFilingIssue = {
        id: `a5-pan-fmt-${inv.id}`,
        annex: 'ANNEX_5',
        severity: 'blocker',
        code: 'INVALID_BUYER_PAN',
        titleEn: 'Invalid Buyer PAN Format',
        titleNe: 'खरिदकर्ताको PAN नम्बर अमान्य',
        detailEn: `${inv.billNo} has buyer PAN "${cleanPan}" instead of 9 digits.`,
        detailNe: `${inv.billNo} मा खरिदकर्ताको PAN "${cleanPan}" ९ अंकको छैन।`,
        entityType: 'invoice',
        entityId: inv.id,
        docRef: inv.billNo,
        targetSection: 'invoices',
      };
      issues.push(issue);
      pushToMap(issuesByInvoiceId, inv.id, issue);
    }

    // 3. Missing PAN on high-value credit/B2B invoices
    if (
      cleanPan.length === 0 &&
      inv.paymentMode === 'UDHARO_CREDIT' &&
      inv.totalAmount >= 10_000 &&
      !inv.isAbbreviatedTaxInvoice
    ) {
      const issue: PreFilingIssue = {
        id: `a5-pan-req-${inv.id}`,
        annex: 'ANNEX_5',
        severity: 'warning',
        code: 'MISSING_BUYER_PAN_B2B',
        titleEn: 'Missing Buyer PAN on Credit Bill',
        titleNe: 'उधारो बिलमा खरिदकर्ताको PAN छुटेको',
        detailEn: `${inv.billNo} (NPR ${inv.totalAmount.toFixed(2)}) has no buyer PAN for Annex 5.`,
        detailNe: `${inv.billNo} (रु ${inv.totalAmount.toFixed(2)}) मा अनुसूची ५ को लागि खरिदकर्ताको PAN छैन।`,
        entityType: 'invoice',
        entityId: inv.id,
        docRef: inv.billNo,
        targetSection: 'invoices',
      };
      issues.push(issue);
      pushToMap(issuesByInvoiceId, inv.id, issue);
    }

    // 4. VAT 13% calculation parity
    const expectedVat = roundPaisa(inv.taxableAmount * 0.13);
    if (Math.abs(inv.vatAmount - expectedVat) > TAX_TOLERANCE_NPR) {
      const issue: PreFilingIssue = {
        id: `a5-vat-math-${inv.id}`,
        annex: 'ANNEX_5',
        severity: 'blocker',
        code: 'SALES_VAT_MISMATCH',
        titleEn: 'Sales VAT 13% Mismatch',
        titleNe: 'बिक्री भ्याट १३% नमिलेको',
        detailEn: `${inv.billNo}: recorded VAT ${inv.vatAmount.toFixed(2)} vs expected ${expectedVat.toFixed(2)}.`,
        detailNe: `${inv.billNo}: दर्ता भ्याट ${inv.vatAmount.toFixed(2)} तर अपेक्षित ${expectedVat.toFixed(2)} छ।`,
        entityType: 'invoice',
        entityId: inv.id,
        docRef: inv.billNo,
        targetSection: 'invoices',
      };
      issues.push(issue);
      pushToMap(issuesByInvoiceId, inv.id, issue);
    }

    // 5. Total invoice math parity
    const expectedTotal = roundPaisa(
      inv.taxableAmount +
        inv.nonTaxableAmount +
        inv.vatAmount +
        (inv.exciseAmount ?? 0) +
        (inv.hstAmount ?? 0) +
        (inv.esfAmount ?? 0)
    );
    if (Math.abs(inv.totalAmount - expectedTotal) > TAX_TOLERANCE_NPR) {
      const issue: PreFilingIssue = {
        id: `a5-tot-math-${inv.id}`,
        annex: 'ANNEX_5',
        severity: 'blocker',
        code: 'SALES_TOTAL_MISMATCH',
        titleEn: 'Invoice Total Arithmetic Drift',
        titleNe: 'बीजक कुल रकममा फरक',
        detailEn: `${inv.billNo}: total ${inv.totalAmount.toFixed(2)} vs components ${expectedTotal.toFixed(2)}.`,
        detailNe: `${inv.billNo}: कुल रकम ${inv.totalAmount.toFixed(2)} तर जोडफल ${expectedTotal.toFixed(2)} छ।`,
        entityType: 'invoice',
        entityId: inv.id,
        docRef: inv.billNo,
        targetSection: 'invoices',
      };
      issues.push(issue);
      pushToMap(issuesByInvoiceId, inv.id, issue);
    }

    // 6. Pending CBMS sync
    if (inv.cbmsStatus === 'PENDING_SYNC') {
      const issue: PreFilingIssue = {
        id: `a5-cbms-${inv.id}`,
        annex: 'ANNEX_5',
        severity: 'warning',
        code: 'CBMS_PENDING_SYNC',
        titleEn: 'Pending CBMS Sync',
        titleNe: 'CBMS सिंक बाँकी',
        detailEn: `${inv.billNo} is queued locally and has not been acknowledged by CBMS.`,
        detailNe: `${inv.billNo} स्थानीय क्युमा छ र CBMS मा सिंक हुन बाँकी छ।`,
        entityType: 'invoice',
        entityId: inv.id,
        docRef: inv.billNo,
        targetSection: 'compliance',
        targetSubTab: 'materialized',
      };
      issues.push(issue);
      pushToMap(issuesByInvoiceId, inv.id, issue);
    }
  }

  // Serial gap check per prefix
  for (const [prefix, entries] of seqByPrefix.entries()) {
    const sorted = [...entries].sort((a, b) => a.seq - b.seq);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1].seq;
      const curr = sorted[i].seq;
      if (curr > prev + 1) {
        const issue: PreFilingIssue = {
          id: `a5-gap-${prefix}-${prev}-${curr}`,
          annex: 'ANNEX_5',
          severity: 'warning',
          code: 'SERIAL_SEQUENCE_GAP',
          titleEn: 'Invoice Serial Gap Detected',
          titleNe: 'बीजक क्रम संख्यामा खालीपन',
          detailEn: `Gap between ${sorted[i - 1].billNo} and ${sorted[i].billNo} (missing ${curr - prev - 1} serial(s)).`,
          detailNe: `${sorted[i - 1].billNo} र ${sorted[i].billNo} बीच ${curr - prev - 1} क्रम संख्या छुटेको छ।`,
          entityType: 'invoice',
          entityId: sorted[i].id,
          docRef: sorted[i].billNo,
          targetSection: 'invoices',
        };
        issues.push(issue);
        pushToMap(issuesByInvoiceId, sorted[i].id, issue);
      }
    }
  }

  // Pending CBMS credit notes
  for (const cn of fyCreditNotes) {
    if (cn.cbmsStatus === 'PENDING_SYNC') {
      issues.push({
        id: `a5-cn-cbms-${cn.id}`,
        annex: 'ANNEX_5',
        severity: 'warning',
        code: 'CN_CBMS_PENDING',
        titleEn: 'Credit Note Pending CBMS Sync',
        titleNe: 'क्रेडिट नोट CBMS सिंक बाँकी',
        detailEn: `${cn.creditNoteNo} awaits CBMS synchronization.`,
        detailNe: `${cn.creditNoteNo} CBMS मा सिंक हुन बाँकी छ।`,
        entityType: 'credit_note',
        entityId: cn.id,
        docRef: cn.creditNoteNo,
        targetSection: 'compliance',
        targetSubTab: 'materialized',
      });
    }
  }

  // ── ANNEX 7: PURCHASE REGISTER ───────────────────────────────────────
  const seenSupplierBills = new Map<string, string>();
  const purchaseById = new Map(fyPurchases.map((p) => [p.id, p]));

  for (const pur of fyPurchases) {
    const cleanPan = (pur.supplierPan ?? '').trim();
    if (cleanPan.length > 0 && !VALID_PAN_RE.test(cleanPan)) {
      const issue: PreFilingIssue = {
        id: `a7-pan-fmt-${pur.id}`,
        annex: 'ANNEX_7',
        severity: 'blocker',
        code: 'INVALID_SUPPLIER_PAN',
        titleEn: 'Invalid Supplier PAN Format',
        titleNe: 'आपूर्तिकर्ताको PAN नम्बर अमान्य',
        detailEn: `${pur.billRefNo} has supplier PAN "${cleanPan}" instead of 9 digits.`,
        detailNe: `${pur.billRefNo} मा आपूर्तिकर्ताको PAN "${cleanPan}" ९ अंकको छैन।`,
        entityType: 'purchase',
        entityId: pur.id,
        docRef: pur.billRefNo,
        targetSection: 'purchases',
      };
      issues.push(issue);
      pushToMap(issuesByPurchaseId, pur.id, issue);
    }

    // Missing PAN on VAT-claim purchase
    if (pur.vatAmount > 0 && cleanPan.length === 0) {
      const issue: PreFilingIssue = {
        id: `a7-pan-vat-${pur.id}`,
        annex: 'ANNEX_7',
        severity: 'blocker',
        code: 'MISSING_SUPPLIER_PAN_VAT',
        titleEn: 'VAT Claim Missing Supplier PAN',
        titleNe: 'भ्याट दाबीमा आपूर्तिकर्ताको PAN छुटेको',
        detailEn: `${pur.billRefNo} claims NPR ${pur.vatAmount.toFixed(2)} input VAT without a supplier PAN.`,
        detailNe: `${pur.billRefNo} मा आपूर्तिकर्ताको PAN बिना रु ${pur.vatAmount.toFixed(2)} खरिद भ्याट दाबी गरिएको छ।`,
        entityType: 'purchase',
        entityId: pur.id,
        docRef: pur.billRefNo,
        targetSection: 'purchases',
      };
      issues.push(issue);
      pushToMap(issuesByPurchaseId, pur.id, issue);
    }

    // Duplicate supplier invoice number for same supplier
    const normalizedInvNo = pur.supplierInvoiceNo.trim().toUpperCase();
    if (normalizedInvNo) {
      const dupKey = `${cleanPan || pur.partyId}::${normalizedInvNo}`;
      if (seenSupplierBills.has(dupKey)) {
        const issue: PreFilingIssue = {
          id: `a7-dup-${pur.id}`,
          annex: 'ANNEX_7',
          severity: 'warning',
          code: 'DUP_SUPPLIER_BILL',
          titleEn: 'Possible Duplicate Supplier Bill',
          titleNe: 'दोहोरिएको आपूर्तिकर्ता बिल हुन सक्छ',
          detailEn: `Supplier invoice "${pur.supplierInvoiceNo}" already appears on ${seenSupplierBills.get(dupKey)}.`,
          detailNe: `आपूर्तिकर्ता बिल "${pur.supplierInvoiceNo}" पहिले नै ${seenSupplierBills.get(dupKey)} मा दर्ता छ।`,
          entityType: 'purchase',
          entityId: pur.id,
          docRef: pur.billRefNo,
          targetSection: 'purchases',
        };
        issues.push(issue);
        pushToMap(issuesByPurchaseId, pur.id, issue);
      } else {
        seenSupplierBills.set(dupKey, pur.billRefNo);
      }
    }

    // Input VAT math parity (when VAT is claimed and no mixed non-VAT lines)
    if (pur.vatAmount > 0 && !pur.lines?.some((l) => l.isVatApplicable === false)) {
      const expectedVat = roundPaisa(pur.baseAmount * 0.13);
      if (Math.abs(pur.vatAmount - expectedVat) > TAX_TOLERANCE_NPR) {
        const issue: PreFilingIssue = {
          id: `a7-vat-math-${pur.id}`,
          annex: 'ANNEX_7',
          severity: 'blocker',
          code: 'PURCHASE_VAT_MISMATCH',
          titleEn: 'Purchase Input VAT Mismatch',
          titleNe: 'खरिद भ्याट १३% नमिलेको',
          detailEn: `${pur.billRefNo}: recorded VAT ${pur.vatAmount.toFixed(2)} vs expected ${expectedVat.toFixed(2)}.`,
          detailNe: `${pur.billRefNo}: दर्ता भ्याट ${pur.vatAmount.toFixed(2)} तर अपेक्षित ${expectedVat.toFixed(2)} छ।`,
          entityType: 'purchase',
          entityId: pur.id,
          docRef: pur.billRefNo,
          targetSection: 'purchases',
        };
        issues.push(issue);
        pushToMap(issuesByPurchaseId, pur.id, issue);
      }
    }

    // Undeposited TDS warning
    if (!pur.tdsDeposited && pur.tdsAmount > 0.01) {
      const issue: PreFilingIssue = {
        id: `a7-tds-due-${pur.id}`,
        annex: 'ANNEX_7',
        severity: 'warning',
        code: 'TDS_NOT_DEPOSITED',
        titleEn: 'TDS Deposit Pending',
        titleNe: 'TDS दाखिला बाँकी',
        detailEn: `${pur.billRefNo}: NPR ${pur.tdsAmount.toFixed(2)} TDS due by ${pur.tdsDueDateBs} BS.`,
        detailNe: `${pur.billRefNo}: रु ${pur.tdsAmount.toFixed(2)} TDS ${pur.tdsDueDateBs} भित्र दाखिला गर्न बाँकी छ।`,
        entityType: 'purchase',
        entityId: pur.id,
        docRef: pur.billRefNo,
        targetSection: 'purchases',
        targetSubTab: 'tds',
      };
      issues.push(issue);
      pushToMap(issuesByPurchaseId, pur.id, issue);
    }
  }

  // Debit note sanity check against original purchase gross
  for (const dn of fyDebitNotes) {
    const orig = purchaseById.get(dn.originalPurchaseId);
    if (orig && (orig.returnedAmount ?? 0) > orig.grossAmount + TAX_TOLERANCE_NPR) {
      issues.push({
        id: `a7-dn-over-${dn.id}`,
        annex: 'ANNEX_7',
        severity: 'blocker',
        code: 'DEBIT_NOTE_OVER_BILL',
        titleEn: 'Debit Note Exceeds Bill Total',
        titleNe: 'डेबिट नोट मूल बिलभन्दा बढी',
        detailEn: `${dn.debitNoteNo} pushed returns above ${orig.billRefNo} total.`,
        detailNe: `${dn.debitNoteNo} को कारण फिर्ता रकम ${orig.billRefNo} को कुल रकमभन्दा बढी भयो।`,
        entityType: 'debit_note',
        entityId: dn.id,
        docRef: dn.debitNoteNo,
        targetSection: 'purchases',
      });
    }
  }

  // ── ANNEX 13: PARTY-WISE SUMMARY ─────────────────────────────────────
  const partyTurnover = new Map<string, number>();
  for (const inv of fyInvoices) {
    if (inv.status === 'REVERSED') continue;
    partyTurnover.set(inv.partyId, (partyTurnover.get(inv.partyId) ?? 0) + inv.totalAmount);
  }
  for (const pur of fyPurchases) {
    partyTurnover.set(pur.partyId, (partyTurnover.get(pur.partyId) ?? 0) + pur.grossAmount);
  }

  for (const party of state.parties) {
    const turnover = partyTurnover.get(party.id) ?? 0;
    const cleanPan = (party.panVatNo ?? '').trim();

    if (cleanPan.length > 0 && !VALID_PAN_RE.test(cleanPan)) {
      const issue: PreFilingIssue = {
        id: `a13-pan-fmt-${party.id}`,
        annex: 'ANNEX_13',
        severity: 'blocker',
        code: 'INVALID_PARTY_PAN',
        titleEn: 'Invalid Party PAN in Master',
        titleNe: 'असामी खातामा PAN नम्बर अमान्य',
        detailEn: `${party.name} has PAN "${cleanPan}" (must be 9 digits for Annex 13).`,
        detailNe: `${party.name} को PAN "${cleanPan}" अनुसूची १३ का लागि ९ अंकको हुनुपर्छ।`,
        entityType: 'party',
        entityId: party.id,
        docRef: party.name,
        targetSection: 'udharo',
        targetSubTab: 'parties',
      };
      issues.push(issue);
      pushToMap(issuesByPartyId, party.id, issue);
    } else if (turnover >= ANNEX_13_DISCLOSURE_THRESHOLD_NPR && cleanPan.length === 0) {
      const issue: PreFilingIssue = {
        id: `a13-pan-req-${party.id}`,
        annex: 'ANNEX_13',
        severity: 'warning',
        code: 'MISSING_ANNEX13_PAN',
        titleEn: 'Annex 13 Threshold Reached Without PAN',
        titleNe: 'अनुसूची १३ सीमा नाघ्दा PAN नभएको',
        detailEn: `${party.name} has NPR ${turnover.toFixed(2)} annual turnover (≥ NPR 1,00,000) without a 9-digit PAN.`,
        detailNe: `${party.name} को वार्षिक कारोबार रु ${turnover.toFixed(2)} (≥ रु १,००,०००) छ तर PAN छैन।`,
        entityType: 'party',
        entityId: party.id,
        docRef: party.name,
        targetSection: 'udharo',
        targetSubTab: 'parties',
      };
      issues.push(issue);
      pushToMap(issuesByPartyId, party.id, issue);
    }
  }

  const annexDefs: Array<{ annex: PreFilingAnnex; labelEn: string; labelNe: string }> = [
    { annex: 'ANNEX_5', labelEn: 'Annex 5 · Sales Register', labelNe: 'अनुसूची ५ · बिक्री खाता' },
    { annex: 'ANNEX_7', labelEn: 'Annex 7 · Purchase Register', labelNe: 'अनुसूची ७ · खरिद खाता' },
    { annex: 'ANNEX_13', labelEn: 'Annex 13 · Party Summary', labelNe: 'अनुसूची १३ · पार्टी विवरण' },
  ];

  const annexSummaries: PreFilingAnnexSummary[] = annexDefs.map((def) => {
    const group = issues.filter((i) => i.annex === def.annex);
    const blockerCount = group.filter((i) => i.severity === 'blocker').length;
    const warningCount = group.filter((i) => i.severity === 'warning').length;
    return {
      ...def,
      blockerCount,
      warningCount,
      totalCount: group.length,
      status: blockerCount > 0 ? 'blocker' : warningCount > 0 ? 'attention' : 'ready',
    };
  });

  const blockerCount = issues.filter((i) => i.severity === 'blocker').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    fiscalYear,
    issues,
    annexSummaries,
    blockerCount,
    warningCount,
    totalCount: issues.length,
    isFilingReady: blockerCount === 0,
    issuesByInvoiceId,
    issuesByPurchaseId,
    issuesByPartyId,
  };
}

export function getPreFilingIssueTitle(issue: PreFilingIssue, language: Language): string {
  return language === 'ne' ? issue.titleNe : issue.titleEn;
}

export function getPreFilingIssueDetail(issue: PreFilingIssue, language: Language): string {
  return language === 'ne' ? issue.detailNe : issue.detailEn;
}
