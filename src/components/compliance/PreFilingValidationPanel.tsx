import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  getPreFilingIssueDetail,
  getPreFilingIssueTitle,
  runPreFilingChecks,
  type PreFilingAnnex,
  type PreFilingReport,
} from '../../core/ird/preFilingChecks';
import type { NavSection } from '../../core/navigation';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface PreFilingValidationPanelProps {
  state: KoshLedgerState;
  language: Language;
  compact?: boolean;
  onNavigate?: (section: NavSection, subTab?: string) => void;
}

export const PreFilingValidationPanel: React.FC<PreFilingValidationPanelProps> = ({
  state,
  language,
  compact = false,
  onNavigate,
}) => {
  const [selectedAnnex, setSelectedAnnex] = useState<PreFilingAnnex | 'ALL'>('ALL');
  const [expanded, setExpanded] = useState(!compact);

  const report: PreFilingReport = useMemo(() => runPreFilingChecks(state), [state]);

  const filteredIssues = useMemo(
    () =>
      selectedAnnex === 'ALL'
        ? report.issues
        : report.issues.filter((issue) => issue.annex === selectedAnnex),
    [report.issues, selectedAnnex]
  );

  const overallTone =
    report.blockerCount > 0 ? 'critical' : report.warningCount > 0 ? 'caution' : 'positive';

  const overallLabel =
    report.blockerCount > 0
      ? tx(
          language,
          `${report.blockerCount} blocker(s)`,
          `${report.blockerCount} गम्भीर त्रुटि`
        )
      : report.warningCount > 0
        ? tx(
            language,
            `${report.warningCount} warning(s)`,
            `${report.warningCount} चेतावनी`
          )
        : tx(language, 'Filing Ready', 'दाखिलाको लागि तयार');

  return (
    <section
      aria-label={tx(language, 'IRD Annex pre-filing validation', 'IRD अनुसूची दाखिला पूर्व जाँच')}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Compact Header / Summary Row */}
      <div className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          {report.blockerCount > 0 ? (
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          ) : report.warningCount > 0 ? (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  'Pre-Filing Checks · Annex 5, 7 & 13',
                  'दाखिला पूर्व जाँच · अनुसूची ५, ७ र १३'
                )}
              </h3>
              <StatusLabel tone={overallTone} pulse={report.blockerCount > 0}>
                {overallLabel}
              </StatusLabel>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                `FY ${report.fiscalYear} · Checks PAN format, VAT 13% parity, serial gaps, duplicate bills, TDS deposits, and Annex 13 limits.`,
                `आ.व. ${report.fiscalYear} · प्यान, १३% भ्याट मिलान, क्रम संख्या, दोहोरिएको बिल, TDS र अनुसूची १३ सीमा जाँच।`
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {compact && onNavigate && (
            <Button
              size="xs"
              variant="secondary"
              onClick={() => onNavigate('compliance', 'prefiling')}
              className="whitespace-nowrap"
            >
              {tx(language, 'Open Checks', 'जाँच खोल्नुहोस्')}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          )}
          {report.totalCount > 0 && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? (
                <>
                  {tx(language, 'Hide', 'लुकाउनुहोस्')}
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  {tx(language, `Details (${report.totalCount})`, `विवरण (${report.totalCount})`)}
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Per-Annex Summary Strip */}
      <div className="px-4 sm:px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSelectedAnnex('ALL');
            setExpanded(true);
          }}
          className={`min-h-8 px-2.5 rounded-md text-xs font-medium border transition-colors ${
            selectedAnnex === 'ALL'
              ? 'border-teal-700 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          {tx(language, `All (${report.totalCount})`, `सबै (${report.totalCount})`)}
        </button>

        {report.annexSummaries.map((sum) => {
          const active = selectedAnnex === sum.annex;
          const dotColor =
            sum.status === 'blocker'
              ? 'text-rose-600 dark:text-rose-400'
              : sum.status === 'attention'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400';
          return (
            <button
              key={sum.annex}
              type="button"
              onClick={() => {
                setSelectedAnnex(sum.annex);
                setExpanded(true);
              }}
              className={`min-h-8 px-2.5 rounded-md text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'border-teal-700 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span className={dotColor} aria-hidden="true">●</span>
              <span>{language === 'ne' ? sum.labelNe : sum.labelEn}</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {sum.totalCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Expandable Issue Drill-Down */}
      {expanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {filteredIssues.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              {tx(
                language,
                'No discrepancies found in this Annex for the active fiscal year.',
                'चालु आर्थिक वर्षमा यस अनुसूचीमा कुनै त्रुटि भेटिएन।'
              )}
            </div>
          ) : (
            filteredIssues.slice(0, compact ? 5 : 40).map((issue) => (
              <div
                key={issue.id}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusLabel
                      tone={issue.severity === 'blocker' ? 'critical' : 'caution'}
                      showIcon={false}
                    >
                      {issue.severity === 'blocker'
                        ? tx(language, 'Blocker', 'रोक')
                        : tx(language, 'Warning', 'चेतावनी')}
                    </StatusLabel>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {issue.annex.replace('_', ' ')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {getPreFilingIssueTitle(issue, language)}
                    </span>
                    <span className="font-mono text-teal-800 dark:text-teal-300">
                      {issue.docRef}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    {getPreFilingIssueDetail(issue, language)}
                  </p>
                </div>

                {onNavigate && (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => onNavigate(issue.targetSection, issue.targetSubTab)}
                    className="whitespace-nowrap self-start sm:self-center shrink-0"
                  >
                    {tx(language, 'Review', 'हेर्नुहोस्')}
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))
          )}
          {compact && filteredIssues.length > 5 && onNavigate && (
            <div className="px-5 py-2.5 bg-slate-50/60 dark:bg-slate-950/30 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                {tx(
                  language,
                  `Showing 5 of ${filteredIssues.length} findings.`,
                  `${filteredIssues.length} मध्ये ५ वटा विवरण देखाइएको छ।`
                )}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('compliance', 'prefiling')}
                className="font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                {tx(language, 'View all in IRD Compliance', 'सबै IRD अनुपालनमा हेर्नुहोस्')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
