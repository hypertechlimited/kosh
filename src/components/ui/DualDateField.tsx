import { useId, useMemo, useState, type ReactNode } from 'react';
import { Calendar } from 'lucide-react';
import {
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  BS_MONTH_DAYS,
  BS_MONTH_NAMES,
  BS_MONTH_NAMES_NE,
  adToBs,
  bsToAd,
  formatAdDisplay,
  formatBsDisplay,
  getBsYearMeta,
  getBsYearWarningText,
  getTodayAdIso,
  toDevanagariDigits,
} from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';

const BS_YEARS = Object.keys(BS_MONTH_DAYS)
  .map(Number)
  .sort((a, b) => a - b);

export interface DualDateFieldProps {
  id?: string;
  label: string;
  /** Underlying canonical AD date string (YYYY-MM-DD), or empty string when optional. */
  value: string;
  onChange: (nextAd: string) => void;
  language: Language;
  hint?: ReactNode;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  allowEmpty?: boolean;
  compact?: boolean;
  defaultMode?: 'BS' | 'AD';
  className?: string;
}

function safeAdToBs(ad: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ad)) return null;
  try {
    return adToBs(ad);
  } catch {
    return null;
  }
}

export function DualDateField({
  id: idProp,
  label,
  value,
  onChange,
  language,
  hint,
  error,
  disabled = false,
  required = false,
  allowEmpty = false,
  compact = false,
  defaultMode = 'BS',
  className = '',
}: DualDateFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const [mode, setMode] = useState<'BS' | 'AD'>(defaultMode);

  const bsParts = useMemo(() => safeAdToBs(value), [value]);

  const fallbackTodayBs = useMemo(() => {
    try {
      return adToBs(getTodayAdIso());
    } catch {
      return { year: 2083, month: 1, day: 1 };
    }
  }, []);

  const activeYear = bsParts?.year ?? fallbackTodayBs.year;
  const activeMonth = bsParts?.month ?? fallbackTodayBs.month;
  const activeDay = bsParts?.day ?? fallbackTodayBs.day;
  const daysInMonth = BS_MONTH_DAYS[activeYear]?.[activeMonth - 1] ?? 30;

  const commitBs = (year: number, month: number, day: number) => {
    const maxDay = BS_MONTH_DAYS[year]?.[month - 1] ?? 30;
    const clampedDay = Math.min(Math.max(1, day), maxDay);
    const bsStr = `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    try {
      onChange(bsToAd(bsStr));
    } catch {
      // Ignore out-of-range BS selection
    }
  };

  const monthNames = language === 'ne' ? BS_MONTH_NAMES_NE : BS_MONTH_NAMES;
  const heightCls = compact ? 'h-9 text-xs leading-normal' : 'min-h-10 text-sm leading-normal';
  const selectBaseCls = `w-full min-w-0 ${heightCls} pl-2.5 pr-7 bg-surface-panel text-ink-primary border ${
    error ? 'border-rose-400 dark:border-rose-500' : 'border-border-strong'
  } rounded-md focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-ring disabled:cursor-not-allowed disabled:bg-slate-50 dark:disabled:bg-slate-900`;

  const describedBy = error ? `${id}-error` : `${id}-meta`;

  const yearMeta = useMemo(() => (bsParts ? getBsYearMeta(bsParts.year) : null), [bsParts]);
  const yearNote = useMemo(
    () => (yearMeta && yearMeta.status !== 'CONSENSUS' ? getBsYearWarningText(yearMeta, bsParts?.month, language) : null),
    [yearMeta, bsParts?.month, language]
  );

  const syncedPreview = bsParts
    ? mode === 'BS'
      ? `${tx(language, 'AD', 'ई.सं.')}: ${formatAdDisplay(value, language)}`
      : `${tx(language, 'BS', 'वि.सं.')}: ${formatBsDisplay(bsParts.formatted, language)}`
    : value
      ? tx(language, `Date outside ${BS_MIN_YEAR}–${BS_MAX_YEAR} BS range`, 'मिति १९७५–२१०० वि.सं. बाहिर छ')
      : allowEmpty
        ? tx(language, 'Optional', 'ऐच्छिक')
        : tx(language, 'Select date', 'मिति छान्नुहोस्');

  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex items-center justify-between gap-2 min-h-4">
        <label htmlFor={id} className="block text-xs font-medium text-ink-secondary">
          {label}
          {required ? <span className="ml-0.5 text-status-critical">*</span> : null}
        </label>
        <div className="flex items-center gap-1.5 shrink-0">
          {allowEmpty && value && !disabled ? (
            <button
              type="button"
              onClick={() => onChange('')}
              className="text-xs text-ink-muted hover:text-slate-800 dark:hover:text-slate-200 underline-offset-2 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Clear', 'हटाउनुहोस्')}
            </button>
          ) : null}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode((prev) => (prev === 'BS' ? 'AD' : 'BS'))}
            aria-label={tx(
              language,
              `Switch ${label} to ${mode === 'BS' ? 'AD' : 'BS'} calendar`,
              `${label} लाई ${mode === 'BS' ? 'ई.सं.' : 'वि.सं.'} पात्रोमा बदल्नुहोस्`
            )}
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink-primary disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{mode === 'BS' ? tx(language, 'Use AD', 'ई.सं.') : tx(language, 'Use BS', 'वि.सं.')}</span>
          </button>
        </div>
      </div>

      {mode === 'BS' ? (
        <div className="grid grid-cols-12 gap-1.5" role="group" aria-describedby={describedBy}>
          <select
            id={id}
            data-compact-select="true"
            value={bsParts ? activeYear : ''}
            disabled={disabled}
            aria-label={`${label} — ${tx(language, 'BS Year', 'वि.सं. वर्ष')}`}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              const raw = e.target.value;
              if (!raw) {
                if (allowEmpty) onChange('');
                return;
              }
              commitBs(Number(raw), activeMonth, activeDay);
            }}
            className={`col-span-4 font-mono tabular-nums ${selectBaseCls}`}
          >
            {allowEmpty ? <option value="">{tx(language, 'Year', 'वर्ष')}</option> : null}
            {BS_YEARS.map((y) => (
              <option key={y} value={y}>
                {language === 'ne' ? toDevanagariDigits(y) : y}
              </option>
            ))}
          </select>

          <select
            data-compact-select="true"
            value={bsParts ? activeMonth : ''}
            disabled={disabled || (allowEmpty && !bsParts)}
            aria-label={`${label} — ${tx(language, 'BS Month', 'वि.सं. महिना')}`}
            onChange={(e) => {
              const raw = e.target.value;
              if (!raw) return;
              commitBs(activeYear, Number(raw), activeDay);
            }}
            className={`col-span-5 ${selectBaseCls}`}
          >
            {allowEmpty ? <option value="">{tx(language, 'Month', 'महिना')}</option> : null}
            {monthNames.map((name, idx) => (
              <option key={name} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>

          <select
            data-compact-select="true"
            value={bsParts ? activeDay : ''}
            disabled={disabled || (allowEmpty && !bsParts)}
            aria-label={`${label} — ${tx(language, 'BS Day', 'वि.सं. गते')}`}
            onChange={(e) => {
              const raw = e.target.value;
              if (!raw) return;
              commitBs(activeYear, activeMonth, Number(raw));
            }}
            className={`col-span-3 font-mono tabular-nums ${selectBaseCls}`}
          >
            {allowEmpty ? <option value="">{tx(language, 'Day', 'गते')}</option> : null}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {language === 'ne' ? toDevanagariDigits(String(d).padStart(2, '0')) : String(d).padStart(2, '0')}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <input
          id={id}
          type="date"
          value={value}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full ${heightCls} px-2.5 bg-surface-panel text-ink-primary border ${
            error ? 'border-rose-400 dark:border-rose-500' : 'border-border-strong'
          } rounded-md font-mono tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-ring disabled:cursor-not-allowed disabled:bg-slate-50 dark:disabled:bg-slate-900`}
        />
      )}

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-status-critical">
          {error}
        </p>
      ) : (
        <p id={`${id}-meta`} className="text-xs text-ink-muted font-mono tabular-nums">
          {syncedPreview}
          {yearNote ? (
            <span className="font-sans text-status-caution" title={yearNote}>
              {' · '}
              {yearMeta?.status === 'PATCHED'
                ? tx(language, 'Patched', 'सुधारिएको')
                : yearMeta?.status === 'PROVISIONAL'
                  ? tx(language, 'Provisional', 'अस्थायी')
                  : tx(language, 'Historical', 'ऐतिहासिक')}
            </span>
          ) : null}
          {hint ? <span className="font-sans"> · {hint}</span> : null}
        </p>
      )}
    </div>
  );
}
