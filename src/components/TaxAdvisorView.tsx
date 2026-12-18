import React, { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, Search, Sparkles, Wifi, WifiOff } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { computeFinancialSummary } from '../core/doubleEntry';
import { GuideTopicId } from '../core/navigation';
import {
  answerOfflineTaxQuery,
  runDeterministicComplianceAudit,
} from '../core/offlineComplianceEngine';
import { KoshLedgerState, Language } from '../core/types';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { HowItWorksLink } from './HowItWorksLink';

interface TaxAdvisorViewProps {
  state: KoshLedgerState;
  language: Language;
  focusTarget?: string;
  onOpenGuide?: (topic: GuideTopicId) => void;
}

const SAMPLE_QUESTIONS = [
  'Review my VAT Maskebari position and 25th BS filing deadline',
  'Summarize pending TDS liabilities and Nepal statutory rates',
  'Check Annex 13 counterparties above NPR 1,00,000',
  'Verify Inventory valuation, COGS, and low-stock alerts',
];

export const TaxAdvisorView: React.FC<TaxAdvisorViewProps> = ({
  state,
  language,
  focusTarget,
  onOpenGuide,
}) => {
  const isOnline = useOnlineStatus();
  const [question, setQuestion] = useState(SAMPLE_QUESTIONS[0]);
  const [answer, setAnswer] = useState(() => answerOfflineTaxQuery(SAMPLE_QUESTIONS[0], state));
  const [modeLabel, setModeLabel] = useState<'OFFLINE' | 'ONLINE_CA' | 'FALLBACK'>('OFFLINE');
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const audit = useMemo(() => runDeterministicComplianceAudit(state), [state]);
  const summary = useMemo(
    () => computeFinancialSummary(state.accounts, state.journalEntries, state.purchases),
    [state.accounts, state.journalEntries, state.purchases]
  );

  // Anonymized aggregate ledger metrics only (no customer/supplier PII)
  const anonymizedLedgerContext = useMemo(() => {
    return [
      `Fiscal Year: ${state.company.fiscalYear}`,
      `Payroll Slab Scheme: ${state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED'}`,
      `Net Sales: ${formatNpr(summary.netSales)} (Output VAT: ${formatNpr(summary.outputVat)})`,
      `Input VAT Credit: ${formatNpr(summary.inputVat)}`,
      `Net VAT Payable: ${formatNpr(summary.netVatPayable)} (Next due: ${formatBsDisplay(audit.nextVatDueBs)})`,
      `Udharo Receivable GL 1100: ${formatNpr(summary.receivablesUdharo)}`,
      `Pending TDS GL 2200: ${formatNpr(summary.tdsPayable)} (Earliest due: ${formatBsDisplay(audit.nextTdsDueBs)})`,
      `Pending SSF/PF GL 2300: ${formatNpr(summary.ssfPayable)}`,
      `Inventory GL 1300: ${formatNpr(summary.inventoryGlBalance)}`,
      `Annex 13 Counterparties >= NPR 100,000: ${audit.annex13AboveLakhCount}`,
      `Compliance Audit: ${audit.passCount}/${audit.checks.length} passed, ${audit.actionCount} action item(s)`,
    ].join('\n');
  }, [audit, state.company.fiscalYear, state.company.taxSlabScheme, summary]);

  const runOffline = (q: string) => {
    setAnswer(answerOfflineTaxQuery(q, state));
    setModeLabel('OFFLINE');
    setFallbackNote(null);
  };

  const runHybridQuery = async (q: string, forceOffline = false) => {
    const trimmed = q.trim();
    if (!trimmed) return;

    if (forceOffline || !isOnline) {
      runOffline(trimmed);
      if (!forceOffline && !isOnline) {
        setModeLabel('FALLBACK');
        setFallbackNote(
          language === 'ne'
            ? 'तपाईं अफलाइन हुनुहुन्छ — स्थानीय नेपाल कर इन्जिनबाट उत्तर दिइयो।'
            : 'Device is offline — answered locally via the Deterministic Nepal Tax Engine.'
        );
      }
      return;
    }

    setLoading(true);
    setFallbackNote(null);
    try {
      const response = await fetch('/api/tax-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          ledgerContext: anonymizedLedgerContext,
        }),
      });

      if (response.status === 404 || response.status === 405) {
        setAnswer(answerOfflineTaxQuery(trimmed, state));
        setModeLabel('FALLBACK');
        setFallbackNote(
          language === 'ne'
            ? 'स्ट्याटिक होस्टिङ मोड (ब्याकएन्ड API छैन) — स्थानीय नेपाल कर इन्जिनबाट उत्तर दिइयो।'
            : 'Static offline deployment detected (no backend API) — answered locally via the Deterministic Nepal Tax Engine.'
        );
        return;
      }

      const payload = (await response.json().catch(() => ({}))) as {
        answer?: string;
        error?: string;
      };

      if (!response.ok || !payload.answer) {
        throw new Error(
          payload.error || 'Online advisor unavailable; using local deterministic rules.'
        );
      }

      setAnswer(payload.answer);
      setModeLabel('ONLINE_CA');
    } catch (err) {
      setAnswer(answerOfflineTaxQuery(trimmed, state));
      setModeLabel('FALLBACK');
      setFallbackNote(
        err instanceof Error
          ? `${err.message} (Answered with local offline engine)`
          : 'Switched to local deterministic Nepal tax engine.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRunQuery = (e: React.FormEvent) => {
    e.preventDefault();
    void runHybridQuery(question, false);
  };

  const handlePreset = (sample: string) => {
    setQuestion(sample);
    runOffline(sample);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {language === 'ne'
              ? 'हाइब्रिड नेपाल कर तथा IRD अनुपालन सल्लाहकार'
              : 'Hybrid Nepal Tax & IRD Compliance Advisor'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'ne'
              ? 'अफलाइन हुँदा १००% स्थानीय कर नियम र अनलाइन हुँदा अनुपातमा आधारित CA विश्लेषण।'
              : 'Runs 100% locally offline against Nepal VAT Act 2052 & Income Tax Act 2058, with optional online CA reasoning using aggregate ledger totals.'}
          </p>
        </div>
        {onOpenGuide && (
          <HowItWorksLink topic="reports" language={language} onOpenGuide={onOpenGuide} />
        )}
      </div>

      {/* Deterministic 6-Point Ledger Audit Checklist */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Live Deterministic Audit ({audit.passCount} Passed · {audit.actionCount} Action Item(s))
          </h3>
          <span className="text-xs text-slate-500 font-mono">
            Next VAT/TDS Due: {formatBsDisplay(audit.nextVatDueBs)}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {audit.checks.map((check) => (
            <div key={check.id} className="px-5 py-3.5 flex items-start gap-3">
              {check.status === 'PASS' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    {language === 'ne' ? check.titleNe : check.title}
                  </p>
                  <span className="text-[11px] font-mono text-slate-500">{check.statutoryRef}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{check.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Hybrid Tax Rule & Online CA Advisor Query */}
      <section
        id="tax-advisor-card"
        className={`bg-white border border-slate-200 rounded-lg p-5 space-y-4 ${
          focusTarget === 'tax-advisor-card' ? 'kosh-focus-highlight' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            )}
            <span>
              {modeLabel === 'ONLINE_CA'
                ? 'Mode: Online CA Reasoning (Aggregate Ledger Context)'
                : modeLabel === 'FALLBACK'
                  ? 'Mode: Offline Deterministic Fallback'
                  : 'Mode: Offline Deterministic Nepal Tax Engine'}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Zero customer PII leaves your device
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => handlePreset(sample)}
              className="text-left px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:border-teal-600 transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>

        <form onSubmit={handleRunQuery} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="offline-tax-query" className="sr-only">
            Ask Nepal tax and compliance query
          </label>
          <input
            id="offline-tax-query"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Query VAT, TDS rates, Annex 13, Credit Notes, Salary Slabs, or Stock Valuation..."
            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
          <button
            type="button"
            onClick={() => void runHybridQuery(question, true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            Evaluate Offline
          </button>
          {isOnline && (
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              {loading ? 'Analyzing...' : 'Ask Online CA'}
            </button>
          )}
        </form>

        {fallbackNote && (
          <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900">
            {fallbackNote}
          </div>
        )}

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 whitespace-pre-wrap leading-relaxed font-mono">
          {answer}
        </div>
      </section>
    </div>
  );
};
