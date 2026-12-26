import { getDueRecurringTemplates, getExpiryActionQueue } from './automationEngine';
import { resolveActiveDateAd } from './bikramSambat';
import { computeTrialBalance, computeMonthlyVatMaskebari } from './doubleEntry';
import { verifyAuditChain } from './irdEngine';
import { runPreFilingChecks } from './ird/preFilingChecks';
import type { NavSection } from './navigation';
import type { KoshLedgerState } from './types';

export type CloseCheckStatus = 'ready' | 'attention' | 'blocker';

export interface CloseChecklistItem {
  id: string;
  titleEn: string;
  titleNe: string;
  detailEn: string;
  detailNe: string;
  status: CloseCheckStatus;
  metric?: string;
  actionLabelEn: string;
  actionLabelNe: string;
  targetSection?: NavSection;
  targetSubTab?: string;
  openDaybook?: boolean;
}

export interface MonthEndCloseSummary {
  items: CloseChecklistItem[];
  readyCount: number;
  attentionCount: number;
  blockerCount: number;
  fiscalYear: string;
  activeDateAd: string;
}

/**
 * Pure deterministic Month-End Close readiness calculator.
 * Unifies checks scattered across reports, reconciliation, recurring vouchers,
 * FEFO expiry, PDC cheques, CBMS queue, TDS payable, and daybook snapshots
 * without fabricating arbitrary readiness scores.
 */
