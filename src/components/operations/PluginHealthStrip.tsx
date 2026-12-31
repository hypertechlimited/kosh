import React from 'react';
import { Activity, ShieldCheck } from 'lucide-react';
import { tx } from '../../core/i18n';
import { KOSH_HOST_VERSION } from '../../core/plugins/packGovernance';
import { defaultPluginCircuitBreaker } from '../../core/plugins/sandboxRuntime';
import type { Language } from '../../core/types';
import { StatusLabel } from '../ui';

export interface PluginHealthStripProps {
  language: Language;
  registeredCount: number;
  enabledCount: number;
  signedCount: number;
}

export const PluginHealthStrip: React.FC<PluginHealthStripProps> = ({
  language,
  registeredCount,
  enabledCount,
  signedCount,
}) => {
  const tripped = defaultPluginCircuitBreaker.getTrippedSnapshots();
  const openCount = tripped.filter((s) => s.state === 'OPEN').length;

  return (
    <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2.5">
        <Activity className="w-4 h-4 text-ink-secondary shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold text-ink-primary">
            {tx(language, `Plugin Runtime v${KOSH_HOST_VERSION}`, `प्लगइन रनटाइम v${KOSH_HOST_VERSION}`)}
          </p>
          <p className="text-ink-muted font-mono tabular-nums">
            {tx(
              language,
              `${enabledCount}/${registeredCount} active · ${signedCount} signed pack(s) · ${tripped.length} fault snapshot(s)`,
              `${enabledCount}/${registeredCount} सक्रिय · ${signedCount} हस्ताक्षरित · ${tripped.length} त्रुटि रेकर्ड`
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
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
      </div>
    </div>
  );
};
