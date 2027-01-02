import React, { useMemo } from 'react';
import { ArrowRight, Printer, ShieldCheck } from 'lucide-react';
import { runIrdInspectionRehearsal } from '../../core/ird/rehearsalChecklist';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface IrdRehearsalPanelProps {
  state: KoshLedgerState;
  language: Language;
  onNavigate?: (section: NavSection, subTab?: string) => void;
}

export const IrdRehearsalPanel: React.FC<IrdRehearsalPanelProps> = ({
  state,
  language,
  onNavigate,
}) => {
  const report = useMemo(() => runIrdInspectionRehearsal(state), [state]);

  const overallTone =
    report.failCount > 0 ? 'critical' : report.warnCount > 0 ? 'caution' : 'positive';
  const overallText =
    report.failCount > 0
      ? tx(language, `${report.failCount} Blocker(s)`, `${report.failCount} अवरोध`)
      : report.warnCount > 0
        ? tx(language, `${report.warnCount} Review Item(s)`, `${report.warnCount} समीक्षा`)
        : tx(language, 'Inspection Ready', 'निरिक्षण तयार');

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden text-xs">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'IRD Field-Inspection Rehearsal', 'IRD स्थलगत निरिक्षण पूर्व-अभ्यास')}
            </h3>
            <p className="text-ink-muted mt-0.5">
              {tx(
                language,
                `FY ${report.fiscalYear} · ${report.passCount} passed · ${report.warnCount} review · ${report.failCount} blocker`,
                `आ.व. ${report.fiscalYear} · ${report.passCount} सफल · ${report.warnCount} समीक्षा · ${report.failCount} अवरोध`
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 no-print">
          <StatusLabel tone={overallTone}>{overallText}</StatusLabel>
          <Button size="xs" variant="secondary" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print Dossier', 'प्रतिवेदन प्रिन्ट')}
          </Button>
        </div>
      </div>

      <div className="divide-y divide-border-hairline">
        {report.items.map((item) => (
          <div key={item.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-ink-primary">
                  {language === 'ne' ? item.titleNe : item.titleEn}
                </p>
                <StatusLabel
                  tone={item.status === 'PASS' ? 'positive' : item.status === 'WARN' ? 'caution' : 'critical'}
                >
                  {item.status === 'PASS'
                    ? tx(language, 'Pass', 'सफल')
                    : item.status === 'WARN'
                      ? tx(language, 'Review', 'समीक्षा')
                      : tx(language, 'Fix', 'सुधार')}
                </StatusLabel>
              </div>
              <p className="text-ink-secondary">
                {language === 'ne' ? item.detailNe : item.detailEn}
              </p>
            </div>
            {onNavigate && item.targetSection && (
              <Button
                size="xs"
                variant="secondary"
                className="shrink-0 self-start sm:self-center no-print"
                onClick={() => onNavigate(item.targetSection!, item.targetSubTab)}
              >
                {tx(language, 'Open', 'खोल्नुहोस्')}
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};
