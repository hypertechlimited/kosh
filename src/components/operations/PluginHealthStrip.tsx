import React from 'react';
import { Activity, RotateCcw, ShieldCheck } from 'lucide-react';
import { tx } from '../../core/i18n';
import { KOSH_HOST_VERSION } from '../../core/plugins/packGovernance';
import { defaultPluginCircuitBreaker } from '../../core/plugins/sandboxRuntime';
import type { Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface PluginHealthStripProps {
  language: Language;
  registeredCount: number;
  enabledCount: number;
  signedCount: number;
  onResetCircuits?: (() => void) | undefined;
}

export const PluginHealthStrip: React.FC<PluginHealthStripProps> = ({
  language,
  registeredCount,
  enabledCount,
  signedCount,
  onResetCircuits,
}) => {
  const all = defaultPluginCircuitBreaker.getAllSnapshots();
  const tripped = all.filter((s) => s.state !== 'CLOSED' || s.totalFailures > 0);
  const openCount = tripped.filter((s) => s.state === 'OPEN').length;
  const totalRuns = all.reduce((sum, s) => sum + s.totalExecutions, 0);
  const maxMs = all.reduce((max, s) => Math.max(max, s.maxDurationMs), 0);
  const slowCount = all.filter((s) => s.slowExecutions > 0).length;

  return (
    <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <Activity className="w-4 h-4 text-ink-secondary shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold text-ink-primary">
            {tx(language, `Plugin Runtime v${KOSH_HOST_VERSION}`, `प्लगइन रनटाइम v${KOSH_HOST_VERSION}`)}
          </p>
          <p className="text-ink-muted font-mono tabular-nums break-words">
            {tx(
              language,
              `${enabledCount}/${registeredCount} active · ${signedCount} signed · ${totalRuns} runs · max ${maxMs.toFixed(1)}ms${slowCount > 0 ? ` · ${slowCount} slow` : ''}`,
              `${enabledCount}/${registeredCount} सक्रिय · ${signedCount} हस्ताक्षरित · ${totalRuns} रन · अधिकतम ${maxMs.toFixed(1)}ms`
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {openCount > 0 ? (
          <StatusLabel tone="critical">
            {tx(language, `${openCount} circuit open`, `${openCount} अस्थायी रोक`)}
          </StatusLabel>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-status-positive font-medium">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'All circuits healthy', 'सबै प्लगइन स्वस्थ')}
          </span>
        )}
        {tripped.length > 0 && onResetCircuits ? (
          <Button size="xs" variant="secondary" onClick={onResetCircuits}>
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            {tx(language, 'Reset Circuits', 'सर्किट रिसेट')}
          </Button>
        ) : null}
      </div>
    </div>
  );
};
