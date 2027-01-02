import React, { useMemo, useState } from 'react';
import { CheckCircle2, Puzzle, Search, ShieldCheck } from 'lucide-react';
import { BUSINESS_MODE_PRESETS } from '../../core/customization';
import { tx } from '../../core/i18n';
import {
  getEnabledPluginIds,
  getPluginCircuitHealth,
  getRegisteredPlugins,
  resetPluginCircuit,
  runPluginConformanceSuite,
} from '../../core/plugins/harness';
import { PLUGIN_CATEGORY_MAP, type PluginCategory } from '../../core/plugins/verticalPlugs';
import type { BusinessModePreset, KoshLedgerState, Language } from '../../core/types';
import { Button, EmptyState, SelectField, StatusLabel, TextField } from '../ui';

interface PluginCatalogPanelProps {
  state: KoshLedgerState;
  language: Language;
  readOnly: boolean;
  onTogglePlugin: (pluginId: string, enabled: boolean) => void;
  onSyncBusinessMode: (mode: BusinessModePreset) => void;
  onJumpToTab: (tab: 'petrol' | 'construction' | 'restaurant' | 'batch' | 'services') => void;
}

const CATEGORY_LABELS: Record<PluginCategory | 'ALL', { en: string; ne: string }> = {
  ALL: { en: 'All Categories', ne: 'सबै श्रेणी' },
  FUEL_FLEET: { en: 'Fuel & Fleet', ne: 'इन्धन र सवारी' },
  PROJECTS_SITE: { en: 'Construction & Projects', ne: 'निर्माण परियोजना' },
  HOSPITALITY_FOOD: { en: 'Restaurant, Hotel & Bakery', ne: 'होटल, रेस्टुरेन्ट र बेकरी' },
  INVENTORY_BATCH: { en: 'Batch & Inventory', ne: 'ब्याच र गोदाम' },
  DAILY_SERVICES: { en: 'Daily Life Services', ne: 'दैनिक सेवा' },
  CORE_FINANCE: { en: 'Core Finance & IRD', ne: 'वित्त र IRD' },
  HARDWARE_IO: { en: 'Thermal & Print I/O', ne: 'प्रिन्ट र हार्डवेयर' },
  CONNECTORS: { en: 'Connectors & Import', ne: 'कनेक्टर र आयात' },
};

const QUICK_OPEN_TAB: Record<string, 'petrol' | 'construction' | 'restaurant' | 'batch' | 'services'> = {
  'plug-petrol-pump-ops': 'petrol',
  'plug-fleet-fuel-log': 'petrol',
  'plug-construction-project-track': 'construction',
  'plug-restaurant-kot-ops': 'restaurant',
  'plug-batch-traceability-guard': 'batch',
  'plug-dairy-fat-snf': 'services',
  'plug-auto-workshop-jobcard': 'services',
  'plug-clinic-diagnostic-queue': 'services',
  'plug-hotel-lodge-folio': 'services',
  'plug-bakery-production-yield': 'services',
  'plug-school-tuition-tracker': 'services',
  'plug-salon-appointment-ops': 'services',
};

const MODE_KEYS = Object.keys(BUSINESS_MODE_PRESETS) as BusinessModePreset[];

