import React, { useMemo, useState } from 'react';
import { Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { buildTaxSlabReferencePdfHtml, printSanitizedHtmlReport } from '../../core/ledgerPdfExport';
import {
  calculateNepalSalaryTds2083,
  getDefaultTaxRulePack,
  validateAndParseTaxRulePack,
} from '../../core/nepalTaxSuite';
import type {
  CompanyProfile,
  Language,
  TaxRulePack,
  TaxSlabRuleEntry,
  TdsCategoryCode,
} from '../../core/types';
import { Button, Modal, SegmentedTabs, TextField } from '../ui';

type SlabScheduleKey = 'unifiedSalarySlabs' | 'classicSingleSlabs' | 'classicMarriedSlabs';

export interface TaxSlabConfigModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  company?: CompanyProfile | undefined;
  activePack?: TaxRulePack | undefined;
  fiscalYear: string;
  onSaveRulePack: (rawJson: string) => void;
}

const TDS_LABELS: Readonly<Record<string, { en: string; ne: string }>> = {
  RENT_10: { en: 'Rent TDS (Heading 11112)', ne: 'भाडा कर (TDS)' },
  SERVICE_VAT_1_5: { en: 'Service w/ VAT Invoice', ne: 'भ्याट सहित सेवा' },
  SERVICE_NON_VAT_15: { en: 'Service w/o VAT (PAN)', ne: 'भ्याट बिना सेवा' },
  CONSULTING_15: { en: 'Consulting / Audit', ne: 'परामर्श / अडिट' },
  FREIGHT_2_5: { en: 'Freight / Transport', ne: 'ढुवानी सेवा' },
  CONTRACT_1_5: { en: 'Contract / Supply', ne: 'ठेक्का / आपूर्ति' },
};

function clonePack(pack: TaxRulePack): TaxRulePack {
  return {
    ...pack,
    unifiedSalarySlabs: pack.unifiedSalarySlabs.map((s) => ({ ...s })),
    classicSingleSlabs: pack.classicSingleSlabs.map((s) => ({ ...s })),
    classicMarriedSlabs: pack.classicMarriedSlabs.map((s) => ({ ...s })),
    tdsRates: { ...pack.tdsRates },
  };
}

