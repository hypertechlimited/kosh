// Fresh Bikram Sambat (BS) Calendar & Nepal Fiscal Engine
// Anchored precisely to 2083-01-01 BS === 2026-04-14 AD

import { fromPaisa, toPaisa } from './money';
import type { Language } from './types';

export const BS_MONTH_NAMES = [
  'Baisakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

export const BS_MONTH_NAMES_NE = [
  'बैशाख',
  'जेठ',
  'असार',
  'श्रावण',
  'भदौ',
  'असोज',
  'कार्तिक',
  'मंसिर',
  'पौष',
  'माघ',
  'फाल्गुन',
  'चैत्र',
] as const;

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'] as const;

export function toDevanagariDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => DEVANAGARI_DIGITS[Number(digit)] ?? digit);
}

export function fromDevanagariDigits(value: string): string {
  return value.replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

import {
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  BS_MONTH_DAYS_1975_2100,
  epochDayToAdIso,
  getBsYearMeta,
  getBsYearWarningText,
  PATCHED_BS_BY_YEAR,
  parseStrictIsoEpochDay,
} from './bsCalendarData';

export {
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  getBsYearMeta,
  getBsYearWarningText,
};

export const BS_MONTH_DAYS: Record<number, readonly number[]> = BS_MONTH_DAYS_1975_2100 as Record<
  number,
  readonly number[]
>;

const MS_PER_DAY = 86_400_000;

function parseAdDate(adDate: string): number {
  const clean = fromDevanagariDigits(adDate.trim());
  const epochDay = parseStrictIsoEpochDay(clean);
  if (epochDay === null) {
    throw new Error(`Invalid AD calendar date: ${adDate}`);
  }
  return epochDay * MS_PER_DAY;
}

function formatUtcMsToAd(utcMs: number): string {
  return epochDayToAdIso(Math.floor(utcMs / MS_PER_DAY));
}

function getYearTotalDays(bsYear: number): number {
  const rec = PATCHED_BS_BY_YEAR.get(bsYear);
  if (!rec) {
    throw new Error(`BS year ${bsYear} outside supported lookup range (${BS_MIN_YEAR}-${BS_MAX_YEAR})`);
  }
  return rec.totalDays;
}

function getBsYearStartUtcMs(bsYear: number): number {
  const rec = PATCHED_BS_BY_YEAR.get(bsYear);
  if (!rec) {
    throw new Error(`BS year ${bsYear} outside supported lookup range (${BS_MIN_YEAR}-${BS_MAX_YEAR})`);
  }
  return rec.startEpochDay * MS_PER_DAY;
}

export interface BsDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..32
  monthName: string;
  formatted: string; // YYYY-MM-DD
  display: string; // e.g. 02 Poush 2083
}

export function adToBs(adDate: string): BsDateParts {
  const targetUtc = parseAdDate(adDate);
  const supportedYears = Object.keys(BS_MONTH_DAYS)
    .map(Number)
    .sort((a, b) => a - b);

  for (const year of supportedYears) {
    const startMs = getBsYearStartUtcMs(year);
    const totalDays = getYearTotalDays(year);
    const endMs = startMs + totalDays * MS_PER_DAY;

    if (targetUtc >= startMs && targetUtc < endMs) {
      let remainingDays = Math.round((targetUtc - startMs) / MS_PER_DAY);
      const monthDays = BS_MONTH_DAYS[year];
      for (let m = 0; m < 12; m++) {
        if (remainingDays < monthDays[m]) {
          const month = m + 1;
          const day = remainingDays + 1;
          const monthName = BS_MONTH_NAMES[m];
          return {
            year,
            month,
            day,
            monthName,
            formatted: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            display: `${String(day).padStart(2, '0')} ${monthName} ${year}`,
          };
        }
        remainingDays -= monthDays[m];
      }
    }
  }

  throw new Error(`AD date ${adDate} is outside supported BS range (${BS_MIN_YEAR}-${BS_MAX_YEAR} BS)`);
}

