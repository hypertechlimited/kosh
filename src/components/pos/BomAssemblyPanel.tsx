import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Plus, Trash2 } from 'lucide-react';
import { formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { computeBomRequirement } from '../../core/erpMath';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type { PostBomAssemblyInput } from '../../core/ird/bomAssembly';
import type { GodownDefinition, KoshLedgerState, Language } from '../../core/types';
import { Button, DataTable, SelectField, StatusLabel, TextField } from '../ui';

interface BomDraftLine {
  id: string;
  itemId: string;
  qtyPerUnit: string;
}

export interface BomAssemblyPanelProps {
  state: KoshLedgerState;
  language: Language;
  godowns: GodownDefinition[];
  hideCostForRole?: boolean;
  readOnlyAuditor?: boolean;
  onPostBomAssembly?: (input: PostBomAssemblyInput) => void;
}

export const BomAssemblyPanel: React.FC<BomAssemblyPanelProps> = ({
  state,
  language,
  godowns,
  hideCostForRole = false,
  readOnlyAuditor = false,
  onPostBomAssembly,
}) => {
  const [finishedItemId, setFinishedItemId] = useState(state.inventory[0]?.id ?? '');
  const [buildQty, setBuildQty] = useState('1');
  const [overheadCost, setOverheadCost] = useState('0');
  const [overheadAccount, setOverheadAccount] = useState<'5050' | '1010' | '1020'>('5050');
  const [godownId, setGodownId] = useState(godowns[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<BomDraftLine[]>(() => {
    const second = state.inventory[1] ?? state.inventory[0];
    return second ? [{ id: 'bom_1', itemId: second.id, qtyPerUnit: '1' }] : [];
  });
  const [postError, setPostError] = useState('');

  const addLine = () => {
    const unused = state.inventory.find(
      (i) => i.id !== finishedItemId && !lines.some((l) => l.itemId === i.id)
    );
    setLines((prev) => [
      ...prev,
      { id: `bom_${Date.now()}`, itemId: unused?.id ?? state.inventory[0]?.id ?? '', qtyPerUnit: '1' },
    ]);
  };

  const evaluation = useMemo(() => {
    const parsedBuild = parseStrictAmount(buildQty, { allowZero: false, maxDecimals: 4 });
    if (!parsedBuild.ok) {
      return { error: parsedBuild.error, result: null, validComponents: [] as Array<{ itemId: string; qtyPerUnit: number }> };
    }
    const validComponents: Array<{ itemId: string; qtyPerUnit: number }> = [];
    for (const line of lines) {
      if (!line.itemId) continue;
      if (line.itemId === finishedItemId) {
        return {
          error: tx(
            language,
            'Finished SKU cannot be listed as its own raw-material component.',
            'तयारी सामान आफैं कच्चा पदार्थ हुन सक्दैन।'
          ),
          result: null,
          validComponents: [],
        };
      }
      const q = parseStrictAmount(line.qtyPerUnit, { allowZero: false, maxDecimals: 4 });
      if (!q.ok) {
        return { error: q.error, result: null, validComponents: [] };
      }
      validComponents.push({ itemId: line.itemId, qtyPerUnit: q.value });
    }
    if (validComponents.length === 0) {
      return { error: '', result: null, validComponents: [] };
    }
    try {
      const result = computeBomRequirement(state.inventory, validComponents, parsedBuild.value);
      return { error: '', result, validComponents };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Invalid BOM configuration.',
        result: null,
        validComponents: [],
      };
    }
  }, [buildQty, finishedItemId, language, lines, state.inventory]);

  const parsedOverhead = useMemo(
    () => parseStrictAmount(overheadCost, { allowEmpty: true, emptyValue: 0, allowZero: true, maxDecimals: 2 }),
    [overheadCost]
  );

  const combinedUnitCost = useMemo(() => {
    if (!evaluation.result || !parsedOverhead.ok) return null;
    const total = evaluation.result.totalMaterialCostNpr + parsedOverhead.value;
    return total / evaluation.result.buildQty;
  }, [evaluation.result, parsedOverhead]);

  const handlePost = () => {
    setPostError('');
    if (!onPostBomAssembly || !evaluation.result || !evaluation.result.canBuild) return;
    if (!finishedItemId) {
      setPostError(tx(language, 'Select a finished product SKU.', 'तयारी सामान छान्नुहोस्।'));
      return;
    }
    if (!parsedOverhead.ok) {
      setPostError(parsedOverhead.error ?? tx(language, 'Invalid overhead amount.', 'अमान्य अतिरिक्त खर्च रकम।'));
      return;
    }
    try {
      onPostBomAssembly({
        finishedItemId,
        buildQty: evaluation.result.buildQty,
        components: evaluation.validComponents,
        dateAd: resolveActiveDateAd(state.company.activeDateAd),
        ...(godownId ? { godownId } : {}),
        overheadCostNpr: parsedOverhead.value,
        overheadCreditAccount: overheadAccount,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setNote('');
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Assembly posting failed.');
    }
  };

  if (state.inventory.length < 2) {
    return (
      <section className="bg-surface-panel border border-border-hairline rounded-lg p-6 text-xs text-ink-secondary space-y-2">
        <div className="flex items-center gap-2 font-semibold text-ink-primary">
          <Layers className="w-4 h-4 text-ink-secondary" aria-hidden="true" />
          <span>{tx(language, 'Bill of Materials & Assembly', 'कच्चा पदार्थ र उत्पादन (BOM)')}</span>
        </div>
        <p>
          {tx(
            language,
            'Add at least 2 inventory SKUs (one raw material and one finished item) to run shortage checks or post assembly builds.',
            'अभाव जाँच वा उत्पादन पोस्ट गर्न कम्तीमा २ वटा SKU (कच्चा पदार्थ र तयारी सामान) थप्नुहोस्।'
          )}
        </p>
      </section>
    );
  }

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-4">
        <div>
          <h3 className="text-base font-semibold text-ink-primary flex items-center gap-2">
            <Layers className="w-4 h-4 text-ink-secondary" aria-hidden="true" />
            {tx(language, 'BOM Cost & Assembly Posting', 'कच्चा पदार्थ (BOM) र उत्पादन पोस्टिङ')}
          </h3>
          <p className="text-ink-muted mt-0.5">
            {tx(
              language,
              'Calculate raw-material requirements and live stock shortages, then post atomic inventory deductions and balanced GL 1300 journals.',
              'कच्चा पदार्थ अभाव र लागत गणना गरी तुरुन्तै स्टक कटौती तथा सन्तुलित GL 1300 भौचर पोस्ट गर्नुहोस्।'
            )}
          </p>
        </div>
        {evaluation.result && (
          <StatusLabel tone={evaluation.result.canBuild ? 'positive' : 'caution'}>
            {evaluation.result.canBuild
              ? tx(language, 'Ready to Assemble', 'उत्पादन गर्न तयार')
              : tx(
                  language,
                  `${evaluation.result.shortages.length} Shortage(s)`,
                  `${evaluation.result.shortages.length} अभाव`
                )}
          </StatusLabel>
        )}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <SelectField
          id="bom-finished-sku"
          label={tx(language, 'Finished Goods SKU', 'तयारी सामान SKU')}
          value={finishedItemId}
          onChange={(e) => setFinishedItemId(e.target.value)}
        >
          {state.inventory.map((item) => (
            <option key={item.id} value={item.id}>
              {item.sku} — {item.name} ({item.stockQty} {item.unit})
            </option>
          ))}
        </SelectField>
        <TextField
          id="bom-build-qty"
          type="number"
          min="0.0001"
          step="any"
          label={tx(language, 'Build Quantity', 'बनाउने परिमाण')}
          value={buildQty}
          onChange={(e) => setBuildQty(e.target.value)}
          className="font-mono tabular-nums"
        />
        <TextField
          id="bom-overhead"
          type="number"
          min="0"
          step="0.01"
          label={tx(language, 'Conversion / Labor Cost (NPR)', 'ज्याला / अन्य लागत (रु)')}
          value={overheadCost}
          onChange={(e) => setOverheadCost(e.target.value)}
          className="font-mono tabular-nums"
        />
        <SelectField
          id="bom-overhead-acct"
          label={tx(language, 'Overhead Credit GL', 'लागत क्रेडिट खाता')}
          value={overheadAccount}
          onChange={(e) => setOverheadAccount(e.target.value as '5050' | '1010' | '1020')}
        >
          <option value="5050">5050 — {tx(language, 'Salaries & Utilities', 'तलब/प्रशासनिक')}</option>
          <option value="1010">1010 — {tx(language, 'Cash in Hand', 'नगद')}</option>
          <option value="1020">1020 — {tx(language, 'Bank / QR', 'बैंक')}</option>
        </SelectField>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-ink-primary">
            {tx(language, 'Recipe Components (per 1 finished unit)', 'कच्चा पदार्थ (प्रति १ एकाइ)')}
          </p>
          <Button size="sm" variant="secondary" onClick={addLine}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add Component', 'कच्चा पदार्थ थप्नुहोस्')}
          </Button>
        </div>

        <div className="space-y-2">
          {lines.map((line, idx) => (
            <div key={line.id} className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-8 sm:col-span-7">
                <SelectField
                  id={`bom-comp-${line.id}`}
                  label={idx === 0 ? tx(language, 'Component SKU', 'कच्चा पदार्थ SKU') : tx(language, 'Component', 'सामग्री')}
                  value={line.itemId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, itemId: nextId } : l)));
                  }}
                >
                  {state.inventory.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sku} — {item.name} ({item.stockQty} {item.unit})
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="col-span-3 sm:col-span-4">
                <TextField
                  id={`bom-qty-${line.id}`}
                  type="number"
                  min="0.0001"
                  step="any"
                  label={tx(language, 'Qty / Unit', 'परिमाण / एकाइ')}
                  value={line.qtyPerUnit}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, qtyPerUnit: val } : l)));
                  }}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="col-span-1 flex justify-end pb-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-label={tx(language, 'Remove component', 'सामग्री हटाउनुहोस्')}
                  onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {(evaluation.error || postError) && (
        <p role="alert" className="p-2.5 rounded border bg-status-critical-soft border-status-critical-border text-status-critical">
          {postError || evaluation.error}
        </p>
      )}

      {evaluation.result && (
        <>
          <DataTable
            caption={tx(language, 'BOM material requirement and shortage check', 'BOM सामग्री आवश्यकता र अभाव जाँच')}
            rows={evaluation.result.components}
            rowKey={(r) => r.itemId}
            emptyTitle={tx(language, 'Add at least one component line.', 'कम्तीमा एउटा सामग्री थप्नुहोस्।')}
            columns={[
              {
                key: 'sku',
                header: tx(language, 'Component', 'सामग्री'),
                primary: true,
                cell: (r) => (
                  <div>
                    <p className="font-medium text-ink-primary">{r.name}</p>
                    <p className="font-mono text-ink-muted">{r.sku}</p>
                  </div>
                ),
              },
              {
                key: 'req',
                header: tx(language, 'Required', 'आवश्यक'),
                align: 'right',
                numeric: true,
                cell: (r) => `${r.requiredQty} ${r.unit}`,
              },
              {
                key: 'onHand',
                header: tx(language, 'On Hand', 'मौज्दात'),
                align: 'right',
                numeric: true,
                cell: (r) => `${r.onHandQty} ${r.unit}`,
              },
              {
                key: 'shortage',
                header: tx(language, 'Shortage', 'अभाव'),
                align: 'right',
                numeric: true,
                cell: (r) =>
                  r.shortageQty > 0 ? (
                    <span className="font-semibold text-status-critical">-{r.shortageQty} {r.unit}</span>
                  ) : (
                    <span className="text-status-positive">0</span>
                  ),
              },
              ...(!hideCostForRole
                ? [
                    {
                      key: 'cost',
                      header: tx(language, 'Material Cost', 'लागत'),
                      align: 'right' as const,
                      numeric: true,
                      hideOnMobile: true,
                      cell: (r: (typeof evaluation.result.components)[number]) =>
                        formatNpr(r.extendedCostNpr, false, language),
                    },
                  ]
                : []),
            ]}
          />

          <div className="grid sm:grid-cols-3 gap-2.5">
            {!hideCostForRole && (
              <>
                <div className="p-3 rounded-md border border-border-hairline bg-surface-muted">
                  <p className="text-ink-muted">{tx(language, 'Material Total', 'कच्चा पदार्थ कुल')}</p>
                  <p className="font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                    {formatNpr(evaluation.result.totalMaterialCostNpr, true, language)}
                  </p>
                </div>
                <div className="p-3 rounded-md border border-border-hairline bg-surface-muted">
                  <p className="text-ink-muted">{tx(language, 'Total Build Cost', 'कुल उत्पादन लागत')}</p>
                  <p className="font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                    {formatNpr(
                      evaluation.result.totalMaterialCostNpr + (parsedOverhead.ok ? parsedOverhead.value : 0),
                      true,
                      language
                    )}
                  </p>
                </div>
                <div className="p-3 rounded-md border border-border-hairline bg-surface-muted">
                  <p className="text-ink-muted">{tx(language, 'Landed Unit Cost', 'प्रति एकाइ लागत')}</p>
                  <p className="font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                    {combinedUnitCost !== null ? formatNpr(combinedUnitCost, true, language) : '—'}
                  </p>
                </div>
              </>
            )}
          </div>

          {onPostBomAssembly && (
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-3 border-t border-border-hairline">
              <div className="grid sm:grid-cols-2 gap-2.5 flex-1 max-w-xl">
                {godowns.length > 1 && (
                  <SelectField
                    id="bom-godown"
                    label={tx(language, 'Godown / Workshop', 'गोदाम / कारखाना')}
                    value={godownId}
                    onChange={(e) => setGodownId(e.target.value)}
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </SelectField>
                )}
                <TextField
                  id="bom-note"
                  label={tx(language, 'Batch Note (optional)', 'टिप्पणी (ऐच्छिक)')}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={tx(language, 'e.g. Shift A build', 'जस्तै: बिहानको ब्याच')}
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                disabled={readOnlyAuditor || !evaluation.result.canBuild || !parsedOverhead.ok}
                onClick={handlePost}
              >
                {evaluation.result.canBuild ? (
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {tx(language, 'Post Assembly Build', 'उत्पादन पोस्ट गर्नुहोस्')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