export function buildMonthEndCloseChecklist(
  state: KoshLedgerState,
  asOfDateAd?: string
): MonthEndCloseSummary {
  const activeDateAd = resolveActiveDateAd(asOfDateAd ?? state.company.activeDateAd);
  const fy = state.company.fiscalYear;

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const audit = verifyAuditChain(state.auditLogs);
  const dueRecurring = getDueRecurringTemplates(state, activeDateAd);
  const expiryQueue = getExpiryActionQueue(state, activeDateAd);
  const pendingCbms =
    state.invoices.filter((i) => i.cbmsStatus === 'PENDING_SYNC').length +
    state.creditNotes.filter((c) => c.cbmsStatus === 'PENDING_SYNC').length;

  const overduePdcs = (state.pdcCheques ?? []).filter(
    (c) => (c.status === 'IN_HAND' || c.status === 'DEPOSITED') && c.maturityDateAd <= activeDateAd
  );
  const unpaidTdsTotal = state.purchases
    .filter((p) => !p.tdsDeposited && (p.tdsAmount ?? 0) > 0)
    .reduce((sum, p) => sum + (p.tdsAmount ?? 0), 0);

  const maskebari = computeMonthlyVatMaskebari(state, fy, 'ALL');
  const netVat = maskebari.netVatPayable;
  const closedToday = (state.daybookClosings ?? []).some((d) => d.dateAd === activeDateAd);
  const unverifiedBank = (state.bankReconEntries ?? []).filter((e) => !e.matchedVoucherNo).length;
  const prefiling = runPreFilingChecks(state, fy);

  const items: CloseChecklistItem[] = [
    {
      id: 'trial-balance',
      titleEn: 'Trial Balance Parity (DR = CR)',
      titleNe: 'ट्रायल ब्यालेन्स सन्तुलन (DR = CR)',
      detailEn: tb.isBalanced
        ? 'All posted journal entries balance to the exact paisa.'
        : 'Debit and credit totals do not match. Resolve before closing period.',
      detailNe: tb.isBalanced
        ? 'सबै पोस्ट गरिएका भौचरहरू पूर्ण रूपमा सन्तुलित छन्।'
        : 'डेबिट र क्रेडिट योगफल मिलेको छैन। अवधि बन्द गर्नुअघि मिलाउनुहोस्।',
      status: tb.isBalanced ? 'ready' : 'blocker',
      metric: tb.isBalanced
        ? `NPR ${tb.totalDebit.toFixed(2)}`
        : `Diff NPR ${Math.abs(tb.totalDebit - tb.totalCredit).toFixed(2)}`,
      actionLabelEn: 'Open Trial Balance',
      actionLabelNe: 'ट्रायल ब्यालेन्स',
      targetSection: 'reports',
      targetSubTab: 'trial',
    },
    {
      id: 'audit-chain',
      titleEn: 'SHA-256 Tamper-Evident Audit Chain',
      titleNe: 'SHA-256 अडिट चेन प्रमाणीकरण',
      detailEn: audit.valid
        ? `${state.auditLogs.length} sequential events verified with intact hash links.`
        : 'Audit chain integrity mismatch detected. Inspect audit log immediately.',
      detailNe: audit.valid
        ? `${state.auditLogs.length} इभेन्टहरूको ह्यास चेन सुरक्षित छ।`
        : 'अडिट चेनमा त्रुटि भेटियो। तुरुन्त जाँच गर्नुहोस्।',
      status: audit.valid ? 'ready' : 'blocker',
      metric: `${state.auditLogs.length} events`,
      actionLabelEn: 'Inspect Audit Log',
      actionLabelNe: 'अडिट लग हेर्नुहोस्',
      targetSection: 'compliance',
      targetSubTab: 'audit',
    },
    {
      id: 'recurring-due',
      titleEn: 'Recurring Vouchers & Retainers',
      titleNe: 'आवर्ती भौचर र नियमित खर्च',
      detailEn:
        dueRecurring.length === 0
          ? 'No scheduled recurring bills or journals are due as of today.'
          : `${dueRecurring.length} recurring schedule(s) are due for posting.`,
      detailNe:
        dueRecurring.length === 0
          ? 'आजसम्म पोस्ट गर्न बाँकी कुनै आवर्ती भौचर छैन।'
          : `${dueRecurring.length} आवर्ती तालिका पोस्ट गर्न बाँकी छ।`,
      status: dueRecurring.length === 0 ? 'ready' : 'attention',
      metric: `${dueRecurring.length} due`,
      actionLabelEn: 'Review Recurring',
      actionLabelNe: 'आवर्ती हेर्नुहोस्',
      targetSection: 'advisor',
      targetSubTab: 'recurring',
    },
    {
      id: 'pdc-cheques',
      titleEn: 'PDC Cheques Due / In Clearing',
      titleNe: 'म्याद पुगेका PDC चेकहरू',
      detailEn:
        overduePdcs.length === 0
          ? 'No pending or deposited post-dated cheques are past their cheque date.'
          : `${overduePdcs.length} PDC cheque(s) require clearing or bounce update.`,
      detailNe:
        overduePdcs.length === 0
          ? 'म्याद नाघेको कुनै बाँकी PDC चेक छैन।'
          : `${overduePdcs.length} PDC चेक क्लियरिङ अद्यावधिक गर्न बाँकी छ।`,
      status: overduePdcs.length === 0 ? 'ready' : 'attention',
      metric: `${overduePdcs.length} due`,
      actionLabelEn: 'Open Udharo & PDC',
      actionLabelNe: 'उधारो र PDC',
      targetSection: 'udharo',
      targetSubTab: 'parties',
    },
    {
      id: 'bank-recon',
      titleEn: 'Bank & Wallet Reconciliation',
      titleNe: 'बैंक र वालेट मिलान',
      detailEn:
        unverifiedBank === 0
          ? 'All imported bank / eSewa / Fonepay rows are matched.'
          : `${unverifiedBank} imported statement row(s) still unmatched.`,
      detailNe:
        unverifiedBank === 0
          ? 'आयात गरिएका सबै बैंक/वालेट विवरण मिलान भइसकेका छन्।'
          : `${unverifiedBank} विवरण मिलान हुन बाँकी छ।`,
      status: unverifiedBank === 0 ? 'ready' : 'attention',
      metric: `${unverifiedBank} unmatched`,
      actionLabelEn: 'Open Bank Recon',
      actionLabelNe: 'बैंक मिलान',
      targetSection: 'udharo',
      targetSubTab: 'recon',
    },
    {
      id: 'fefo-expiry',
      titleEn: 'FEFO Inventory Expiry Check',
      titleNe: 'FEFO म्याद सकिने स्टक जाँच',
      detailEn:
        expiryQueue.length === 0
          ? 'No stock batches are expired or flagged within the alert window.'
          : `${expiryQueue.length} batch(es) are expired or expiring soon.`,
      detailNe:
        expiryQueue.length === 0
          ? 'कुनै स्टक ब्याच म्याद सकिएको वा नजिकिएको छैन।'
          : `${expiryQueue.length} ब्याचको म्याद सकिएको वा सकिन लागेको छ।`,
      status: expiryQueue.length === 0 ? 'ready' : 'attention',
      metric: `${expiryQueue.length} batches`,
      actionLabelEn: 'Review Stock',
      actionLabelNe: 'स्टक जाँच',
      targetSection: 'pos',
      targetSubTab: 'inventory',
    },
    {
      id: 'tds-payable',
      titleEn: 'TDS Deposit Status',
      titleNe: 'TDS दाखिला स्थिति',
      detailEn:
        unpaidTdsTotal <= 0.01
          ? 'All deducted supplier TDS amounts are marked deposited.'
          : 'Deducted TDS awaits deposit voucher to IRD before 25th BS.',
      detailNe:
        unpaidTdsTotal <= 0.01
          ? 'कट्टी गरिएको सबै TDS दाखिला भइसकेको छ।'
          : 'कट्टी गरिएको TDS २५ गतेभित्र दाखिला गर्न बाँकी छ।',
      status: unpaidTdsTotal <= 0.01 ? 'ready' : 'attention',
      metric: `NPR ${unpaidTdsTotal.toFixed(2)}`,
      actionLabelEn: 'Open Purchases & TDS',
      actionLabelNe: 'खरिद र TDS',
      targetSection: 'purchases',
      targetSubTab: 'tds',
    },
    {
      id: 'vat-maskebari',
      titleEn: 'VAT Maskebari Position',
      titleNe: 'भ्याट मास्केबारी स्थिति',
      detailEn:
        netVat > 0
          ? 'Net VAT payable accrued for the active fiscal year (file by 25th BS).'
          : 'Zero net VAT payable (input credit or nil position carried forward).',
      detailNe:
        netVat > 0
          ? 'चालु आ.व. को लागि खुद भ्याट तिर्न बाँकी छ (२५ गतेभित्र दाखिला)।'
          : 'तिर्न बाँकी खुद भ्याट छैन (क्रेडिट अगाडि सरेको)।',
      status: 'ready',
      metric: netVat >= 0 ? `Pay NPR ${netVat.toFixed(2)}` : `Cr NPR ${Math.abs(netVat).toFixed(2)}`,
      actionLabelEn: 'Open Maskebari',
      actionLabelNe: 'मास्केबारी हेर्नुहोस्',
      targetSection: 'reports',
      targetSubTab: 'maskebari',
    },
    {
      id: 'cbms-queue',
      titleEn: 'CBMS Offline Sync Queue',
      titleNe: 'CBMS अफलाइन सिङ्क क्यु',
      detailEn:
        pendingCbms === 0
          ? 'No invoices or credit notes are awaiting CBMS transmission.'
          : `${pendingCbms} document(s) remain PENDING_SYNC. Export manual sheet if API is unconfigured.`,
      detailNe:
        pendingCbms === 0
          ? 'CBMS पठाउन बाँकी कुनै बीजक वा क्रेडिट नोट छैन।'
          : `${pendingCbms} कागजात सिङ्क हुन बाँकी (PENDING_SYNC) छ।`,
      status: pendingCbms === 0 ? 'ready' : 'attention',
      metric: `${pendingCbms} pending`,
      actionLabelEn: 'Open IRD Sync',
      actionLabelNe: 'IRD सिङ्क',
      targetSection: 'compliance',
      targetSubTab: 'materialized',
    },
    {
      id: 'annex-prefiling',
      titleEn: 'IRD Annex 5, 7 & 13 Pre-Filing Checks',
      titleNe: 'IRD अनुसूची ५, ७ र १३ पूर्व जाँच',
      detailEn:
        prefiling.blockerCount > 0
          ? `${prefiling.blockerCount} blocker(s) and ${prefiling.warningCount} warning(s) need attention before filing.`
          : prefiling.warningCount > 0
            ? `No blockers; ${prefiling.warningCount} warning(s) flagged for review.`
            : 'Sales, Purchase, and Party disclosures passed all Annex validation rules.',
      detailNe:
        prefiling.blockerCount > 0
          ? `दाखिलाअघि ${prefiling.blockerCount} गम्भीर त्रुटि र ${prefiling.warningCount} चेतावनी मिलाउनुपर्छ।`
          : prefiling.warningCount > 0
            ? `गम्भीर त्रुटि छैन; ${prefiling.warningCount} चेतावनी समीक्षा गर्नुहोस्।`
            : 'बिक्री, खरिद र पार्टी विवरण सबै अनुसूची जाँचमा सफल भए।',
      status:
        prefiling.blockerCount > 0
          ? 'blocker'
          : prefiling.warningCount > 0
            ? 'attention'
            : 'ready',
      metric:
        prefiling.totalCount === 0
          ? '0 issues'
          : `${prefiling.blockerCount}B / ${prefiling.warningCount}W`,
      actionLabelEn: 'Open Pre-Filing',
      actionLabelNe: 'पूर्व जाँच',
      targetSection: 'compliance',
      targetSubTab: 'prefiling',
    },
    {
      id: 'daybook-close',
      titleEn: 'Daily Cash Drawer & Vault Snapshot',
      titleNe: 'दिन खाता बन्द र ब्याकअप स्न्यापसट',
      detailEn: closedToday
        ? `Daybook closing checkpoint recorded for ${activeDateAd}.`
        : `No closing checkpoint saved yet for ${activeDateAd}.`,
      detailNe: closedToday
        ? `${activeDateAd} को दिन खाता बन्द चेकपोइन्ट सुरक्षित छ।`
        : `${activeDateAd} को लागि दिन खाता बन्द गरिएको छैन।`,
      status: closedToday ? 'ready' : 'attention',
      metric: closedToday ? 'Closed' : 'Open',
      actionLabelEn: 'Close Daybook',
      actionLabelNe: 'दिन खाता बन्द',
      openDaybook: true,
    },
  ];

  return {
    items,
    readyCount: items.filter((i) => i.status === 'ready').length,
    attentionCount: items.filter((i) => i.status === 'attention').length,
    blockerCount: items.filter((i) => i.status === 'blocker').length,
    fiscalYear: fy,
    activeDateAd,
  };
}
