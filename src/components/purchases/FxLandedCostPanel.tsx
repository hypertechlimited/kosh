import React, { useMemo, useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import {
  allocateLandedCost,
  computeFxGainLoss,
  convertForeignToNpr,
  NRB_INR_PEGGED_RATE,
  type LandedCostBasis,
} from '../../core/erpMath';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type { Language } from '../../core/types';
import { Button, SelectField, StatusLabel, TextField } from '../ui';

interface DraftLine {
  id: string;
  label: string;
  baseValue: string;
  qty: string;
  weightKg: string;
}

export interface FxLandedCostPanelProps {
  language: Language;
}

const PRESET_CURRENCIES: Array<{ code: string; label: string; rate: string }> = [
  { code: 'INR', label: 'INR (NRB Pegged)', rate: String(NRB_INR_PEGGED_RATE) },
  { code: 'USD', label: 'USD (US Dollar)', rate: '134.50' },
  { code: 'EUR', label: 'EUR (Euro)', rate: '146.00' },
  { code: 'CNY', label: 'CNY (Chinese Yuan)', rate: '18.60' },
];

export const FxLandedCostPanel: React.FC<FxLandedCostPanelProps> = ({ language }) => {
  const [currency, setCurrency] = useState('INR');
  const [foreignAmount, setForeignAmount] = useState('10000');
  const [bookingRate, setBookingRate] = useState(String(NRB_INR_PEGGED_RATE));
  const [settlementRate, setSettlementRate] = useState(String(NRB_INR_PEGGED_RATE));
  const [direction, setDirection] = useState<'PAYABLE' | 'RECEIVABLE'>('PAYABLE');

  const [basis, setBasis] = useState<LandedCostBasis>('VALUE');
  const [chargesDraft, setChargesDraft] = useState('4500');
  const [lines, setLines] = useState<DraftLine[]>([
    { id: 'l1', label: 'Item A', baseValue: '10000', qty: '20', weightKg: '15' },
    { id: 'l2', label: 'Item B', baseValue: '6000', qty: '10', weightKg: '25' },
  ]);

  const handleCurrencyChange = (nextCode: string) => {
    setCurrency(nextCode);
    const preset = PRESET_CURRENCIES.find((c) => c.code === nextCode);
    if (preset) {
      setBookingRate(preset.rate);
      setSettlementRate(preset.rate);
    }
  };

  const fxState = useMemo(() => {
    const amt = parseStrictAmount(foreignAmount, { allowZero: true });
    const bRate = parseStrictAmount(bookingRate, { allowZero: false });
    const sRate = parseStrictAmount(settlementRate, { allowZero: false });
    if (!amt.ok || !bRate.ok || !sRate.ok) {
      return { ok: false as const, error: amt.error ?? bRate.error ?? sRate.error ?? 'Invalid input.' };
    }
    try {
      const converted = convertForeignToNpr(amt.value, bRate.value, currency);
      const variance = computeFxGainLoss({
        currencyCode: currency,
        foreignAmount: amt.value,
        bookingRateToNpr: bRate.value,
        settlementRateToNpr: sRate.value,
        direction,
      });
      return { ok: true as const, converted, variance };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'FX calculation error.' };
    }
  }, [foreignAmount, bookingRate, settlementRate, currency, direction]);

  const landedState = useMemo(() => {
    const charge = parseStrictAmount(chargesDraft, { allowZero: true });
    if (!charge.ok) return { ok: false as const, error: charge.error ?? 'Invalid landed charges.' };
    try {
      const parsedLines = lines.map((l) => {
        const val = parseStrictAmount(l.baseValue, { allowZero: true });
        const q = parseStrictAmount(l.qty, { allowZero: false });
        const w = parseStrictAmount(l.weightKg, { allowEmpty: true, emptyValue: 0, allowZero: true });
        if (!val.ok || !q.ok || !w.ok) {
          throw new Error(`Check numeric fields on "${l.label || 'line'}".`);
        }
        return {
          id: l.id,
          label: l.label || 'Line',
          baseValueNpr: val.value,
          qty: q.value,
          weightKg: w.value,
        };
      });
      return { ok: true as const, result: allocateLandedCost(parsedLines, charge.value, basis) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Allocation error.' };
    }
  }, [chargesDraft, lines, basis]);

  const updateLine = (id: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  return (
    <div className="space-y-6 text-xs">
      <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-3">
          <div className="flex items-start gap-2.5">
            <Calculator className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-ink-primary">
                {tx(language, 'Multi-Currency FX Converter (BigInt Paisa)', 'बहु-मुद्रा FX रूपान्तरण (पैसा सटीकता)')}
              </h3>
              <p className="text-ink-muted mt-0.5">
                {tx(
                  language,
                  'Exact offline currency conversion including NRB-pegged INR (1.60) and settlement FX gain/loss.',
                  'NRB पेग दर (INR = १.६०) र भुक्तानी FX नाफा-नोक्सान सहित सटीक अफलाइन गणना।'
                )}
              </p>
            </div>
          </div>
          {fxState.ok && (
            <StatusLabel
              tone={
                fxState.variance.kind === 'GAIN'
                  ? 'positive'
                  : fxState.variance.kind === 'LOSS'
                    ? 'critical'
                    : 'neutral'
              }
            >
              {fxState.variance.kind === 'NONE'
                ? tx(language, 'No FX Variance', 'कुनै FX फरक छैन')
                : `${fxState.variance.kind}: ${formatNpr(Math.abs(fxState.variance.gainOrLossNpr), false, language)}`}
            </StatusLabel>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SelectField
            id="fx-currency"
            label={tx(language, 'Currency', 'मुद्रा')}
            value={currency}
            onChange={(e) => handleCurrencyChange(e.target.value)}
          >
            {PRESET_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </SelectField>
          <TextField
            id="fx-amount"
            label={tx(language, 'Foreign Amount', 'विदेशी रकम')}
            value={foreignAmount}
            onChange={(e) => setForeignAmount(e.target.value)}
            className="font-mono tabular-nums"
          />
          <TextField
            id="fx-book-rate"
            label={tx(language, 'Booking Rate → NPR', 'दर्ता दर → ने.रु.')}
            value={bookingRate}
            onChange={(e) => setBookingRate(e.target.value)}
            className="font-mono tabular-nums"
          />
          <TextField
            id="fx-settle-rate"
            label={tx(language, 'Settlement Rate → NPR', 'भुक्तानी दर → ने.रु.')}
            value={settlementRate}
            onChange={(e) => setSettlementRate(e.target.value)}
            className="font-mono tabular-nums"
          />
          <SelectField
            id="fx-dir"
            label={tx(language, 'Exposure', 'प्रकार')}
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'PAYABLE' | 'RECEIVABLE')}
          >
            <option value="PAYABLE">{tx(language, 'Import Payable', 'आयात भुक्तानी')}</option>
            <option value="RECEIVABLE">{tx(language, 'Export Receivable', 'निर्यात प्राप्य')}</option>
          </SelectField>
        </div>

        {fxState.ok ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-md border border-border-hairline bg-surface-muted">
              <p className="text-ink-muted">{tx(language, 'Booked NPR Value', 'दर्ता ने.रु. मूल्य')}</p>
              <p className="text-base font-mono font-semibold tabular-nums text-ink-primary mt-0.5">
                {formatNpr(fxState.variance.bookedNpr, true, language)}
              </p>
            </div>
            <div className="p-3 rounded-md border border-border-hairline bg-surface-muted">
              <p className="text-ink-muted">{tx(language, 'Settled NPR Value', 'भुक्तानी ने.रु. मूल्य')}</p>
              <p className="text-base font-mono font-semibold tabular-nums text-ink-primary mt-0.5">
                {formatNpr(fxState.variance.settledNpr, true, language)}
              </p>
            </div>
            <div className="p-3 rounded-md border border-border-hairline bg-surface-muted">
              <p className="text-ink-muted">{tx(language, 'FX Variance (NPR)', 'FX फरक (ने.रु.)')}</p>
              <p className="text-base font-mono font-semibold tabular-nums text-ink-primary mt-0.5">
                {formatNpr(fxState.variance.gainOrLossNpr, true, language)}
              </p>
            </div>
          </div>
        ) : (
          <p role="alert" className="text-status-critical">{fxState.error}</p>
        )}
      </section>

      <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-3">
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Import Landed-Cost Allocator', 'आयात लागत बाँडफाँट क्याल्कुलेटर')}
            </h3>
            <p className="text-ink-muted mt-0.5">
              {tx(
                language,
                'Splits freight, customs, and insurance across lines with exact residual-paisa assignment.',
                'ढुवानी, भन्सार र बीमा खर्च प्रत्येक सामानमा ठ्याक्कै पैसा मिलाएर बाँडफाँट गर्छ।'
              )}
            </p>
          </div>
          <Button
            size="xs"
            variant="secondary"
            onClick={() =>
              setLines((prev) => [
                ...prev,
                { id: `l${Date.now()}`, label: `Item ${prev.length + 1}`, baseValue: '5000', qty: '10', weightKg: '10' },
              ])
            }
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add Line', 'पङ्क्ति थप्नुहोस्')}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
          <TextField
            id="lc-charges"
            label={tx(language, 'Total Freight / Customs (NPR)', 'जम्मा ढुवानी / भन्सार (रु)')}
            value={chargesDraft}
            onChange={(e) => setChargesDraft(e.target.value)}
            className="font-mono tabular-nums"
          />
          <SelectField
            id="lc-basis"
            label={tx(language, 'Allocation Basis', 'बाँडफाँट आधार')}
            value={basis}
            onChange={(e) => setBasis(e.target.value as LandedCostBasis)}
          >
            <option value="VALUE">{tx(language, 'By Base Value', 'मूल्य अनुसार')}</option>
            <option value="QUANTITY">{tx(language, 'By Quantity', 'परिमाण अनुसार')}</option>
            <option value="WEIGHT">{tx(language, 'By Weight (kg)', 'तौल अनुसार (केजी)')}</option>
          </SelectField>
        </div>

        <div className="space-y-2">
          {lines.map((line) => (
            <div key={line.id} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
              <div className="col-span-2 sm:col-span-4">
                <TextField
                  id={`lc-name-${line.id}`}
                  label={tx(language, 'Item', 'सामान')}
                  value={line.label}
                  onChange={(e) => updateLine(line.id, { label: e.target.value })}
                />
              </div>
              <div className="sm:col-span-3">
                <TextField
                  id={`lc-val-${line.id}`}
                  label={tx(language, 'Base NPR', 'मूल रकम')}
                  value={line.baseValue}
                  onChange={(e) => updateLine(line.id, { baseValue: e.target.value })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <TextField
                  id={`lc-qty-${line.id}`}
                  label={tx(language, 'Qty', 'परिमाण')}
                  value={line.qty}
                  onChange={(e) => updateLine(line.id, { qty: e.target.value })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <TextField
                  id={`lc-wt-${line.id}`}
                  label={tx(language, 'Weight kg', 'केजी')}
                  value={line.weightKg}
                  onChange={(e) => updateLine(line.id, { weightKg: e.target.value })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={lines.length <= 1}
                  aria-label={tx(language, `Remove ${line.label}`, `${line.label} हटाउनुहोस्`)}
                  onClick={() => setLines((prev) => prev.filter((item) => item.id !== line.id))}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        {landedState.ok ? (
          <div className="divide-y divide-border-hairline rounded-md border border-border-hairline">
            {landedState.result.lines.map((row) => (
              <div key={row.id} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink-primary">{row.label}</p>
                  <p className="font-mono text-ink-muted tabular-nums">
                    {tx(language, 'Base', 'मूल')} {formatNpr(row.baseValueNpr, false, language)} + {tx(language, 'Charge', 'खर्च')} {formatNpr(row.allocatedChargeNpr, false, language)}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-semibold text-ink-primary">{formatNpr(row.totalLandedCostNpr, false, language)}</p>
                  <p className="text-ink-muted">{formatNpr(row.landedUnitCostNpr, false, language)} / {tx(language, 'unit', 'इकाई')}</p>
                </div>
              </div>
            ))}
            <div className="px-3 py-2.5 bg-surface-muted flex flex-wrap items-center justify-between gap-2 font-mono font-semibold tabular-nums text-ink-primary">
              <span>{tx(language, 'Total Landed Cost', 'कुल आयात लागत')}</span>
              <span>{formatNpr(landedState.result.totalLandedNpr, true, language)}</span>
            </div>
          </div>
        ) : (
          <p role="alert" className="text-status-critical">{landedState.error}</p>
        )}
      </section>
    </div>
  );
};
