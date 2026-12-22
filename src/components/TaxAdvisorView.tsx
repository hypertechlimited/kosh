import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  computeReorderDrafts,
  getDueRecurringTemplates,
  getExpiryActionQueue,
  getNextStatutoryDueSummary,
} from '../core/automationEngine';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { NEPAL_TDS_RULES } from '../core/doubleEntry';
import { tx } from '../core/i18n';
import { GuideTopicId, NavSection } from '../core/navigation';
import {
  answerOfflineTaxQuery,
  runDeterministicComplianceAudit,
} from '../core/offlineComplianceEngine';
import {
  AutoBackupPolicy,
  AutoBackupSchedule,
  KoshLedgerState,
  Language,
  RecurringCadence,
  RecurringKind,
  RecurringTemplate,
  TdsCategoryCode,
} from '../core/types';
import { LocalBackupSnapshot } from '../storage/koshStore';
import { MonthEndClosePanel } from './compliance/MonthEndClosePanel';
import { HowItWorksLink } from './HowItWorksLink';
import { Button, DataTable, Modal, SegmentedTabs, type DataTableColumn } from './ui';

interface TaxAdvisorViewProps {
  state: KoshLedgerState;
  language: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  snapshots: LocalBackupSnapshot[];
  onOpenGuide?: (topic: GuideTopicId) => void;
  onNavigate?: (section: NavSection, subTab?: string) => void;
  onOpenDaybookClose?: () => void;
  onCreateRecurring?: (input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>) => void;
  onToggleRecurring?: (templateId: string) => void;
  onDeleteRecurring?: (templateId: string) => void;
  onPostRecurring?: (templateIds: string[]) => void;
  onUpdateBackupPolicy?: (policy: AutoBackupPolicy) => void;
  onSaveSnapshotNow?: () => void;
  onRestoreSnapshot?: (snapshot: LocalBackupSnapshot) => void;
  onExportBackupFile?: () => void;
}

type HubTab = 'actions' | 'close' | 'recurring' | 'vault' | 'rules';

const SAMPLE_QUESTIONS: { en: string; ne: string }[] = [
  {
    en: 'Review my VAT Maskebari position and 25th BS filing deadline',
    ne: 'मेरो भ्याट मास्केबारी स्थिति र २५ गतेको म्याद समीक्षा गर्नुहोस्',
  },
  {
    en: 'Summarize pending TDS liabilities and Nepal statutory rates',
    ne: 'बाँकी TDS दायित्व र नेपालको कर दर संक्षेपमा देखाउनुहोस्',
  },
  {
    en: 'Check Annex 13 counterparties above NPR 1,00,000',
    ne: 'रु. १,००,००० भन्दा माथिको अनुसूची १३ असामी जाँच गर्नुहोस्',
  },
  {
    en: 'Verify Inventory valuation, COGS, and low-stock alerts',
    ne: 'स्टक मूल्यांकन, लागत (COGS) र न्यून मौज्दात जाँच गर्नुहोस्',
  },
];