export function bsToAd(bsDate: string): string {
  const clean = fromDevanagariDigits(bsDate.trim());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    throw new Error(`Invalid BS date format: ${bsDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const monthDays = BS_MONTH_DAYS[year];
  if (!monthDays) {
    throw new Error(`BS year ${year} outside supported lookup range (${BS_MIN_YEAR}-${BS_MAX_YEAR})`);
  }
  if (month < 1 || month > 12) {
    throw new Error(`Invalid BS month: ${month}`);
  }
  if (day < 1 || day > monthDays[month - 1]) {
    throw new Error(`Invalid BS day ${day} for ${year}-${month}`);
  }

  let offsetDays = day - 1;
  for (let m = 0; m < month - 1; m++) {
    offsetDays += monthDays[m];
  }

  const startMs = getBsYearStartUtcMs(year);
  return formatUtcMsToAd(startMs + offsetDays * MS_PER_DAY);
}

export function diffBsDays(fromBsDate: string, toBsDate: string): number {
  try {
    const fromUtc = parseAdDate(bsToAd(fromBsDate));
    const toUtc = parseAdDate(bsToAd(toBsDate));
    return Math.round((toUtc - fromUtc) / MS_PER_DAY);
  } catch {
    return 0;
  }
}

export interface BsFiscalMonthOption {
  prefix: string; // YYYY-MM
  label: string; // e.g. Shrawan 2083
  monthNumber: number; // 1..12
}

export function getFiscalYearBsMonths(fiscalYear: string): BsFiscalMonthOption[] {
  const match = /^(\d{4})\/(\d{2})$/.exec(fiscalYear.trim());
  if (!match) return [];
  const startYear = Number(match[1]);
  const endYear = startYear + 1;
  const order = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  return order.map((m) => {
    const y = m >= 4 ? startYear : endYear;
    const prefix = `${y}-${String(m).padStart(2, '0')}`;
    return {
      prefix,
      label: `${BS_MONTH_NAMES[m - 1]} ${y}`,
      monthNumber: m,
    };
  });
}

export function formatBsDisplay(bsDate: string, language: Language = 'en'): string {
  const clean = fromDevanagariDigits(bsDate.trim());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return language === 'ne' ? toDevanagariDigits(bsDate) : bsDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dayStr = String(day).padStart(2, '0');
  if (language === 'ne') {
    const monthNe = BS_MONTH_NAMES_NE[month - 1] ?? String(month);
    return `${toDevanagariDigits(dayStr)} ${monthNe} ${toDevanagariDigits(year)}`;
  }
  const monthName = BS_MONTH_NAMES[month - 1] ?? String(month);
  return `${dayStr} ${monthName} ${year}`;
}

export function formatAdDisplay(adDate: string, language: Language = 'en'): string {
  const clean = fromDevanagariDigits(adDate.trim());
  return language === 'ne' ? toDevanagariDigits(clean) : clean;
}

export function formatFiscalYear(fiscalYear: string, language: Language = 'en'): string {
  return language === 'ne' ? toDevanagariDigits(fiscalYear) : fiscalYear;
}

export function formatCount(value: number | string, language: Language = 'en'): string {
  return language === 'ne' ? toDevanagariDigits(value) : String(value);
}

export function formatBsForCbms(bsDate: string): string {
  return bsDate.replace(/-/g, '.');
}

export function formatFyForCbms(fiscalYear: string): string {
  const match = /^(\d{4})\/(\d{2})$/.exec(fiscalYear.trim());
  if (!match) return fiscalYear.replace('/', '.');
  return `${match[1]}.0${match[2]}`;
}

/**
 * Nepal Fiscal Year runs from Shrawan 1 (month 4) to Ashadh End (month 3 of next year).
 * Example: 2083-04-01 -> "2083/84"; 2083-03-32 -> "2082/83"
 */
export function getNepalFiscalYearFromBs(bsDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bsDate.trim());
  if (!match) throw new Error(`Invalid BS date: ${bsDate}`);
  const year = Number(match[1]);
  const month = Number(match[2]);

  if (month >= 4) {
    const nextShort = String((year + 1) % 100).padStart(2, '0');
    return `${year}/${nextShort}`;
  }
  const prevYear = year - 1;
  const currShort = String(year % 100).padStart(2, '0');
  return `${prevYear}/${currShort}`;
}

const FY_FORMAT_RE = /^(\d{4})\/(\d{2})$/;

export function isValidFiscalYearFormat(fy: string): boolean {
  const match = FY_FORMAT_RE.exec(fy.trim());
  if (!match) return false;
  const start = Number(match[1]);
  const endShort = Number(match[2]);
  return endShort === (start + 1) % 100;
}

export function getNepalFiscalYearFromAdSafe(adDate?: string | null): {
  valid: boolean;
  bs: BsDateParts | null;
  fiscalYear: string;
} {
  const clean = adDate?.trim() ?? '';
  if (!isValidAdIsoDate(clean)) {
    return { valid: false, bs: null, fiscalYear: '' };
  }
  try {
    const bs = adToBs(clean);
    return { valid: true, bs, fiscalYear: getNepalFiscalYearFromBs(bs.formatted) };
  } catch {
    return { valid: false, bs: null, fiscalYear: '' };
  }
}

export function resolveEffectiveFiscalYear(input: {
  activeDateAd?: string | null;
  fiscalYearMode?: 'AUTO' | 'MANUAL';
  manualFiscalYear?: string | null;
  fallbackFiscalYear?: string | null;
}): {
  fiscalYear: string;
  detectedFiscalYear: string;
  mode: 'AUTO' | 'MANUAL';
  bs: BsDateParts | null;
} {
  const safe = getNepalFiscalYearFromAdSafe(resolveActiveDateAd(input.activeDateAd));
  const detectedFiscalYear = safe.fiscalYear || input.fallbackFiscalYear?.trim() || '2083/84';
  const manual = input.manualFiscalYear?.trim() ?? '';
  if (input.fiscalYearMode === 'MANUAL' && isValidFiscalYearFormat(manual)) {
    return {
      fiscalYear: manual,
      detectedFiscalYear,
      mode: 'MANUAL',
      bs: safe.bs,
    };
  }
  return {
    fiscalYear: detectedFiscalYear,
    detectedFiscalYear,
    mode: 'AUTO',
    bs: safe.bs,
  };
}

export function inferTaxSlabSchemeForFy(fiscalYear: string): 'FY_2083_84_UNIFIED' | 'FY_2082_83_CLASSIC' {
  const match = FY_FORMAT_RE.exec(fiscalYear.trim());
  const startYear = match ? Number(match[1]) : 2083;
  return startYear <= 2082 ? 'FY_2082_83_CLASSIC' : 'FY_2083_84_UNIFIED';
}

/**
 * Single authoritative fiscal-year resolver for ALL accounting posting engines.
 * Respects company MANUAL fiscal year override when valid; otherwise computes
 * strictly from the posting BS date using the Nepal Shrawan 1 rule.
 */
export function resolvePostingFiscalYear(
  company: { fiscalYearMode?: 'AUTO' | 'MANUAL'; manualFiscalYear?: string | null; fiscalYear?: string | null },
  bsDateFormatted: string
): string {
  const manual = company.manualFiscalYear?.trim() ?? '';
  if (company.fiscalYearMode === 'MANUAL' && isValidFiscalYearFormat(manual)) {
    return manual;
  }
  return getNepalFiscalYearFromBs(bsDateFormatted);
}

export function getSelectableFiscalYears(aroundBsYear?: number): string[] {
  const base = typeof aroundBsYear === 'number' && Number.isFinite(aroundBsYear) ? aroundBsYear : 2083;
  const years: string[] = [];
  for (let y = Math.max(BS_MIN_YEAR, base - 4); y <= Math.min(BS_MAX_YEAR - 1, base + 4); y += 1) {
    years.push(`${y}/${String((y + 1) % 100).padStart(2, '0')}`);
  }
  return years;
}

export function getFiscalYearRuleNote(bs: BsDateParts, fiscalYear: string, language: Language = 'en'): string {
  const isBeforeShrawan = bs.month < 4;
  if (language === 'ne') {
    const fyNe = formatFiscalYear(fiscalYear, 'ne');
    const disp = formatBsDisplay(bs.formatted, 'ne');
    return isBeforeShrawan
      ? `${disp} श्रावण १ भन्दा अघि पर्ने भएकाले नेपाल नियमअनुसार आ.व. ${fyNe} लागू हुन्छ (वैशाख–असार अघिल्लो वर्षको आ.व. मा पर्छ)।`
      : `${disp} श्रावण १ वा पछि पर्ने भएकाले नेपाल नियमअनुसार आ.व. ${fyNe} लागू हुन्छ।`;
  }
  return isBeforeShrawan
    ? `${bs.display} is before Shrawan 1, so under Nepal's calendar it belongs to FY ${fiscalYear} (Baisakh–Ashadh stay in the previous start year).`
    : `${bs.display} is on or after Shrawan 1, so under Nepal's calendar it belongs to FY ${fiscalYear}.`;
}

export function getNextNepalFiscalYear(fiscalYear: string): string {
  const match = /^(\d{4})\/(\d{2})$/.exec(fiscalYear.trim());
  if (!match) {
    throw new Error(`Invalid Nepal fiscal year format: ${fiscalYear}`);
  }
  const startYear = Number(match[1]) + 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}/${endShort}`;
}

export function getFiscalYearStartBsDate(fiscalYear: string): string {
  const match = /^(\d{4})\/(\d{2})$/.exec(fiscalYear.trim());
  if (!match) {
    throw new Error(`Invalid Nepal fiscal year format: ${fiscalYear}`);
  }
  const startYear = Number(match[1]);
  if (!BS_MONTH_DAYS[startYear]) {
    throw new Error(`BS year ${startYear} outside supported lookup range (${BS_MIN_YEAR}-${BS_MAX_YEAR})`);
  }
  return `${startYear}-04-01`;
}

export function getFiscalYearEndBsDate(fiscalYear: string): string {
  const match = /^(\d{4})\/(\d{2})$/.exec(fiscalYear.trim());
  if (!match) {
    throw new Error(`Invalid Nepal fiscal year format: ${fiscalYear}`);
  }
  const endYear = Number(match[1]) + 1;
  const monthDays = BS_MONTH_DAYS[endYear];
  if (!monthDays) {
    throw new Error(`BS year ${endYear} outside supported lookup range (${BS_MIN_YEAR}-${BS_MAX_YEAR})`);
  }
  const ashadhDays = monthDays[2]; // month index 2 = Ashadh
  return `${endYear}-03-${String(ashadhDays).padStart(2, '0')}`;
}

/**
 * Under Nepal Income Tax Act 2058, TDS must be deposited to IRD by the
 * 25th day of the following Nepali (BS) month.
 */
export function getTdsDueDateBs(transactionBsDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(transactionBsDate.trim());
  if (!match) throw new Error(`Invalid BS date: ${transactionBsDate}`);
  let year = Number(match[1]);
  let month = Number(match[2]) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}-25`;
}

