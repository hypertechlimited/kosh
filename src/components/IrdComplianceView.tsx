import React, { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Download,
  RotateCcw,
  Code2,
  Copy,
  X,
  Upload,
  Building2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { adToBs, formatBsDisplay, formatNpr } from '../core/bikramSambat';
import {
  buildCbmsPayload,
  buildMaterializedView,
  verifyAndPrepareRestore,
  verifyAuditChain,
} from '../core/irdEngine';
import { tx } from '../core/i18n';
import { GuideTopicId } from '../core/navigation';
import {
  CbmPayloadPreview,
  CompanyProfile,
  KoshLedgerState,
  Language,
  TaxSlabScheme,
} from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';

interface IrdComplianceViewProps {
  state: KoshLedgerState;
  pendingCbmsCount: number;
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  lastBackupIso?: string | null;
  onBackupExported?: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onSyncCbms: () => void;
  onResetDemo: () => void;
  onUpdateTerminalId: (terminalId: string) => void;
  onUpdateCompany?: (updates: Partial<CompanyProfile>) => void;
  onStartFreshLedger?: (input: {
    legalName: string;
    tradeName?: string;
    panVatNo: string;
    address: string;
    phone: string;
    operatorName: string;
    activeDateAd: string;
    openingCash?: number;
    openingBank?: number;
    taxSlabScheme?: TaxSlabScheme;
  }) => void;
  onApplyRestoredState?: (restoredState: KoshLedgerState) => void;
}

type ComplianceSubTab = 'materialized' | 'audit' | 'company' | 'backup';

function mapComplianceSubTab(req?: string): ComplianceSubTab {
  if (req === 'audit') return 'audit';
  if (req === 'company') return 'company';
  if (req === 'backup') return 'backup';
  return 'materialized';
}

export const IrdComplianceView: React.FC<IrdComplianceViewProps> = ({
  state,
  pendingCbmsCount,
  language = 'en',
  requestedSubTab,
  focusTarget,
  lastBackupIso,
  onBackupExported,
  onOpenGuide,
  onSyncCbms,
  onResetDemo,
  onUpdateTerminalId,
  onUpdateCompany,
  onStartFreshLedger,
  onApplyRestoredState,
}) => {
  const [subTab, setSubTab] = useState<ComplianceSubTab>(
    mapComplianceSubTab(requestedSubTab)
  );
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapComplianceSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);

  const [chainReport, setChainReport] = useState<string | null>(null);
  const [terminalDraft, setTerminalDraft] = useState(state.company.terminalId ?? '');
  const [cbmsPreview, setCbmsPreview] = useState<{
    ref: string;
    json: CbmPayloadPreview;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Business Profile editor state
  const [legalName, setLegalName] = useState(state.company.legalName);
  const [tradeName, setTradeName] = useState(state.company.tradeName);
  const [panVatNo, setPanVatNo] = useState(state.company.panVatNo);
  const [address, setAddress] = useState(state.company.address);
  const [phone, setPhone] = useState(state.company.phone);
  const [operatorName, setOperatorName] = useState(state.company.operatorName);
  const [activeDateAd, setActiveDateAd] = useState(
    state.company.activeDateAd ?? '2026-12-17'
  );
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(
    state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED'
  );
  const [blockOverLimit, setBlockOverLimit] = useState(
    Boolean(state.company.blockOverCreditLimit)
  );
  const [companyMsg, setCompanyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setLegalName(state.company.legalName);
    setTradeName(state.company.tradeName);
    setPanVatNo(state.company.panVatNo);
    setAddress(state.company.address);
    setPhone(state.company.phone);
    setOperatorName(state.company.operatorName);
    setActiveDateAd(state.company.activeDateAd ?? '2026-12-17');
    setTaxSlabScheme(state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED');
    setBlockOverLimit(Boolean(state.company.blockOverCreditLimit));
    setTerminalDraft(state.company.terminalId ?? '');
  }, [state.company]);

  // Start Fresh Business Books wizard state
  const [showFreshWizard, setShowFreshWizard] = useState(false);
  const [freshName, setFreshName] = useState('');
  const [freshPan, setFreshPan] = useState('');
  const [freshAddress, setFreshAddress] = useState('Kathmandu, Nepal');
  const [freshPhone, setFreshPhone] = useState('');
  const [freshOperator, setFreshOperator] = useState('Owner');
  const [freshDateAd, setFreshDateAd] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [freshCash, setFreshCash] = useState('0');
  const [freshBank, setFreshBank] = useState('0');
  const [freshError, setFreshError] = useState('');

  // Backup restore state
  const [restoreCandidate, setRestoreCandidate] = useState<
    ReturnType<typeof verifyAndPrepareRestore> | null
  >(null);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);

  const materializedRows = useMemo(
    () => buildMaterializedView(state.invoices, state.creditNotes),
    [state.invoices, state.creditNotes]
  );

  const auditCheck = useMemo(() => verifyAuditChain(state.auditLogs), [state.auditLogs]);

  const activeBsPreview = useMemo(() => {
    try {
      return adToBs(activeDateAd).formatted;
    } catch {
      return 'Invalid AD Date';
    }
  }, [activeDateAd]);

  const handleVerifyChain = () => {
    const check = verifyAuditChain(state.auditLogs);
    if (check.valid) {
      setChainReport(
        tx(
          language,
          `All ${check.checkedCount} audit log records passed SHA-256 hash-chain verification.`,
          `सबै ${check.checkedCount} अडिट अभिलेखहरू SHA-256 ह्यास जाँचमा सफल भए।`
        )
      );
    } else {
      setChainReport(
        tx(
          language,
          `Tamper alert at sequence #${check.brokenAtSeq}.`,
          `क्रम संख्या #${check.brokenAtSeq} मा डेटा परिवर्तन भएको शंका छ।`
        )
      );
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-backup-${state.company.panVatNo}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onBackupExported?.();
  };

  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setRestoreStatus(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = verifyAndPrepareRestore(text);
      setRestoreCandidate(result);
    } catch {
      setRestoreCandidate({
        valid: false,
        error: 'Unable to read selected backup file.',
      });
    }
  };

  const handleApplyRestore = () => {
    if (!restoreCandidate?.valid || !restoreCandidate.state || !onApplyRestoredState) {
      return;
    }
    onApplyRestoredState(restoreCandidate.state);
    setRestoreStatus(
      `Restored verified books for ${restoreCandidate.summary?.companyName ?? 'company'} (${restoreCandidate.summary?.voucherCount ?? 0} vouchers).`
    );
    setRestoreCandidate(null);
  };

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateCompany) return;
    setCompanyMsg(null);
    try {
      adToBs(activeDateAd); // validate AD date range
      onUpdateCompany({
        legalName,
        tradeName,
        panVatNo,
        address,
        phone,
        operatorName,
        activeDateAd,
        terminalId: terminalDraft.trim().toUpperCase(),
        taxSlabScheme,
        blockOverCreditLimit: blockOverLimit,
      });
      setCompanyMsg({
        ok: true,
        text: tx(language, 'Business profile & accounting preferences updated.', 'व्यवसाय विवरण र लेखा सेटिङ अपडेट भयो।'),
      });
    } catch (err) {
      setCompanyMsg({
        ok: false,
        text: err instanceof Error ? err.message : tx(language, 'Unable to save business profile.', 'व्यवसाय विवरण सुरक्षित गर्न सकिएन।'),
      });
    }
  };

  const handleSubmitFreshBooks = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onStartFreshLedger) return;
    setFreshError('');
    try {
      adToBs(freshDateAd);
      onStartFreshLedger({
        legalName: freshName,
        tradeName: freshName,
        panVatNo: freshPan,
        address: freshAddress,
        phone: freshPhone || '-',
        operatorName: freshOperator || 'Administrator',
        activeDateAd: freshDateAd,
        openingCash: Number(freshCash) || 0,
        openingBank: Number(freshBank) || 0,
        taxSlabScheme,
      });
      setShowFreshWizard(false);
    } catch (err) {
      setFreshError(
        err instanceof Error ? err.message : 'Invalid fresh ledger details.'
      );
    }
  };

  const handleInspectCbmsJson = (
    billNo: string,
    docType: 'TAX_INVOICE' | 'CREDIT_NOTE'
  ) => {
    setCopied(false);
    if (docType === 'TAX_INVOICE') {
      const inv = state.invoices.find((i) => i.billNo === billNo);
      if (inv) {
        setCbmsPreview({
          ref: billNo,
          json: buildCbmsPayload(state, { type: 'INVOICE', invoice: inv }),
        });
      }
    } else {
      const cn = state.creditNotes.find((c) => c.creditNoteNo === billNo);
      if (cn) {
        setCbmsPreview({
          ref: billNo,
          json: buildCbmsPayload(state, { type: 'CREDIT_NOTE', creditNote: cn }),
        });
      }
    }
  };

  const handleCopyJson = async () => {
    if (!cbmsPreview) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(cbmsPreview.json, null, 2)
      );
      setCopied(true);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      {/* CBMS & Local Backup Control Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              {tx(
                language,
                'IRD Electronic Billing, Company Setup & Backup Console',
                'IRD इलेक्ट्रोनिक बिलिङ, व्यवसाय सेटअप र ब्याकअप'
              )}
            </h2>
            <p className="text-xs text-slate-600">
              {tx(language, 'Auth Ref:', 'स्वीकृति नं:')} <span className="font-mono">{state.company.irdAuthorizationRef}</span> ·{' '}
              {tx(language, 'Pending Offline Queue:', 'बाँकी अफलाइन लाम:')}{' '}
              <span className="font-semibold text-slate-900">{pendingCbmsCount}</span> ·{' '}
              {tx(language, 'Audit Hash Chain:', 'अडिट ह्यास चेन:')}{' '}
              <span
                className={
                  auditCheck.valid
                    ? 'text-emerald-700 font-medium'
                    : 'text-red-700 font-medium'
                }
              >
                {auditCheck.valid ? tx(language, 'Intact', 'सुरक्षित') : tx(language, 'Broken', 'बिग्रिएको')}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSyncCbms}
              disabled={pendingCbmsCount === 0}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                pendingCbmsCount > 0
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {pendingCbmsCount > 0
                ? tx(language, `Sync CBMS (${pendingCbmsCount})`, `CBMS सिंक (${pendingCbmsCount})`)
                : tx(language, 'CBMS Synced', 'CBMS सिंक भयो')}
            </button>

            <button
              type="button"
              onClick={handleVerifyChain}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {tx(language, 'Verify Audit', 'अडिट जाँच')}
            </button>

            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Backup', 'ब्याकअप')}
            </button>

            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Reset Demo', 'डेमो रिसेट')}
            </button>
          </div>
        </div>

        {/* Multi-Terminal Prefix Setting */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-600">
            {tx(
              language,
              'Offline Multi-Device Terminal Prefix (prevents duplicate invoice numbers across devices):',
              'अफलाइन बहु-उपकरण टर्मिनल प्रिफिक्स (फरक उपकरणमा उही बिल नम्बर नदोहोरिन):'
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={6}
              aria-label="Terminal ID Prefix"
              value={terminalDraft}
              onChange={(e) => setTerminalDraft(e.target.value.toUpperCase())}
              placeholder={tx(language, 'e.g. T1 (optional)', 'जस्तै T1 (ऐच्छिक)')}
              className="w-32 px-2.5 py-1 text-xs font-mono border border-slate-300 rounded"
            />
            <button
              type="button"
              onClick={() => onUpdateTerminalId(terminalDraft)}
              className="px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
            >
              {tx(language, 'Save Terminal', 'टर्मिनल राख्नुहोस्')}
            </button>
          </div>
        </div>
      </section>

      {chainReport && (
        <div className="p-3 bg-white border border-teal-200 rounded-md text-xs text-teal-900">
          {chainReport}
        </div>
      )}

      {/* Sub-Tabs + Guide Link */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          <button
            type="button"
            aria-pressed={subTab === 'materialized'}
            onClick={() => setSubTab('materialized')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'materialized'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tx(language, 'IRD Materialized View', 'IRD मटेरियलाइज्ड भ्यू')} ({materializedRows.length})
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'audit'}
            onClick={() => setSubTab('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tx(language, 'SHA-256 Audit Trail', 'SHA-256 अडिट लग')} ({state.auditLogs.length})
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'company'}
            onClick={() => setSubTab('company')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'company'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tx(language, 'Business Profile & Start Fresh', 'व्यवसाय विवरण र नयाँ खाता')}
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'backup'}
            onClick={() => setSubTab('backup')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'backup'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tx(language, 'Backup & Verified Restore', 'ब्याकअप र प्रमाणित रिस्टोर')}
          </button>
        </div>

        {onOpenGuide && (
          <HowItWorksLink
            topic={subTab === 'company' ? 'start' : 'safety'}
            language={language}
            onOpenGuide={onOpenGuide}
          />
        )}
      </div>

      {subTab === 'materialized' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Invoice Materialized View & CBMS API Payload Inspector', 'बीजक मटेरियलाइज्ड भ्यू र CBMS JSON जाँच')}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-3">{tx(language, 'FY', 'आ.व.')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Bill No', 'बिल नं')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Customer / PAN', 'ग्राहक / प्यान')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Date (BS / AD)', 'मिति (वि.सं. / AD)')}</th>
                  <th className="py-2.5 px-3 text-right">{tx(language, 'Taxable', 'करयोग्य')}</th>
                  <th className="py-2.5 px-3 text-right">{tx(language, 'VAT', 'भ्याट')}</th>
                  <th className="py-2.5 px-3 text-right">{tx(language, 'Total', 'जम्मा')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Synced', 'सिंक')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Active', 'सक्रिय')}</th>
                  <th className="py-2.5 px-3 text-right">CBMS JSON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {materializedRows.map((row) => (
                  <tr key={row.billNo} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {row.fiscalYear}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {row.billNo}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="text-slate-900">{row.customerName}</span>
                      <span className="text-slate-400 font-mono ml-1.5">
                        ({row.customerPan})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                      {formatBsDisplay(row.billDateBs)} ·{' '}
                      <span className="font-mono text-[11px]">{row.billDateAd}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatNpr(row.taxableAmount, false)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatNpr(row.taxAmount, false)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                      {formatNpr(row.totalAmount, false)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={
                          row.syncedWithIrd
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {row.syncedWithIrd ? tx(language, 'Yes', 'छ') : tx(language, 'Queued', 'लाममा')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={
                          row.isActive ? 'text-slate-800' : 'text-red-700 font-medium'
                        }
                      >
                        {row.isActive ? tx(language, 'Yes', 'सक्रिय') : tx(language, 'No (CN)', 'रद्द (CN)')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleInspectCbmsJson(row.billNo, row.documentType)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                      >
                        <Code2 className="w-3 h-3" aria-hidden="true" />
                        JSON
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'audit' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Tamper-Evident Forensic Activity Log', 'अपरिवर्तनीय फरेन्सिक गतिविधि लग')}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-3">{tx(language, 'Seq', 'क्रम')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Timestamp (BS / ISO)', 'समय (वि.सं. / ISO)')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Action', 'कार्य')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Reference', 'सन्दर्भ')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'Summary', 'विवरण')}</th>
                  <th className="py-2.5 px-3">{tx(language, 'SHA-256 Chain', 'SHA-256 ह्यास')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...state.auditLogs].reverse().map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      #{log.seq}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                      <div>{formatBsDisplay(log.dateBs)}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {log.timestampIso.slice(0, 19).replace('T', ' ')}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-800">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                      {log.entityRef}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 max-w-md">
                      {log.summary}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                      {log.entryHash.slice(0, 14)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Company Profile & Start Fresh Ledger */}
      {subTab === 'company' && (
        <div
          id="company-profile-card"
          className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${focusTarget === 'company-profile-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Building2 className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {tx(language, 'Business Profile & Accounting Controls', 'व्यवसाय विवरण र लेखा नियन्त्रण')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tx(language, 'Printed on all A4/80mm IRD Tax Invoices, Party Statements, and CBMS payloads.', 'सबै A4/80mm कर बीजक, पार्टी स्टेटमेन्ट र CBMS मा छापिन्छ।')}
                </p>
              </div>
            </div>

            {companyMsg && (
              <div
                className={`p-2.5 text-xs rounded border ${
                  companyMsg.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {companyMsg.text}
              </div>
            )}

            <form onSubmit={handleSaveCompany} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="comp-legal" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Registered Legal Name', 'दर्ता भएको कानूनी नाम')}
                  </label>
                  <input
                    id="comp-legal"
                    type="text"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="comp-trade" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Shop / Trade Name', 'पसल / व्यापारिक नाम')}
                  </label>
                  <input
                    id="comp-trade"
                    type="text"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="comp-pan" className="block font-medium text-slate-700 mb-1">
                    {tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
                  </label>
                  <input
                    id="comp-pan"
                    type="text"
                    maxLength={9}
                    value={panVatNo}
                    onChange={(e) => setPanVatNo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="comp-phone" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Contact Phone', 'सम्पर्क फोन')}
                  </label>
                  <input
                    id="comp-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="comp-operator" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Operator / Cashier', 'सञ्चालक / क्यासियर')}
                  </label>
                  <input
                    id="comp-operator"
                    type="text"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="comp-addr" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Business Address', 'व्यवसायको ठेगाना')}
                </label>
                <input
                  id="comp-addr"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="comp-date" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Active Business Date (AD)', 'सक्रिय कारोबार मिति (AD)')} → {tx(language, 'BS:', 'वि.सं.:')} {formatBsDisplay(activeBsPreview)}
                  </label>
                  <input
                    id="comp-date"
                    type="date"
                    value={activeDateAd}
                    onChange={(e) => setActiveDateAd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="comp-slab" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Payroll Income Tax Schedule', 'तलब आयकर स्ल्याब तालिका')}
                  </label>
                  <select
                    id="comp-slab"
                    value={taxSlabScheme}
                    onChange={(e) =>
                      setTaxSlabScheme(e.target.value as TaxSlabScheme)
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="FY_2083_84_UNIFIED">
                      {tx(language, 'FY 2083/84 Unified (10L–40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०–४० लाख · १%–२९%)')}
                    </option>
                    <option value="FY_2082_83_CLASSIC">
                      {tx(language, 'FY 2082/83 Classic (5L/6L · 1%–39%)', 'आ.व. २०८२/८३ पुरानो (५/६ लाख · १%–३९%)')}
                    </option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2 pt-1 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blockOverLimit}
                  onChange={(e) => setBlockOverLimit(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {tx(
                    language,
                    'Strictly block Udharo credit invoices when a customer exceeds their NPR credit limit (otherwise allow supervised override).',
                    'ग्राहकको उधारो सीमा नाघेमा उधारो बिल रोक्नुहोस् (अन्यथा अनुमति लिएर जारी गर्न मिल्छ)।'
                  )}
                </span>
              </label>

              {onUpdateCompany && (
                <div className="pt-2">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                  >
                    {tx(language, 'Save Business Profile', 'व्यवसाय विवरण सुरक्षित गर्नुहोस्')}
                  </button>
                </div>
              )}
            </form>
          </section>

          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Sparkles className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {tx(language, 'Start Fresh Business Books', 'नयाँ सफा खाता सुरु गर्नुहोस्')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tx(
                    language,
                    'Replace sample demo data with a clean opening ledger for your real shop or firm.',
                    'नमूना डेमो डेटा हटाएर तपाईंको वास्तविक पसल वा संस्थाको सफा खाता सुरु गर्नुहोस्।'
                  )}
                </p>
              </div>
            </div>

            {!showFreshWizard ? (
              <div className="space-y-3 text-xs text-slate-600">
                <p>
                  {tx(
                    language,
                    'Tip: Download a JSON backup first if you want to keep your current test ledger. Starting fresh resets invoices, purchases, and parties while keeping the standard Nepal Chart of Accounts intact.',
                    'सुझाव: हालको परीक्षण डेटा राख्न चाहनुहुन्छ भने पहिले JSON ब्याकअप डाउनलोड गर्नुहोस्। नयाँ खाता सुरु गर्दा नेपाल चार्ट अफ एकाउन्ट्स यथावत रहनेछ।'
                  )}
                </p>
                {onStartFreshLedger && (
                  <button
                    type="button"
                    onClick={() => {
                      setFreshError('');
                      setShowFreshWizard(true);
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                  >
                    {tx(language, 'Open Fresh Books Setup', 'नयाँ खाता सेटअप खोल्नुहोस्')}
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitFreshBooks} className="space-y-3 text-xs">
                {freshError && (
                  <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                    {freshError}
                  </div>
                )}
                <div>
                  <label htmlFor="fresh-name" className="block font-medium text-slate-700 mb-1">
                    {tx(language, 'Business Legal Name', 'व्यवसायको कानूनी नाम')}
                  </label>
                  <input
                    id="fresh-name"
                    type="text"
                    value={freshName}
                    onChange={(e) => setFreshName(e.target.value)}
                    placeholder="e.g. Pokhara Kirana & Suppliers Pvt. Ltd."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fresh-pan" className="block font-medium text-slate-700 mb-1">
                      {tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
                    </label>
                    <input
                      id="fresh-pan"
                      type="text"
                      maxLength={9}
                      value={freshPan}
                      onChange={(e) => setFreshPan(e.target.value)}
                      placeholder="609876543"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="fresh-date" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Opening Date (AD)', 'सुरुवाती मिति (AD)')}
                    </label>
                    <input
                      id="fresh-date"
                      type="date"
                      value={freshDateAd}
                      onChange={(e) => setFreshDateAd(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fresh-addr" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Address', 'ठेगाना')}
                    </label>
                    <input
                      id="fresh-addr"
                      type="text"
                      value={freshAddress}
                      onChange={(e) => setFreshAddress(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="fresh-op" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Operator Name', 'सञ्चालकको नाम')}
                    </label>
                    <input
                      id="fresh-op"
                      type="text"
                      value={freshOperator}
                      onChange={(e) => setFreshOperator(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fresh-cash" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Opening Cash (GL 1010)', 'सुरुवाती नगद (GL 1010)')}
                    </label>
                    <input
                      id="fresh-cash"
                      type="number"
                      min="0"
                      value={freshCash}
                      onChange={(e) => setFreshCash(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="fresh-bank" className="block font-medium text-slate-700 mb-1">
                      {tx(language, 'Opening Bank (GL 1020)', 'सुरुवाती बैंक (GL 1020)')}
                    </label>
                    <input
                      id="fresh-bank"
                      type="number"
                      min="0"
                      value={freshBank}
                      onChange={(e) => setFreshBank(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowFreshWizard(false)}
                    className="px-3 py-1.5 font-medium text-slate-700 border border-slate-300 rounded"
                  >
                    {tx(language, 'Cancel', 'रद्द गर्नुहोस्')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
                  >
                    {tx(language, 'Initialize Clean Books', 'नयाँ सफा खाता खोल्नुहोस्')}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* Offline Backup Export & Verified Restore */}
      {subTab === 'backup' && (
        <section
          id="backup-restore-card"
          className={`bg-white border border-slate-200 rounded-lg p-6 space-y-5 ${focusTarget === 'backup-restore-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {tx(language, 'Offline JSON Backup & Verified Ledger Restore', 'अफलाइन JSON ब्याकअप र प्रमाणित रिस्टोर')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tx(
                  language,
                  'Every imported backup is checked for SHA-256 hash-chain integrity, Trial Balance equality, and Balance Sheet balance before replacing your device ledger.',
                  'ब्याकअप रिस्टोर गर्नु अघि SHA-256 ह्यास चेन, ट्रायल ब्यालेन्स र वासलात सन्तुलन स्वतः प्रमाणित हुन्छ।'
                )}
              </p>
              <p className="text-[11px] font-mono text-slate-600 mt-1">
                {tx(language, 'Last Exported Backup:', 'अन्तिम डाउनलोड ब्याकअप:')}{' '}
                {lastBackupIso
                  ? lastBackupIso.slice(0, 16).replace('T', ' ')
                  : tx(language, 'Never exported yet', 'अहिलेसम्म ब्याकअप लिइएको छैन')}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Download Full JSON Backup', 'पूर्ण JSON ब्याकअप डाउनलोड')}
            </button>
          </div>

          {restoreStatus && (
            <div className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-md flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{restoreStatus}</span>
            </div>
          )}

          <div className="p-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 space-y-3 text-xs">
            <label
              htmlFor="restore-json-file"
              className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span>
                {tx(language, 'Select a Kosh `.json` Backup File to Verify & Restore', 'जाँच र रिस्टोर गर्न कोष `.json` ब्याकअप फाइल छान्नुहोस्')}
              </span>
            </label>
            <input
              id="restore-json-file"
              type="file"
              accept=".json,application/json"
              onChange={handleBackupFileSelected}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-slate-300 file:text-xs file:font-medium file:bg-white file:text-slate-700 hover:file:bg-slate-100"
            />
          </div>

          {restoreCandidate && (
            <div
              className={`p-4 rounded-lg border text-xs space-y-3 ${
                restoreCandidate.valid
                  ? 'bg-emerald-50/50 border-emerald-300'
                  : 'bg-red-50 border-red-200'
              }`}
            >
              {!restoreCandidate.valid ? (
                <div className="flex items-start gap-2 text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {tx(language, 'Backup Verification Failed', 'ब्याकअप प्रमाणीकरण असफल')}
                    </p>
                    <p className="mt-0.5">{restoreCandidate.error}</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2 text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        {tx(
                          language,
                          'Backup Passed SHA-256 Chain, Trial Balance & Balance Sheet Verification',
                          'ब्याकअपले SHA-256 चेन, ट्रायल ब्यालेन्स र वासलात जाँच पास गर्यो'
                        )}
                      </p>
                      <p className="mt-1 text-slate-700">
                        {tx(language, 'Company:', 'व्यवसाय:')} <span className="font-semibold">{restoreCandidate.summary?.companyName}</span> · {tx(language, 'PAN', 'प्यान')}{' '}
                        <span className="font-mono">{restoreCandidate.summary?.panVatNo}</span> · {tx(language, 'FY', 'आ.व.')}{' '}
                        <span className="font-mono">{restoreCandidate.summary?.fiscalYear}</span> ·{' '}
                        {restoreCandidate.summary?.invoiceCount} {tx(language, 'invoices', 'बीजक')} ·{' '}
                        {restoreCandidate.summary?.voucherCount} {tx(language, 'vouchers', 'भौचर')} ·{' '}
                        {restoreCandidate.summary?.auditEntries} {tx(language, 'audit records', 'अडिट अभिलेख')}
                      </p>
                    </div>
                  </div>
                  {onApplyRestoredState && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleApplyRestore}
                        className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                      >
                        {tx(language, 'Confirm & Restore Verified Books', 'प्रमाणित खाता रिस्टोर गर्नुहोस्')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestoreCandidate(null)}
                        className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                      >
                        {tx(language, 'Discard', 'हटाउनुहोस्')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* CBMS JSON Inspector Modal */}
      {cbmsPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cbms-json-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="cbms-json-title" className="text-base font-semibold text-slate-900">
                {tx(language, 'IRD CBMS API Payload', 'IRD CBMS API पेलोड')} — {cbmsPreview.ref}
              </h3>
              <button
                type="button"
                onClick={() => setCbmsPreview(null)}
                aria-label="Close CBMS JSON modal"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-3 bg-slate-900 text-slate-100 rounded-md text-xs font-mono overflow-x-auto max-h-80">
              {JSON.stringify(cbmsPreview.json, null, 2)}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                {copied ? tx(language, 'Copied JSON', 'JSON कपी भयो') : tx(language, 'Copy Payload', 'JSON कपी गर्नुहोस्')}
              </button>
              <button
                type="button"
                onClick={() => setCbmsPreview(null)}
                className="px-4 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
              >
                {tx(language, 'Close', 'बन्द गर्नुहोस्')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