export const PluginCatalogPanel: React.FC<PluginCatalogPanelProps> = ({
  state,
  language,
  readOnly,
  onTogglePlugin,
  onSyncBusinessMode,
  onJumpToTab,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PluginCategory | 'ALL'>('ALL');
  const [circuitTick, setCircuitTick] = useState(0);
  const [conformanceResult, setConformanceResult] = useState<{
    passed: boolean;
    checkedPlugins: number;
    sealedCoreVerified: boolean;
    failCount: number;
    warnCount: number;
  } | null>(null);

  const plugins = useMemo(() => getRegisteredPlugins([], state.company), [state.company]);
  const enabledSet = useMemo(() => new Set(getEnabledPluginIds(state.company)), [state.company]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plugins.filter((p) => {
      const cat = PLUGIN_CATEGORY_MAP[p.manifest.id] ?? 'CORE_FINANCE';
      if (category !== 'ALL' && cat !== category) return false;
      if (!q) return true;
      return (
        p.manifest.id.toLowerCase().includes(q) ||
        p.manifest.name.toLowerCase().includes(q) ||
        p.manifest.nameNe.toLowerCase().includes(q) ||
        p.manifest.description.toLowerCase().includes(q)
      );
    });
  }, [plugins, category, query]);

  const handleRunConformance = () => {
    const res = runPluginConformanceSuite(state);
    setConformanceResult({
      passed: res.passed,
      checkedPlugins: res.checkedPlugins,
      sealedCoreVerified: res.sealedCoreVerified,
      failCount: res.findings.filter((f) => f.severity === 'FAIL').length,
      warnCount: res.findings.filter((f) => f.severity === 'WARN').length,
    });
  };

  return (
    <div className="space-y-5">
      {/* Harness toolbar */}
      <div className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
              <Puzzle className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {tx(
                language,
                `Plugin Harness Catalog (${enabledSet.size}/${plugins.length} active)`,
                `प्लगइन हार्नेस सूची (${enabledSet.size}/${plugins.length} सक्रिय)`
              )}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              {tx(
                language,
                'Sandboxed read-only plugins verified against the sealed double-entry core.',
                'सबै प्लगइनहरू दोहोरो लेखा कोर सुरक्षित राख्दै स्यान्डबक्समा चल्छन्।'
              )}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={handleRunConformance}>
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            {tx(language, 'Run Conformance Check', 'सुरक्षा परीक्षण चलाउनुहोस्')}
          </Button>
        </div>

        {conformanceResult ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-hairline bg-surface-muted px-3 py-2 text-xs">
            <StatusLabel
              tone={conformanceResult.passed ? 'positive' : 'critical'}
              showIcon
            >
              {conformanceResult.passed
                ? tx(language, 'Sealed core verified & conformance passed', 'सुरक्षा परीक्षण सफल')
                : tx(language, 'Conformance check reported failures', 'परीक्षणमा त्रुटि भेटियो')}
            </StatusLabel>
            <span className="font-mono text-ink-secondary">
              {conformanceResult.checkedPlugins} plugins · {conformanceResult.warnCount} warn · {conformanceResult.failCount} fail
            </span>
          </div>
        ) : null}

        {/* One-click business mode preset switcher */}
        <div className="space-y-2 border-t border-border-hairline pt-3">
          <p className="text-xs font-medium text-ink-secondary">
            {tx(language, 'One-click business mode presets', 'व्यवसाय अनुसार प्लगइन सेट')}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
            {MODE_KEYS.map((mode) => {
              const profile = BUSINESS_MODE_PRESETS[mode];
              const isActive = (state.company.businessMode ?? 'ALL') === mode;
              return (
                <Button
                  key={mode}
                  size="xs"
                  variant={isActive ? 'primary' : 'subtle'}
                  disabled={readOnly}
                  onClick={() => onSyncBusinessMode(mode)}
                  className="justify-start text-left"
                >
                  {isActive ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : null}
                  <span className="truncate">{tx(language, profile.labelEn, profile.labelNe)}</span>
                </Button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-3.5 pointer-events-none" aria-hidden="true" />
          <TextField
            label={tx(language, 'Search plugins', 'प्लगइन खोज्नुहोस्')}
            hideLabel
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx(language, 'Search petrol, construction, KOT, batch, dairy, salon...', 'पेट्रोल, निर्माण, KOT, ब्याच, डेरी खोज्नुहोस्...')}
            className="pl-9"
          />
        </div>
        <SelectField
          label={tx(language, 'Category', 'श्रेणी')}
          hideLabel
          value={category}
          onChange={(e) => setCategory(e.target.value as PluginCategory | 'ALL')}
        >
          {(Object.keys(CATEGORY_LABELS) as Array<PluginCategory | 'ALL'>).map((cat) => (
            <option key={cat} value={cat}>
              {tx(language, CATEGORY_LABELS[cat].en, CATEGORY_LABELS[cat].ne)}
            </option>
          ))}
        </SelectField>
      </div>

      {/* Plugin grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((plug) => {
          const isOn = enabledSet.has(plug.manifest.id);
          const openTab = QUICK_OPEN_TAB[plug.manifest.id];
          const cat = PLUGIN_CATEGORY_MAP[plug.manifest.id] ?? 'CORE_FINANCE';
          const health = getPluginCircuitHealth(plug.manifest.id);
          const tripped = health.state !== 'CLOSED' || health.consecutiveFailures > 0;
          void circuitTick;
          return (
            <div
              key={plug.manifest.id}
              className="rounded-lg border border-border-hairline bg-surface-panel p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-ink-primary">
                      {tx(language, plug.manifest.name, plug.manifest.nameNe)}
                    </h4>
                    <p className="text-xs text-ink-muted font-mono">
                      v{plug.manifest.version} · {tx(language, CATEGORY_LABELS[cat].en, CATEGORY_LABELS[cat].ne)}
                    </p>
                  </div>
                  <StatusLabel
                    tone={health.state === 'OPEN' ? 'critical' : isOn ? 'positive' : 'neutral'}
                    showIcon={false}
                  >
                    {health.state === 'OPEN'
                      ? tx(language, 'Circuit Open', 'सर्किट बन्द')
                      : isOn
                        ? tx(language, 'Active', 'सक्रिय')
                        : tx(language, 'Off', 'बन्द')}
                  </StatusLabel>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {tx(language, plug.manifest.description, plug.manifest.descriptionNe)}
                </p>
                {tripped ? (
                  <p className="text-xs text-status-caution font-mono">
                    {health.state} · {health.totalFailures} fault(s)
                    {health.lastError ? ` · ${health.lastError.slice(0, 60)}` : ''}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline/70">
                <span
                  className="text-xs text-ink-muted font-mono truncate max-w-full sm:max-w-[60%]"
                  title={plug.manifest.capabilities.join(', ')}
                >
                  {plug.manifest.capabilities.join(' · ')}
                </span>
                <div className="flex items-center gap-1.5">
                  {tripped && !readOnly ? (
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => {
                        resetPluginCircuit(plug.manifest.id);
                        setCircuitTick((t) => t + 1);
                      }}
                    >
                      {tx(language, 'Reset', 'रिसेट')}
                    </Button>
                  ) : null}
                  {openTab ? (
                    <Button size="xs" variant="ghost" onClick={() => onJumpToTab(openTab)}>
                      {tx(language, 'Open', 'खोल्नुहोस्')}
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant={isOn ? 'secondary' : 'primary'}
                    disabled={readOnly}
                    onClick={() => onTogglePlugin(plug.manifest.id, !isOn)}
                  >
                    {isOn ? tx(language, 'Disable', 'बन्द') : tx(language, 'Enable', 'सक्रिय')}
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {filtered.length === 0 ? (
        <EmptyState
          icon={Puzzle}
          title={tx(language, 'No plugins match this filter', 'कुनै प्लगइन भेटिएन')}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setQuery('');
                setCategory('ALL');
              }}
            >
              {tx(language, 'Clear Filters', 'फिल्टर हटाउनुहोस्')}
            </Button>
          }
        />
      ) : null}
    </div>
  );
};
