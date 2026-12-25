import React from 'react';
import { AlertCircle, AlertTriangle } from 'lucide-react';
import {
  getPreFilingIssueTitle,
  type PreFilingIssue,
} from '../../core/ird/preFilingChecks';
import type { Language } from '../../core/types';

export interface PreFilingBadgeProps {
  issues?: PreFilingIssue[];
  language: Language;
}

/** Compact inline warning/blocker marker for ledger table rows. */
export const PreFilingBadge: React.FC<PreFilingBadgeProps> = ({ issues, language }) => {
  if (!issues || issues.length === 0) return null;
  const hasBlocker = issues.some((i) => i.severity === 'blocker');
  const titleText = issues.map((i) => getPreFilingIssueTitle(i, language)).join(' · ');

  return (
    <span
      title={titleText}
      aria-label={titleText}
      className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
        hasBlocker
          ? 'text-rose-700 dark:text-rose-400'
          : 'text-amber-700 dark:text-amber-400'
      }`}
    >
      {hasBlocker ? (
        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      <span className="font-mono tabular-nums">{issues.length}</span>
    </span>
  );
};