export const TaxAdvisorView: React.FC<TaxAdvisorViewProps> = ({
  state,
  language,
  requestedSubTab,
  focusTarget,
  snapshots,
  onOpenGuide,
  onNavigate,
  onOpenDaybookClose,
  onCreateRecurring,
  onToggleRecurring,
  onDeleteRecurring,
  onPostRecurring,
  onUpdateBackupPolicy,
  onSaveSnapshotNow,
  onRestoreSnapshot,
  onExportBackupFile,
}) => {
  const [tab, setTab] = useState<HubTab>(() =>
    requestedSubTab === 'close' ||
    requestedSubTab === 'recurring' ||
    requestedSubTab === 'vault' ||
    requestedSubTab === 'rules'
      ? requestedSubTab
      : 'actions'
  );
  useEffect(() => {
    if (
      requestedSubTab === 'actions' ||
      requestedSubTab === 'close' ||
      requestedSubTab === 'recurring' ||
      requestedSubTab === 'vault' ||
      requestedSubTab === 'rules'
    ) {
      setTab(requestedSubTab);
    }
  }, [requestedSubTab]);
  const [question, setQuestion] = useState(SAMPLE_QUESTIONS[0].en);
  const [answer, setAnswer] = useState(() => answerOfflineTaxQuery(SAMPLE_QUESTIONS[0].en, state));

  // New Recurring Template modal state
  const [showNewTemplate, setShowNewTemplate] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplKind, setTplKind] = useState<RecurringKind>('PURCHASE_TDS');
  const [tplCadence, setTplCadence] = useState<RecurringCadence>('MONTHLY');
  const [tplDay, setTplDay] = useState('1');
  const [tplNextDateAd, setTplNextDateAd] = useState(
    state.company.activeDateAd ?? new Date().toISOString().slice(0, 10)
  );
  const [tplPartyId, setTplPartyId] = useState(state.parties[0]?.id ?? '');
  const [tplExpenseCode, setTplExpenseCode] = useState('5030');
  const [tplAmount, setTplAmount] = useState('');
  const [tplVat, setTplVat] = useState(false);
  const [tplTds, setTplTds] = useState<TdsCategoryCode | 'NONE'>('RENT_10');
  const [tplDesc, setTplDesc] = useState('Monthly Retainer / Service');
  const [tplPaymentMode, setTplPaymentMode] = useState<'CASH' | 'BANK_QR' | 'UDHARO_CREDIT'>('UDHARO_CREDIT');
  const [tplDrCode, setTplDrCode] = useState('5050');
  const [tplCrCode, setTplCrCode] = useState('1020');
  const [tplError, setTplError] = useState('');

  // Auto-backup policy state
  const [policySchedule, setPolicySchedule] = useState<AutoBackupSchedule>(
    state.autoBackupPolicy?.schedule ?? 'ON_DAYBOOK_CLOSE'
  );
  const [policyEveryN, setPolicyEveryN] = useState(
    String(state.autoBackupPolicy?.everyNVouchers ?? 15)
  );
  const [policyMaxSnaps, setPolicyMaxSnaps] = useState(
    String(state.autoBackupPolicy?.maxSnapshots ?? 14)
  );

  useEffect(() => {
    setPolicySchedule(state.autoBackupPolicy?.schedule ?? 'ON_DAYBOOK_CLOSE');
    setPolicyEveryN(String(state.autoBackupPolicy?.everyNVouchers ?? 15));
    setPolicyMaxSnaps(String(state.autoBackupPolicy?.maxSnapshots ?? 14));
  }, [state.autoBackupPolicy]);

  const audit = useMemo(() => runDeterministicComplianceAudit(state), [state]);
  const dueTemplates = useMemo(() => getDueRecurringTemplates(state), [state]);
  const reorderDrafts = useMemo(() => computeReorderDrafts(state), [state]);
  const expiryQueue = useMemo(() => getExpiryActionQueue(state), [state]);
  const dueSummary = useMemo(() => getNextStatutoryDueSummary(state), [state]);

  const totalLowSkus = useMemo(
    () => reorderDrafts.reduce((s, d) => s + d.items.length, 0),
    [reorderDrafts]
  );

  const recurringRows = state.recurringTemplates ?? [];
  const expenseAccounts = useMemo(
    () => state.accounts.filter((a) => a.type === 'EXPENSE'),
    [state.accounts]
  );

  const handleRunRuleQuery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAnswer(answerOfflineTaxQuery(question, state));
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    setTplError('');
    if (!onCreateRecurring) return;
    const numericAmt = Number(tplAmount);
    if (!tplName.trim()) {
      setTplError(tx(language, 'Enter a template name.', 'टेम्प्लेटको नाम लेख्नुहोस्।'));
      return;
    }
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setTplError(tx(language, 'Enter a positive NPR amount.', 'मान्य रकम लेख्नुहोस्।'));
      return;
    }
    try {
      const base: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'> = {
        name: tplName.trim(),
        kind: tplKind,
        cadence: tplCadence,
        dayOfMonth: Math.min(28, Math.max(1, Number(tplDay) || 1)),
        enabled: true,
        autoRemind: true,
        nextDueDateAd: tplNextDateAd,
      };
      if (tplKind === 'PURCHASE_TDS') {
        base.partyId = tplPartyId;
        base.expenseAccountCode = tplExpenseCode;
        base.baseAmount = numericAmt;
        base.vatApplicable = tplVat;
        base.tdsCategory = tplTds;
        base.paymentStatus = 'PAYABLE';
      } else if (tplKind === 'TAX_INVOICE') {
        base.partyId = tplPartyId;
        base.paymentMode = tplPaymentMode;
        base.invoiceLines = [
          {
            description: tplDesc.trim() || tplName.trim(),
            unit: 'Month',
            quantity: 1,
            unitPrice: numericAmt,
            isVatExempt: !tplVat,
          },
        ];
      } else {
        base.journalNarration = tplDesc.trim() || tplName.trim();
        base.journalLines = [
          { accountCode: tplDrCode, debit: numericAmt, credit: 0, narration: tplName.trim() },
          { accountCode: tplCrCode, debit: 0, credit: numericAmt, narration: tplName.trim() },
        ];
      }
      onCreateRecurring(base);
      setShowNewTemplate(false);
      setTplName('');
      setTplAmount('');
    } catch (err) {
      setTplError(err instanceof Error ? err.message : 'Unable to save template.');
    }
  };

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateBackupPolicy) return;
    onUpdateBackupPolicy({
      schedule: policySchedule,
      everyNVouchers: Math.max(5, Math.min(500, Number(policyEveryN) || 15)),
      maxSnapshots: Math.max(3, Math.min(50, Number(policyMaxSnaps) || 14)),
      lastAutoBackupIso: state.autoBackupPolicy?.lastAutoBackupIso,
      vouchersSinceLastSnapshot: state.autoBackupPolicy?.vouchersSinceLastSnapshot ?? 0,
    });
  };

  const resolveAuditAction = (checkId: string): { label: string; action: () => void } | null => {
    if (!onNavigate) return null;
    if (checkId === 'cbms_queue') {
      return { label: tx(language, 'Open Queue', 'लाम खोल्नुहोस्'), action: () => onNavigate('compliance', 'materialized') };
    }
    if (checkId === 'vat_maskebari') {
      return { label: tx(language, 'Open Maskebari', 'मास्केबारी'), action: () => onNavigate('reports', 'maskebari') };
    }
    if (checkId === 'tds_schedule') {
      return { label: tx(language, 'TDS Challan', 'TDS दाखिला'), action: () => onNavigate('purchases', 'challan') };
    }
    if (checkId === 'inventory_stock') {
      return { label: tx(language, 'Reorder & Expiry', 'अर्डर/म्याद'), action: () => onNavigate('pos', 'alerts') };
    }
    if (checkId === 'audit_chain') {
      return { label: tx(language, 'Audit Log', 'अडिट लग'), action: () => onNavigate('compliance', 'audit') };
    }
    if (checkId === 'double_entry') {
      return { label: tx(language, 'Trial Balance', 'ट्रायल ब्यालेन्स'), action: () => onNavigate('reports', 'trial') };
    }
    return null;
  };

  const recurringColumns: DataTableColumn<RecurringTemplate>[] = [
    {
      key: 'name',
      header: tx(language, 'Template', 'टेम्प्लेट'),
      primary: true,
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{row.name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.kind === 'TAX_INVOICE'
              ? tx(language, 'Tax Invoice', 'कर बीजक')
              : row.kind === 'PURCHASE_TDS'
                ? tx(language, 'Purchase / TDS', 'खरिद / TDS')
                : tx(language, 'Journal Voucher', 'म्यानुअल भौचर')}{' '}
            · {row.cadence}
          </p>
        </div>
      ),
    },
    {
      key: 'nextDue',
      header: tx(language, 'Next Due (BS)', 'अर्को मिति (BS)'),
      numeric: true,
      cell: (row) => {
        const isDue = dueTemplates.some((d) => d.id === row.id);
        return (
          <span className={isDue ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-slate-700 dark:text-slate-300'}>
            {formatBsDisplay(row.nextDueDateBs, language)}
            {isDue ? ` · ${tx(language, 'Due', 'बाँकी')}` : ''}
          </span>
        );
      },
    },
    {
      key: 'amount',
      header: tx(language, 'Amount', 'रकम'),
      align: 'right',
      numeric: true,
      cell: (row) => {
        const amt =
          row.kind === 'PURCHASE_TDS'
            ? row.baseAmount ?? 0
            : row.kind === 'TAX_INVOICE'
              ? (row.invoiceLines ?? []).reduce((s, l) => s + l.quantity * l.unitPrice, 0)
              : (row.journalLines ?? []).reduce((s, l) => s + l.debit, 0);
        return formatNpr(amt, true, language);
      },
    },
    {
      key: 'lastPosted',
      header: tx(language, 'Last Posted', 'पछिल्लो पोस्ट'),
      hideOnMobile: true,
      muted: true,
      cell: (row) => (row.lastPostedRef ? `${row.lastPostedRef}` : tx(language, 'Never', 'छैन')),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (row) => (
        <div className="inline-flex items-center gap-1.5">
          {onPostRecurring && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onPostRecurring([row.id])}
              aria-label={`Post ${row.name} now`}
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Post', 'पोस्ट')}
            </Button>
          )}
          {onToggleRecurring && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onToggleRecurring(row.id)}
              aria-label={row.enabled ? `Pause ${row.name}` : `Enable ${row.name}`}
            >
              {row.enabled ? (
                <Pause className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              )}
            </Button>
          )}
          {onDeleteRecurring && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDeleteRecurring(row.id)}
              aria-label={`Delete ${row.name}`}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const snapshotColumns: DataTableColumn<LocalBackupSnapshot>[] = [
    {
      key: 'label',
      header: tx(language, 'Snapshot', 'स्न्यापसट'),
      primary: true,
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{row.label}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.trigger.replace(/_/g, ' ')} · {new Date(row.savedAtIso).toLocaleString()}
          </p>
        </div>
      ),
    },
    {
      key: 'counts',
      header: tx(language, 'Records', 'रेकर्ड'),
      hideOnMobile: true,
      numeric: true,
      muted: true,
      cell: (row) => `${row.invoiceCount} inv · ${row.voucherCount} vch`,
    },
    {
      key: 'size',
      header: tx(language, 'Size', 'साइज'),
      align: 'right',
      numeric: true,
      muted: true,
      cell: (row) => `${(row.sizeBytes / 1024).toFixed(1)} KB`,
    },
    {
      key: 'restore',
      header: tx(language, 'Restore', 'रिस्टोर'),
      align: 'right',
      cell: (row) =>
        onRestoreSnapshot ? (
          <Button size="sm" variant="secondary" onClick={() => onRestoreSnapshot(row)}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Restore', 'रिस्टोर')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div id="tax-advisor-card" className={`space-y-6 max-w-5xl ${focusTarget === 'tax-advisor-card' ? 'kosh-focus-highlight' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'Automation & Compliance Hub', 'स्वचालन तथा अनुपालन केन्द्र')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              language,
              '100% deterministic, zero-AI offline workflows: live audits, recurring schedules, local backup vault, and Nepal tax rules.',
              '१००% स्थानीय र नि:शुल्क स्वचालन: प्रत्यक्ष अडिट, नियमित बिल/खर्च, स्थानीय ब्याकअप भल्ट र नेपाल कर नियम।'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onOpenDaybookClose && (
            <Button size="sm" variant="secondary" onClick={onOpenDaybookClose}>
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Close Daybook', 'दिन खाता बन्द')}
            </Button>
          )}
          {onOpenGuide && (
            <HowItWorksLink topic="reports" language={language} onOpenGuide={onOpenGuide} />
          )}
        </div>
      </div>

      {/* Top KPI summary row — single-elevation, zero-pill metadata */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{tx(language, 'Audit Checks', 'अडिट जाँच')}</p>
          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {audit.passCount}/{audit.checks.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {audit.actionCount} {tx(language, 'action item(s)', 'ध्यान दिनुपर्ने')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{tx(language, 'Due Recurring', 'बाँकी नियमित')}</p>
          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {dueTemplates.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {recurringRows.length} {tx(language, 'total template(s)', 'कुल टेम्प्लेट')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{tx(language, 'Stock & Expiry Alerts', 'स्टक र म्याद')}</p>
          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {totalLowSkus + expiryQueue.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {totalLowSkus} {tx(language, 'low', 'न्यून')} · {expiryQueue.length} {tx(language, 'expiry', 'म्याद')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{tx(language, 'Local Snapshots', 'स्थानीय ब्याकअप')}</p>
          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
            {snapshots.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(language, 'Next 25th BS:', 'अर्को २५ गते:')} {formatBsDisplay(dueSummary.vatDueBs, language)}
          </p>
        </div>
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        ariaLabel={tx(language, 'Automation hub sections', 'स्वचालन हब खण्डहरू')}
        items={[
          {
            id: 'actions',
            label: tx(
              language,
              `Action Queue (${audit.actionCount + dueTemplates.length})`,
              `कार्य सूची (${audit.actionCount + dueTemplates.length})`
            ),
          },
          {
            id: 'close',
            label: tx(language, 'Month-End Close', 'महिना-अन्त्य बन्द'),
          },
          {
            id: 'recurring',
            label: tx(language, `Recurring (${recurringRows.length})`, `नियमित (${recurringRows.length})`),
          },
          {
            id: 'vault',
            label: tx(language, `Backup Vault (${snapshots.length})`, `ब्याकअप भल्ट (${snapshots.length})`),
          },
          { id: 'rules', label: tx(language, 'Nepal Tax Rules', 'कर नियम जाँच') },
        ]}
      />

      {tab === 'close' && (
        <MonthEndClosePanel
          state={state}
          language={language}
          onNavigate={onNavigate}
          onOpenDaybookClose={onOpenDaybookClose}
        />
      )}

      {tab === 'actions' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Automated Checks & One-Click Fixes', 'स्वचालित जाँच र एक-क्लिक समाधान')}
            </h3>
            {dueTemplates.length > 0 && onPostRecurring && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => onPostRecurring(dueTemplates.map((d) => d.id))}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(
                  language,
                  `Post ${dueTemplates.length} Due Recurring`,
                  `${dueTemplates.length} बाँकी नियमित पोस्ट`
                )}
              </Button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {audit.checks.map((check) => {
              const fix = resolveAuditAction(check.id);
              return (
                <div key={check.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {check.status === 'PASS' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {language === 'ne' ? check.titleNe : check.title}
                        </p>
                        <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{check.statutoryRef}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{check.detail}</p>
                    </div>
                  </div>
                  {fix && (
                    <Button size="sm" variant="secondary" onClick={fix.action}>
                      {fix.label}
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'recurring' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Recurring Bills & Scheduled Vouchers', 'नियमित बिल र स्वचालित भौचर')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tx(
                  language,
                  'Schedule monthly rent (with 10% TDS), internet/utilities, retainers, or repeating journals. Period keys guarantee zero duplicates.',
                  'मासिक भाडा (१०% TDS), इन्टरनेट, रिटेनर वा दोहोरिने भौचर सेट गर्नुहोस्।'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {dueTemplates.length > 0 && onPostRecurring && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onPostRecurring(dueTemplates.map((d) => d.id))}
                >
                  {tx(language, `Post All Due (${dueTemplates.length})`, `सबै बाँकी पोस्ट (${dueTemplates.length})`)}
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={() => setShowNewTemplate(true)}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'New Schedule', 'नयाँ तालिका')}
              </Button>
            </div>
          </div>
          <div className="p-4">
            <DataTable
              columns={recurringColumns}
              rows={recurringRows}
              rowKey={(r) => r.id}
              caption={tx(language, 'Recurring accounting templates', 'नियमित लेखा टेम्प्लेट')}
              emptyTitle={tx(language, 'No recurring schedules yet', 'कुनै नियमित तालिका छैन')}
              emptyDescription={tx(
                language,
                'Add monthly shop rent, electricity, client retainers, or recurring journal entries for one-click posting.',
                'मासिक भाडा, बिजुली, वा नियमित भौचर थप्नुहोस्।'
              )}
            />
          </div>
        </section>
      )}

      {tab === 'vault' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Automated Local Backup Policy', 'स्वचालित स्थानीय ब्याकअप नीति')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tx(
                    language,
                    'Snapshots stay privately inside this browser’s IndexedDB vault — zero cloud or server required.',
                    'सबै स्न्यापसटहरू यही ब्राउजर भित्र सुरक्षित रहन्छन्।'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onSaveSnapshotNow && (
                  <Button size="sm" variant="secondary" onClick={onSaveSnapshotNow}>
                    <DatabaseBackup className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Snapshot Now', 'अहिले स्न्यापसट')}
                  </Button>
                )}
                {onExportBackupFile && (
                  <Button size="sm" variant="primary" onClick={onExportBackupFile}>
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Download JSON', 'JSON डाउनलोड')}
                  </Button>
                )}
              </div>
            </div>

            <form onSubmit={handleSavePolicy} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor="backup-schedule" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Auto-Snapshot Trigger', 'स्न्यापसट तालिका')}
                </label>
                <select
                  id="backup-schedule"
                  value={policySchedule}
                  onChange={(e) => setPolicySchedule(e.target.value as AutoBackupSchedule)}
                  className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="ON_DAYBOOK_CLOSE">{tx(language, 'On Daybook Close', 'दिन खाता बन्द हुँदा')}</option>
                  <option value="DAILY">{tx(language, 'Once Per Day', 'दिनको एक पटक')}</option>
                  <option value="EVERY_N_VOUCHERS">{tx(language, 'Every N Vouchers', 'हरेक N भौचरमा')}</option>
                  <option value="MANUAL">{tx(language, 'Manual Only', 'म्यानुअल मात्र')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="backup-every-n" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Voucher Interval (N)', 'भौचर अन्तराल')}
                </label>
                <input
                  id="backup-every-n"
                  type="number"
                  min={5}
                  max={500}
                  disabled={policySchedule !== 'EVERY_N_VOUCHERS'}
                  value={policyEveryN}
                  onChange={(e) => setPolicyEveryN(e.target.value)}
                  className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800/50"
                />
              </div>
              <div>
                <label htmlFor="backup-max-snaps" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Max Retained Snapshots', 'अधिकतम स्न्यापसट')}
                </label>
                <input
                  id="backup-max-snaps"
                  type="number"
                  min={3}
                  max={50}
                  value={policyMaxSnaps}
                  onChange={(e) => setPolicyMaxSnaps(e.target.value)}
                  className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <Button type="submit" variant="secondary">
                {tx(language, 'Save Policy', 'नीति सेभ')}
              </Button>
            </form>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 px-1">
              {tx(language, 'Rotating Local Snapshot Vault', 'स्थानीय स्न्यापसट भल्ट')}
            </h3>
            <DataTable
              columns={snapshotColumns}
              rows={snapshots}
              rowKey={(r) => r.id}
              caption={tx(language, 'Local IndexedDB snapshots', 'स्थानीय स्न्यापसट')}
              emptyTitle={tx(language, 'No local snapshots stored yet', 'कुनै स्न्यापसट छैन')}
              emptyDescription={tx(
                language,
                'Click Snapshot Now or close a Daybook to save a checksum-verified recovery point.',
                'पुनर्स्थापनाको लागि स्न्यापसट सुरक्षित गर्नुहोस्।'
              )}
            />
          </section>
        </div>
      )}

      {tab === 'rules' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {tx(
                language,
                'Deterministic Nepal Tax Rule Evaluator (VAT Act 2052 · Income Tax Act 2058)',
                'स्थानीय नेपाल कर नियम परीक्षक (भ्याट ऐन २०५२ · आयकर ऐन २०५८)'
              )}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {tx(language, '100% offline · Zero external calls', '१००% अफलाइन')}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {SAMPLE_QUESTIONS.map((sample) => {
              const label = language === 'ne' ? sample.ne : sample.en;
              return (
                <button
                  key={sample.en}
                  type="button"
                  onClick={() => {
                    setQuestion(sample.en);
                    setAnswer(answerOfflineTaxQuery(sample.en, state));
                  }}
                  className="text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
                >
                  {label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleRunRuleQuery} className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="offline-tax-query" className="sr-only">
              {tx(language, 'Evaluate Nepal tax rule', 'नेपाल कर नियम जाँच गर्नुहोस्')}
            </label>
            <input
              id="offline-tax-query"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={tx(
                language,
                'Query VAT, TDS rates, Annex 13, Credit Notes, Salary Slabs, or Stock Valuation...',
                'भ्याट, TDS दर, अनुसूची १३, क्रेडिट नोट, तलब कर वा स्टक मूल्यांकन जाँच गर्नुहोस्...'
              )}
              className="flex-1 h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 dark:focus:ring-teal-500"
            />
            <Button type="submit" variant="primary">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Evaluate Rules', 'नियम जाँच')}
            </Button>
          </form>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed font-mono tabular-nums">
            {answer}
          </div>
        </section>
      )}

      {/* New Recurring Schedule Modal */}
      <Modal
        open={showNewTemplate}
        onClose={() => setShowNewTemplate(false)}
        title={tx(language, 'New Recurring Schedule', 'नयाँ नियमित तालिका')}
        size="lg"
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="tpl-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Schedule Name', 'नाम')}
              </label>
              <input
                id="tpl-name"
                type="text"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="e.g. Shop Rent (Putalisadak)"
                className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="tpl-kind" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Document Type', 'प्रकार')}
              </label>
              <select
                id="tpl-kind"
                value={tplKind}
                onChange={(e) => setTplKind(e.target.value as RecurringKind)}
                className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="PURCHASE_TDS">{tx(language, 'Purchase / Expense with TDS', 'खरिद / खर्च (TDS सहित)')}</option>
                <option value="TAX_INVOICE">{tx(language, 'Recurring Sales Invoice', 'नियमित बिक्री बीजक')}</option>
                <option value="MANUAL_JOURNAL">{tx(language, 'Balanced Journal Voucher', 'म्यानुअल भौचर')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="tpl-cadence" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Frequency', 'आवृत्ति')}
              </label>
              <select
                id="tpl-cadence"
                value={tplCadence}
                onChange={(e) => setTplCadence(e.target.value as RecurringCadence)}
                className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="MONTHLY">{tx(language, 'Monthly (BS)', 'मासिक (BS)')}</option>
                <option value="QUARTERLY">{tx(language, 'Quarterly (BS)', 'त्रैमासिक (BS)')}</option>
                <option value="WEEKLY">{tx(language, 'Weekly', 'साप्ताहिक')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="tpl-next-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'First / Next Due Date (AD)', 'अर्को मिति (AD)')}
              </label>
              <input
                id="tpl-next-date"
                type="date"
                value={tplNextDateAd}
                onChange={(e) => setTplNextDateAd(e.target.value)}
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="tpl-day" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Day of BS Month (1–28)', 'महिनाको गते (१–२८)')}
              </label>
              <input
                id="tpl-day"
                type="number"
                min={1}
                max={28}
                value={tplDay}
                onChange={(e) => setTplDay(e.target.value)}
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            {tplKind !== 'MANUAL_JOURNAL' && (
              <div>
                <label htmlFor="tpl-party" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Party', 'पार्टी')}
                </label>
                <select
                  id="tpl-party"
                  value={tplPartyId}
                  onChange={(e) => setTplPartyId(e.target.value)}
                  className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {state.parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="tpl-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Base Amount (NPR)', 'आधार रकम (NPR)')}
              </label>
              <input
                id="tpl-amount"
                type="number"
                step="0.01"
                value={tplAmount}
                onChange={(e) => setTplAmount(e.target.value)}
                placeholder="25000"
                className="w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>

            {tplKind === 'PURCHASE_TDS' && (
              <>
                <div>
                  <label htmlFor="tpl-exp" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Expense Account', 'खर्च खाता')}
                  </label>
                  <select
                    id="tpl-exp"
                    value={tplExpenseCode}
                    onChange={(e) => setTplExpenseCode(e.target.value)}
                    className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {expenseAccounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tpl-tds" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'TDS Category', 'TDS वर्ग')}
                  </label>
                  <select
                    id="tpl-tds"
                    value={tplTds}
                    onChange={(e) => setTplTds(e.target.value as TdsCategoryCode | 'NONE')}
                    className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="NONE">No TDS</option>
                    {Object.values(NEPAL_TDS_RULES).map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {tplKind === 'TAX_INVOICE' && (
              <>
                <div>
                  <label htmlFor="tpl-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Line Description', 'विवरण')}
                  </label>
                  <input
                    id="tpl-desc"
                    type="text"
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="tpl-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
                  </label>
                  <select
                    id="tpl-mode"
                    value={tplPaymentMode}
                    onChange={(e) => setTplPaymentMode(e.target.value as 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT')}
                    className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="UDHARO_CREDIT">Udharo Credit</option>
                    <option value="BANK_QR">Bank / QR</option>
                    <option value="CASH">Cash</option>
                  </select>
                </div>
              </>
            )}

            {tplKind === 'MANUAL_JOURNAL' && (
              <>
                <div>
                  <label htmlFor="tpl-dr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Debit Account', 'डेबिट खाता')}
                  </label>
                  <select
                    id="tpl-dr"
                    value={tplDrCode}
                    onChange={(e) => setTplDrCode(e.target.value)}
                    className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {state.accounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tpl-cr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Credit Account', 'क्रेडिट खाता')}
                  </label>
                  <select
                    id="tpl-cr"
                    value={tplCrCode}
                    onChange={(e) => setTplCrCode(e.target.value)}
                    className="w-full h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {state.accounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {tplKind !== 'MANUAL_JOURNAL' && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={tplVat}
                  onChange={(e) => setTplVat(e.target.checked)}
                />
                {tx(language, 'Apply 13% Nepal VAT', '१३% भ्याट लागू गर्नुहोस्')}
              </label>
            )}
          </div>

          {tplError && <p className="text-xs text-rose-700 dark:text-rose-400">{tplError}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setShowNewTemplate(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary">
              {tx(language, 'Save Schedule', 'तालिका सेभ')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