/**
 * Format currency using Nepal's South Asian numbering system (X,XX,XXX.XX).
 * Renders "NPR X,XX,XXX.XX" in English and "रु X,XX,XXX.XX" with Devanagari numerals in Nepali.
 */
export function formatNpr(amount: number, includePrefix = true, language: Language = 'en'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const rounded = fromPaisa(toPaisa(safeAmount, 'NPR amount'));
  const isNegative = rounded < 0;
  const abs = Math.abs(rounded);
  const [intPart, decPart] = abs.toFixed(2).split('.');

  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRest},${lastThree}`;
  }

  const sign = isNegative ? '-' : '';
  const numberText = `${formattedInt}.${decPart}`;
  if (language === 'ne') {
    const prefix = includePrefix ? 'रु ' : '';
    return `${sign}${prefix}${toDevanagariDigits(numberText)}`;
  }
  const prefix = includePrefix ? 'NPR ' : '';
  return `${sign}${prefix}${numberText}`;
}

const ISO_AD_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns the device's local calendar date formatted as YYYY-MM-DD
 * without UTC off-by-one drift for Nepal Time (UTC+05:45).
 */
export function getTodayAdIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolves the active AD accounting date from company settings,
 * falling back deterministically to the local calendar date when unset or invalid.
 */
export function resolveActiveDateAd(configuredDateAd?: string | null, now: Date = new Date()): string {
  const trimmed = configuredDateAd?.trim() ?? '';
  if (ISO_AD_DATE_RE.test(trimmed)) {
    try {
      adToBs(trimmed);
      return trimmed;
    } catch {
      // fall through to local system date if configured date is out of BS lookup range
    }
  }
  return getTodayAdIso(now);
}

/**
 * Resolves the active BS accounting date corresponding to resolveActiveDateAd().
 */
export function resolveActiveDateBs(configuredDateAd?: string | null, now: Date = new Date()): string {
  const adIso = resolveActiveDateAd(configuredDateAd, now);
  return adToBs(adIso).formatted;
}

/**
 * Validates that an AD date string is strictly YYYY-MM-DD and represents a real calendar date.
 */
export function isValidAdIsoDate(adDate: string): boolean {
  const trimmed = adDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Pure UTC calendar day addition for YYYY-MM-DD strings.
 * Avoids local DST shifts and consolidates duplicate date-math helpers.
 */
export function addAdDays(adDate: string, days: number): string {
  const trimmed = adDate.trim();
  if (!isValidAdIsoDate(trimmed)) return trimmed;
  const [y, m, d] = trimmed.split('-').map(Number);
  return formatUtcMsToAd(Date.UTC(y, m - 1, d + days));
}

