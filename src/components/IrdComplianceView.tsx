import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Download,
  RefreshCw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { manualFallbackSheet } from '../core/cbmsQueue';
import { loadCbmsQueueFromDb } from '../storage/koshStore';
import { tx } from '../core/i18n';
import {
  buildCbmsPayload,
  buildMaterializedView,
  verifyAuditChain,
} from '../core/irdEngine';
import { runPreFilingChecks } from '../core/ird/preFilingChecks';
import type { GuideTopicId, NavSection, SettingsTabId } from '../core/navigation';
import { buildAnnex3ReadinessPack, type Annex3ReadinessPack } from '../core/paymentsEngine';
import { isReadOnlyRole, type StaffRole } from '../core/security';
import type {
  AuditLogEntry,
  CbmPayloadPreview,
  KoshLedgerState,
  Language,
} from '../core/types';
import { CbmsModals } from './compliance/CbmsModals';
import { PreFilingValidationPanel } from './compliance/PreFilingValidationPanel';
import { HowItWorksLink } from './HowItWorksLink';
import { Button, DataTable, SegmentedTabs, StatusLabel, type DataTableColumn } from './ui';

export interface IrdComplianceViewProps {
  state: KoshLedgerState;
  workspaceId?: string;
  pendingCbmsCount: number;
  language?: Language;
  requestedSubTab?: string;
  activeStaffRole?: StaffRole | null;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onOpenSettingsTab?: (tab: SettingsTabId) => void;
  onNavigate?: (section: NavSection, subTab?: string) => void;
  onSyncCbms: () => void;
}

type ComplianceSubTab = 'materialized' | 'prefiling' | 'audit';

function mapComplianceSubTab(req?: string): ComplianceSubTab {
  if (req === 'audit') return 'audit';
  if (req === 'prefiling') return 'prefiling';
  return 'materialized';
}