export const TaxSlabConfigModal: React.FC<TaxSlabConfigModalProps> = ({
  open,
  onClose,
  language,
  company,
  activePack,
  fiscalYear,
  onSaveRulePack,
}) => {
  const initialPack = useMemo(
    () => clonePack(activePack ?? getDefaultTaxRulePack(fiscalYear)),
    [activePack, fiscalYear]
  );

  const [draft, setDraft] = useState<TaxRulePack>(initialPack);
  const [scheduleKey, setScheduleKey] = useState<SlabScheduleKey>('unifiedSalarySlabs');
  const [simGross, setSimGross] = useState('1200000');
  const [simSsf, setSimSsf] = useState(true);
  const [simFemale, setSimFemale] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const activeSlabs = draft[scheduleKey];

  const updateSlab = (index: number, patch: Partial<TaxSlabRuleEntry>) => {
    setErrorMsg('');
    setDraft((prev) => {
      const next = prev[scheduleKey].map((row, idx) =>
        idx === index ? { ...row, ...patch } : row
      );
      return { ...prev, [scheduleKey]: next };
    });
  };

  const addBracket = () => {
    setErrorMsg('');
    setDraft((prev) => {
      const list = prev[scheduleKey];
      if (list.length >= 10) return prev;
      const insertAt = Math.max(0, list.length - 1);
      const last = list[list.length - 1] ?? { limitWidthNpr: null, rate: 0.3 };
      const nextList = [
        ...list.slice(0, insertAt),
        { limitWidthNpr: 500000, rate: Math.max(0.01, last.rate - 0.05) },
        last,
      ];
      return { ...prev, [scheduleKey]: nextList };
    });
  };

  const removeBracket = (index: number) => {
    setErrorMsg('');
    setDraft((prev) => {
      const list = prev[scheduleKey];
      if (list.length <= 2 || index === list.length - 1) return prev;
      return { ...prev, [scheduleKey]: list.filter((_, i) => i !== index) };
    });
  };

  const updateTdsRate = (code: TdsCategoryCode, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setDraft((prev) => ({
      ...prev,
      tdsRates: { ...prev.tdsRates, [code]: Math.max(0, Math.min(50, val)) },
    }));
  };

  const simScheme =
    scheduleKey === 'unifiedSalarySlabs' ? 'FY_2083_84_UNIFIED' : 'FY_2082_83_CLASSIC';

  const simResult = useMemo(() => {
    const grossNum = Math.max(0, Number(simGross) || 0);
    return calculateNepalSalaryTds2083({
      annualGrossSalary: grossNum,
      isMarriedCouple: scheduleKey === 'classicMarriedSlabs',
      isSsfEnrolled: simSsf,
      isFemaleResident: simFemale,
      annualRetirementContribution: 0,
      taxSlabScheme: simScheme,
      rulePack: draft,
    });
  }, [simGross, scheduleKey, simSsf, simFemale, simScheme, draft]);

  const effectiveRatePct =
    simResult.annualGrossSalary > 0
      ? (simResult.netAnnualTax / simResult.annualGrossSalary) * 100
      : 0;

  const buildSavablePack = (): TaxRulePack => {
    const cleanFy = draft.effectiveFy.trim() || fiscalYear;
    const base: TaxRulePack = {
      version: 1,
      packId: draft.packId.trim() || `np-ird-custom-${cleanFy.replace('/', '-')}`,
      title: draft.title.trim() || `Custom IRD Tax Slabs (${cleanFy})`,
      effectiveFy: cleanFy,
      updatedAtIso: new Date().toISOString(),
      trustLevel: 'CUSTOM_UNVERIFIED',
      unifiedSalarySlabs: draft.unifiedSalarySlabs,
      classicSingleSlabs: draft.classicSingleSlabs,
      classicMarriedSlabs: draft.classicMarriedSlabs,
      femaleRebateRate: draft.femaleRebateRate,
      tdsRates: draft.tdsRates,
    };
    return base;
  };

  const handleSave = () => {
    setErrorMsg('');
    const candidate = buildSavablePack();
    const raw = JSON.stringify(candidate);
    const check = validateAndParseTaxRulePack(raw);
    if (!check.valid) {
      setErrorMsg(check.error || tx(language, 'Invalid tax slab configuration.', 'अमान्य कर स्ल्याब सेटिङ।'));
      return;
    }
    try {
      onSaveRulePack(raw);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx(language, 'Failed to save tax slabs.', 'कर स्ल्याब सुरक्षित हुन सकेन।'));
    }
  };

  const handleResetBuiltIn = () => {
    setErrorMsg('');
    setDraft(clonePack(getDefaultTaxRulePack(fiscalYear)));
  };

  const handlePrintReference = () => {
    const html = buildTaxSlabReferencePdfHtml({
      company,
      language,
      pack: buildSavablePack(),
      dateAd: company?.activeDateAd,
    });
    printSanitizedHtmlReport({
      rawHtml: html,
      title: `ird-tax-slabs-${draft.effectiveFy.replace('/', '-')}`,
      format: 'a4',
    });
  };

  let runningCumulative = 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="tax-slab-config-title"
      title={tx(language, 'IRD Nepal Tax Slab Configurator', 'आन्तरिक राजस्व कर स्ल्याब कन्फिगरेसन')}
      size="lg"
    >
      <div className="space-y-4 text-xs">
        {errorMsg && (
          <div className="p-2.5 rounded border border-status-critical-border bg-status-critical-soft text-status-critical">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <TextField
            id="slab-pack-title"
            label={tx(language, 'Rule Schedule Title', 'नियम तालिकाको नाम')}
            value={draft.title}
            onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
          />
          <TextField
            id="slab-pack-fy"
            label={tx(language, 'Effective FY (e.g. 2083/84)', 'लागू आ.व. (जस्तै 2083/84)')}
            value={draft.effectiveFy}
            onChange={(e) => setDraft((p) => ({ ...p, effectiveFy: e.target.value }))}
            className="font-mono"
          />
          <TextField
            id="slab-female-rebate"
            label={tx(language, 'Female Rebate (%)', 'महिला कर छुट (%)')}
            type="number"
            min="0"
            max="50"
            step="0.5"
            value={String(Number((draft.femaleRebateRate * 100).toFixed(2)))}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) {
                setDraft((p) => ({ ...p, femaleRebateRate: Math.max(0, Math.min(0.5, v / 100)) }));
              }
            }}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs<SlabScheduleKey>
            ariaLabel={tx(language, 'Salary tax slab schedule', 'तलब कर स्ल्याब तालिका')}
            value={scheduleKey}
            onChange={setScheduleKey}
            items={[
              { id: 'unifiedSalarySlabs', label: tx(language, 'Unified (2083/84+)', 'एकीकृत (२०८३/८४+)') },
              { id: 'classicSingleSlabs', label: tx(language, 'Classic Single', 'पुरानो एकल') },
              { id: 'classicMarriedSlabs', label: tx(language, 'Classic Couple', 'पुरानो दम्पती') },
            ]}
          />
          <Button type="button" size="xs" variant="secondary" onClick={addBracket} disabled={activeSlabs.length >= 10}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add Bracket', 'नयाँ स्ल्याब थप्नुहोस्')}
          </Button>
        </div>

        <div className="overflow-x-auto border border-border-hairline rounded-md">
          <table data-print-table="true" className="w-full text-xs border-collapse">
            <thead className="bg-surface-muted border-b border-border-hairline">
              <tr>
                <th className="px-3 py-2 text-left font-medium text-ink-muted w-10">#</th>
                <th className="px-3 py-2 text-left font-medium text-ink-muted">{tx(language, 'Cumulative Range (NPR)', 'जम्मा आय दायरा (रु.)')}</th>
                <th className="px-3 py-2 text-right font-medium text-ink-muted w-36">{tx(language, 'Band Width', 'स्ल्याब चौडाइ')}</th>
                <th className="px-3 py-2 text-right font-medium text-ink-muted w-24">{tx(language, 'Rate (%)', 'दर (%)')}</th>
                <th className="px-2 py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {activeSlabs.map((row, idx) => {
                const start = runningCumulative;
                const isLast = idx === activeSlabs.length - 1;
                const rangeLabel = isLast
                  ? `${tx(language, 'Above', 'माथि')} ${formatNpr(start, false, language)}`
                  : `${formatNpr(start, false, language)} – ${formatNpr(start + (row.limitWidthNpr ?? 0), false, language)}`;
                if (!isLast && row.limitWidthNpr !== null) {
                  runningCumulative += row.limitWidthNpr;
                }
                return (
                  <tr key={`${scheduleKey}-${idx}`}>
                    <td className="px-3 py-2 font-mono text-ink-muted">{idx + 1}</td>
                    <td className="px-3 py-2 font-mono tabular-nums text-ink-primary whitespace-nowrap">{rangeLabel}</td>
                    <td className="px-3 py-1.5 text-right">
                      {isLast ? (
                        <span className="font-mono text-ink-muted">{tx(language, 'Open / Balance', 'बाँकी सबै')}</span>
                      ) : (
                        <TextField
                          id={`slab-width-${idx}`}
                          label={`Bracket ${idx + 1} width`}
                          hideLabel
                          type="number"
                          min="1"
                          step="10000"
                          value={String(row.limitWidthNpr ?? 0)}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 0) {
                              updateSlab(idx, { limitWidthNpr: v });
                            }
                          }}
                          className="font-mono tabular-nums text-right"
                        />
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <TextField
                        id={`slab-rate-${idx}`}
                        label={`Bracket ${idx + 1} rate`}
                        hideLabel
                        type="number"
                        min="0"
                        max="75"
                        step="0.5"
                        value={String(Number((row.rate * 100).toFixed(2)))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            updateSlab(idx, { rate: Math.max(0, Math.min(0.75, v / 100)) });
                          }
                        }}
                        className="font-mono tabular-nums text-right"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {!isLast && activeSlabs.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeBracket(idx)}
                          aria-label={tx(language, 'Remove bracket', 'स्ल्याब हटाउनुहोस्')}
                          className="inline-flex items-center justify-center w-7 h-7 rounded text-ink-muted hover:text-status-critical hover:bg-surface-muted"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Live What-If Simulator */}
        <div className="p-3.5 rounded-md border border-border-hairline bg-surface-muted/50 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-ink-primary">
              {tx(language, 'Live What-If Simulator', 'प्रत्यक्ष कर अनुमान परीक्षण')}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="xs"
                variant={simSsf ? 'primary' : 'secondary'}
                aria-pressed={simSsf}
                onClick={() => setSimSsf((s) => !s)}
              >
                {tx(language, 'SSF (Waives 1% SST)', 'SSF (१% छुट)')}
              </Button>
              <Button
                type="button"
                size="xs"
                variant={simFemale ? 'primary' : 'secondary'}
                aria-pressed={simFemale}
                onClick={() => setSimFemale((s) => !s)}
              >
                {tx(language, 'Female Rebate', 'महिला छुट')}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <TextField
              id="sim-annual-gross"
              label={tx(language, 'Test Annual Gross', 'परीक्षण वार्षिक तलब')}
              type="number"
              min="0"
              value={simGross}
              onChange={(e) => setSimGross(e.target.value)}
              className="font-mono tabular-nums"
            />
            <div>
              <p className="text-ink-muted">{tx(language, 'Annual Tax', 'वार्षिक कर')}</p>
              <p className="font-mono tabular-nums font-semibold text-ink-primary mt-1">
                {formatNpr(simResult.netAnnualTax, true, language)}
              </p>
            </div>
            <div>
              <p className="text-ink-muted">{tx(language, 'Monthly TDS', 'मासिक TDS')}</p>
              <p className="font-mono tabular-nums font-semibold text-ink-primary mt-1">
                {formatNpr(simResult.monthlySalaryTds, true, language)}
              </p>
            </div>
            <div>
              <p className="text-ink-muted">{tx(language, 'Effective Rate', 'प्रभावी कर दर')}</p>
              <p className="font-mono tabular-nums font-semibold text-ink-primary mt-1">
                {effectiveRatePct.toFixed(2)}%
              </p>
            </div>
          </div>
        </div>

        {/* Vendor Withholding TDS Rates */}
        <div className="space-y-2">
          <p className="font-semibold text-ink-primary">
            {tx(language, 'Withholding TDS Category Rates (%)', 'स्रोतमा कर कट्टी (TDS) दरहरू (%)')}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {Object.entries(draft.tdsRates ?? {}).map(([code, rate]) => {
              const meta = TDS_LABELS[code];
              return (
                <TextField
                  key={code}
                  id={`tds-rate-${code}`}
                  label={meta ? (language === 'ne' ? meta.ne : meta.en) : code}
                  type="number"
                  min="0"
                  max="50"
                  step="0.5"
                  value={String(rate ?? 0)}
                  onChange={(e) => updateTdsRate(code as TdsCategoryCode, e.target.value)}
                  className="font-mono tabular-nums"
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={handleResetBuiltIn}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Reset Built-In', 'डिफल्ट रिसेट')}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={handlePrintReference}>
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Print Slab PDF', 'स्ल्याब PDF')}
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={onClose}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="button" size="sm" variant="primary" onClick={handleSave}>
              {tx(language, 'Apply Tax Slabs', 'कर स्ल्याब लागू गर्नुहोस्')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
