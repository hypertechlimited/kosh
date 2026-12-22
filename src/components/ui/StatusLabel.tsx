import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

export type StatusTone = 'positive' | 'caution' | 'critical' | 'neutral';

export interface StatusLabelProps {
  tone: StatusTone;
  children: ReactNode;
  showIcon?: boolean;
  className?: string;
}

const TONE_TEXT: Record<StatusTone, string> = {
  positive: 'text-emerald-700 dark:text-emerald-400',
  caution: 'text-amber-700 dark:text-amber-400',
  critical: 'text-rose-700 dark:text-rose-400',
  neutral: 'text-slate-600 dark:text-slate-400',
};

const TONE_ICON = {
  positive: CheckCircle2,
  caution: Clock,
  critical: XCircle,
  neutral: AlertTriangle,
};

/**
 * Zero-pill semantic status indicator combining color with explicit text and optional icon
 * so status is never conveyed by hue alone.
 */
export function StatusLabel({
  tone,
  children,
  showIcon = true,
  className = '',
}: StatusLabelProps) {
  const Icon = TONE_ICON[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${TONE_TEXT[tone]} ${className}`}
    >
      {showIcon ? <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" /> : null}
      <span>{children}</span>
    </span>
  );
}