export const IrdComplianceView: React.FC<IrdComplianceViewProps> = ({
  state,
  workspaceId,
  pendingCbmsCount,
  language = 'en',
  requestedSubTab,
  activeStaffRole,
  onOpenGuide,
  onOpenSettingsTab,
  onNavigate,
  onSyncCbms,
}) => {
  const [subTab, setSubTab] = useState<ComplianceSubTab>(mapComplianceSubTab(requestedSubTab));
  const [chainReport, setChainReport] = useState<string | null>(null);
  const [cbmsPreview, setCbmsPreview] = useState<{
    ref: string;
    json: CbmPayloadPreview;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [fallbackSheetText, setFallbackSheetText] = useState<string | null>(null);
  const [annex3Pack, setAnnex3Pack] = useState<Annex3ReadinessPack | null>(null);

  useEffect(() => {
    if (requestedSubTab === 'audit' || requestedSubTab === 'materialized' || requestedSubTab === 'prefiling') {
      setSubTab(requestedSubTab);
    }
  }, [requestedSubTab]);

  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);

  const materializedRows = useMemo(
    () => buildMaterializedView(state.invoices, state.creditNotes),
    [state.invoices, state.creditNotes]
  );

  const auditCheck = useMemo(() => verifyAuditChain(state.auditLogs), [state.auditLogs]);
  const preFilingReport = useMemo(() => runPreFilingChecks(state), [state]);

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
      await navigator.clipboard.writeText(JSON.stringify(cbmsPreview.json, null, 2));
      setCopied(true);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      {/* CBMS & Audit Control Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'IRD Electronic Billing & Forensic Audit Console',
                'IRD इलेक्ट्रोनिक बिलिङ र फरेन्सिक अडिट'
              )}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tx(language, 'Auth Ref:', 'स्वीकृति नं:')}{' '}
              <span className="font-mono">{state.company.irdAuthorizationRef}</span> ·{' '}
              {tx(language, 'Pending Offline Queue:', 'बाँकी अफलाइन लाम:')}{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">{pendingCbmsCount}</span> ·{' '}
              {tx(language, 'Audit Hash Chain:', 'अडिट ह्यास चेन:')}{' '}
              <span
                className={
                  auditCheck.valid
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-rose-700 dark:text-rose-400 font-medium'
                }
              >
                {auditCheck.valid ? tx(language, 'Intact', 'सुरक्षित') : tx(language, 'Broken', 'बिग्रिएको')}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="primary"
              onClick={onSyncCbms}
              disabled={pendingCbmsCount === 0 || readOnlyAuditor}
              className="whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {pendingCbmsCount > 0
                ? tx(language, `Sync CBMS (${pendingCbmsCount})`, `CBMS सिंक (${pendingCbmsCount})`)
                : tx(language, 'CBMS Synced', 'CBMS सिंक भयो')}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={handleVerifyChain}
              className="whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              {tx(language, 'Verify Audit', 'अडिट जाँच')}
            </Button>
          </div>
        </div>

        {/* Clean shortcut links to consolidated Settings tabs */}
        {onOpenSettingsTab && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <p className="text-slate-500 dark:text-slate-400">
              {tx(
                language,
                'Company profile, terminal prefix, PIN security, backups, and encrypted server sync now live in Account & Settings.',
                'कम्पनी विवरण, टर्मिनल प्रिफिक्स, पिन सुरक्षा, ब्याकअप र सर्भर सिङ्क अब खाता र सेटिङमा उपलब्ध छन्।'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="xs"
                variant="secondary"
                onClick={() => onOpenSettingsTab('business')}
                className="whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Business & Tax', 'व्यवसाय र कर')}
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => onOpenSettingsTab('sync')}
                className="whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Sync & Vault', 'सिङ्क र भल्ट')}
              </Button>
            </div>
          </div>
        )}
      </section>

      {chainReport && (
        <div
          role="status"
          className="p-3 bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-md text-xs text-teal-900 dark:text-teal-200"
        >
          {chainReport}
        </div>
      )}

      {/* Sub-Tabs + Guide Link */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          ariaLabel={tx(language, 'IRD compliance sections', 'IRD अनुपालन खण्डहरू')}
          items={[
            {
              id: 'materialized',
              label: `${tx(language, 'IRD Materialized View', 'IRD मटेरियलाइज्ड भ्यू')} (${materializedRows.length})`,
            },
            {
              id: 'prefiling',
              label: `${tx(language, 'Pre-Filing Checks', 'पूर्व जाँच')} (${preFilingReport.totalCount})`,
            },
            {
              id: 'audit',
              label: `${tx(language, 'SHA-256 Audit Trail', 'SHA-256 अडिट लग')} (${state.auditLogs.length})`,
            },
          ]}
        />

        {onOpenGuide && (
          <HowItWorksLink topic="safety" language={language} onOpenGuide={onOpenGuide} />
        )}
      </div>

      {subTab === 'prefiling' && (
        <PreFilingValidationPanel
          state={state}
          language={language}
          onNavigate={onNavigate}
        />
      )}

      {subTab === 'materialized' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Invoice Materialized View & CBMS API Payload Inspector', 'बीजक मटेरियलाइज्ड भ्यू र CBMS JSON जाँच')}
            </h3>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAnnex3Pack(buildAnnex3ReadinessPack(state))}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Annex 3 Pack', 'अनुसूची ३ प्याक')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void loadCbmsQueueFromDb(workspaceId).then((queue) => {
                    setFallbackSheetText(manualFallbackSheet(queue));
                  });
                }}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'CBMS Manual Fallback Sheet', 'CBMS म्यानुअल सिट')}
              </Button>
            </div>
          </div>
          <div className="p-3 sm:p-4">
            <DataTable
              rows={materializedRows}
              rowKey={(row) => row.billNo}
              columns={[
                {
                  key: 'fy',
                  header: tx(language, 'FY', 'आ.व.'),
                  cell: (row) => <span className="font-mono text-slate-600 dark:text-slate-400">{row.fiscalYear}</span>,
                },
                {
                  key: 'billNo',
                  header: tx(language, 'Bill No', 'बिल नं'),
                  primary: true,
                  cell: (row) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{row.billNo}</span>,
                },
                {
                  key: 'customer',
                  header: tx(language, 'Customer / PAN', 'ग्राहक / प्यान'),
                  cell: (row) => (
                    <span>
                      <span className="text-slate-900 dark:text-slate-100">{row.customerName}</span>
                      <span className="text-slate-400 dark:text-slate-500 font-mono ml-1.5">({row.customerPan})</span>
                    </span>
                  ),
                },
                {
                  key: 'date',
                  header: tx(language, 'Date (BS / AD)', 'मिति (वि.सं. / AD)'),
                  cell: (row) => (
                    <span className="whitespace-nowrap text-slate-600 dark:text-slate-400">
                      {formatBsDisplay(row.billDateBs, language)} · <span className="font-mono text-xs">{row.billDateAd}</span>
                    </span>
                  ),
                },
                {
                  key: 'taxable',
                  header: tx(language, 'Taxable', 'करयोग्य'),
                  align: 'right',
                  numeric: true,
                  cell: (row) => formatNpr(row.taxableAmount, false, language),
                },
                {
                  key: 'vat',
                  header: tx(language, 'VAT', 'भ्याट'),
                  align: 'right',
                  numeric: true,
                  cell: (row) => formatNpr(row.taxAmount, false, language),
                },
                {
                  key: 'total',
                  header: tx(language, 'Total', 'जम्मा'),
                  align: 'right',
                  numeric: true,
                  cell: (row) => <span className="font-medium">{formatNpr(row.totalAmount, false, language)}</span>,
                },
                {
                  key: 'synced',
                  header: tx(language, 'Synced', 'सिंक'),
                  cell: (row) => (
                    <StatusLabel
                      tone={row.syncedWithIrd ? 'positive' : 'caution'}
                      pulse={!row.syncedWithIrd}
                      transitionKey={row.syncedWithIrd ? 'SYNCED' : 'PENDING'}
                    >
                      {row.syncedWithIrd ? tx(language, 'Yes', 'छ') : tx(language, 'Queued', 'लाममा')}
                    </StatusLabel>
                  ),
                },
                {
                  key: 'active',
                  header: tx(language, 'Active', 'सक्रिय'),
                  cell: (row) =>
                    row.isActive ? (
                      <StatusLabel tone="neutral" showIcon={false}>
                        {tx(language, 'Yes', 'सक्रिय')}
                      </StatusLabel>
                    ) : (
                      <StatusLabel tone="critical">
                        {tx(language, 'No (CN)', 'रद्द (CN)')}
                      </StatusLabel>
                    ),
                },
                {
                  key: 'json',
                  header: 'CBMS JSON',
                  align: 'right',
                  cell: (row) => (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => handleInspectCbmsJson(row.billNo, row.documentType)}
                      className="font-mono"
                    >
                      <Code2 className="w-3 h-3" aria-hidden="true" />
                      JSON
                    </Button>
                  ),
                },
              ]}
            />
          </div>
        </section>
      )}

      {subTab === 'audit' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Tamper-Evident Forensic Activity Log', 'अपरिवर्तनीय फरेन्सिक गतिविधि लग')}
            </h3>
          </div>
          <div className="p-3 sm:p-4">
            <DataTable
              columns={[
                {
                  key: 'seq',
                  header: tx(language, 'Seq', 'क्रम'),
                  numeric: true,
                  muted: true,
                  hideOnMobile: true,
                  cell: (log: AuditLogEntry) => `#${log.seq}`,
                },
                {
                  key: 'action',
                  header: tx(language, 'Action & Ref', 'कार्य र सन्दर्भ'),
                  primary: true,
                  cell: (log: AuditLogEntry) => (
                    <div>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{log.entityRef}</p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{log.action}</p>
                    </div>
                  ),
                },
                {
                  key: 'time',
                  header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                  muted: true,
                  cell: (log: AuditLogEntry) => (
                    <div>
                      <div>{formatBsDisplay(log.dateBs, language)}</div>
                      <div className="font-mono text-xs text-slate-400 dark:text-slate-500">
                        {log.timestampIso.slice(0, 19).replace('T', ' ')}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'summary',
                  header: tx(language, 'Summary', 'विवरण'),
                  cell: (log: AuditLogEntry) => <span className="text-slate-700 dark:text-slate-300">{log.summary}</span>,
                },
                {
                  key: 'hash',
                  header: tx(language, 'SHA-256 Chain', 'SHA-256 ह्यास'),
                  hideOnMobile: true,
                  numeric: true,
                  muted: true,
                  cell: (log: AuditLogEntry) => `${log.entryHash.slice(0, 14)}…`,
                },
              ] satisfies DataTableColumn<AuditLogEntry>[]}
              rows={[...state.auditLogs].reverse()}
              rowKey={(log) => log.id}
              caption={tx(language, 'Forensic audit trail', 'अडिट लग')}
              size="xs"
            />
          </div>
        </section>
      )}

      <CbmsModals
        state={state}
        language={language}
        cbmsPreview={cbmsPreview}
        copied={copied}
        onCopyJson={handleCopyJson}
        onCloseCbmsPreview={() => setCbmsPreview(null)}
        annex3Pack={annex3Pack}
        onCloseAnnex3Pack={() => setAnnex3Pack(null)}
        fallbackSheetText={fallbackSheetText}
        onCloseFallbackSheet={() => setFallbackSheetText(null)}
      />
    </div>
  );
};
