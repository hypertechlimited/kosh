import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

export type StatusTone = 'positive' | 'caution' | 'critical' | 'neutral';

export interface StatusLabelProps {
  tone: StatusTone;
  children: ReactNode;
  showIcon?: boolean;
  /** Gentle opacity pulse strictly for live pending sync / pending payment states. */
  pulse?: boolean;
  /** Pass the underlying state value (e.g. "SYNCED" / "PENDING_SYNC") to trigger a smooth settle transition on change. */
  transitionKey?: string;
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
 * so status is never conveyed by hue alone. Supports subtle pulse for pending live states
 * and smooth settle transitions when state changes.
 */
export function StatusLabel({
  tone,
  children,
  showIcon = true,
  pulse = false,
  transitionKey,
  className = '',
}: StatusLabelProps) {
  const Icon = TONE_ICON[tone];
  return (
    <span
      key={transitionKey}
      className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap transition-colors duration-200 ${transitionKey ? 'kosh-badge-settle' : ''} ${TONE_TEXT[tone]} ${className}`}
    >
      {showIcon ? (
        <Icon
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${pulse ? 'kosh-status-pulse' : ''}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ) : null}
      <span className={pulse && !showIcon ? 'kosh-status-pulse' : ''}>{children}</span>
    </span>
  );
}
