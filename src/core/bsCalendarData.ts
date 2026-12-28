/**
 * Bikram Sambat (1975–2100 BS) verified dataset, built-in continuity patches,
 * live Meeus + Lahiri (NPT +05:45) astronomical fallback, and plausibility auditor.
 * Zero external network dependencies — 100% offline-first.
 */

export type BsCalendarMode = 'PATCHED' | 'RAW' | 'ASTRO';

export type BsYearStatus =
  | 'CONSENSUS'
  | 'MAJORITY'
  | 'PROVISIONAL'
  | 'HISTORICAL-CHECK'
  | 'PATCHED'
  | 'ASTRONOMICAL';

export type BsRawTuple = readonly [
  year: number,
  months: readonly number[],
  baisakh1Ad: string,
  agree: number,
  total: number,
  status: Exclude<BsYearStatus, 'PATCHED' | 'ASTRONOMICAL'>,
  flags: readonly string[],
];

export interface BsYearRecord {
  year: number;
  months: readonly number[];
  rawMonths: readonly number[];
  baisakh1Ad: string;
  startEpochDay: number;
  endEpochDay: number;
  totalDays: number;
  agree: number;
  totalSources: number;
  ratio: number;
  disputed: boolean;
  status: BsYearStatus;
  flags: readonly string[];
  differsFromRaw: boolean;
}

export interface BsPlausibilityFinding {
  year: number;
  severity: 'ERROR' | 'WARN';
  code:
    | 'TOTAL_DAYS_INVALID'
    | 'AD_CONTINUITY_BREAK'
    | 'MAGH_FALGUN_GT_59'
    | 'LEAP_CHAITRA_NOT_31'
    | 'DISPUTED_LT_60'
    | 'SANKRANTI_WINDOW'
    | 'FROZEN_WINTER_BLOCK'
    | 'DUPLICATE_ROW';
  detail: string;
}

const MS_PER_DAY = 86_400_000;
export const BS_MIN_YEAR = 1975;
export const BS_MAX_YEAR = 2100;
export const BS_PATCH_STORAGE_KEY = 'kosh_bs_calendar_patches_v1';
export const BS_MODE_STORAGE_KEY = 'kosh_bs_calendar_mode_v1';

const MONTHS_EN = [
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

export const BS_RAW_RECORDS: readonly BsRawTuple[] = [
  [1975, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1918-04-13', 3, 4, 'HISTORICAL-CHECK', []],
  [1976, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1919-04-13', 5, 5, 'HISTORICAL-CHECK', []],
  [1977, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1920-04-13', 3, 5, 'HISTORICAL-CHECK', []],
  [1978, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1921-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1979, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1922-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1980, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1923-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1981, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '1924-04-13', 5, 6, 'HISTORICAL-CHECK', []],
  [1982, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1925-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1983, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1926-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1984, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1927-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1985, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '1928-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1986, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1929-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1987, [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1930-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1988, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1931-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1989, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '1932-04-13', 4, 6, 'HISTORICAL-CHECK', []],
  [1990, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1933-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1991, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '1934-04-13', 4, 6, 'HISTORICAL-CHECK', []],
  [1992, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1935-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1993, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '1936-04-13', 4, 6, 'HISTORICAL-CHECK', []],
  [1994, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1937-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1995, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '1938-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1996, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1939-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1997, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1940-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [1998, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1941-04-13', 5, 6, 'HISTORICAL-CHECK', []],
  [1999, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1942-04-13', 6, 6, 'HISTORICAL-CHECK', []],
  [2000, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1943-04-14', 7, 7, 'CONSENSUS', ['Chaitra']],
  [2001, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1944-04-13', 7, 7, 'CONSENSUS', []],
  [2002, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1945-04-13', 7, 7, 'CONSENSUS', []],
  [2003, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1946-04-13', 7, 7, 'CONSENSUS', []],
  [2004, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1947-04-14', 7, 7, 'CONSENSUS', ['Jestha', 'Chaitra']],
  [2005, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1948-04-13', 7, 7, 'CONSENSUS', []],
  [2006, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1949-04-13', 7, 7, 'CONSENSUS', []],
  [2007, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1950-04-13', 7, 7, 'CONSENSUS', []],
  [2008, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31], '1951-04-14', 7, 7, 'CONSENSUS', ['Chaitra']],
  [2009, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1952-04-13', 7, 7, 'CONSENSUS', []],
  [2010, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1953-04-13', 7, 7, 'CONSENSUS', []],
  [2011, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1954-04-13', 7, 7, 'CONSENSUS', []],
  [2012, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '1955-04-14', 7, 7, 'CONSENSUS', []],
  [2013, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1956-04-13', 7, 7, 'CONSENSUS', []],
  [2014, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1957-04-13', 7, 7, 'CONSENSUS', []],
  [2015, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1958-04-13', 7, 7, 'CONSENSUS', []],
  [2016, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '1959-04-14', 7, 7, 'CONSENSUS', []],
  [2017, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1960-04-13', 7, 7, 'CONSENSUS', []],
  [2018, [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1961-04-13', 7, 7, 'CONSENSUS', []],
  [2019, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1962-04-13', 7, 7, 'CONSENSUS', []],
  [2020, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '1963-04-14', 7, 7, 'CONSENSUS', []],
  [2021, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1964-04-13', 7, 7, 'CONSENSUS', []],
  [2022, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '1965-04-13', 7, 7, 'CONSENSUS', []],
  [2023, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1966-04-13', 7, 7, 'CONSENSUS', ['Baisakh']],
  [2024, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '1967-04-14', 7, 7, 'CONSENSUS', []],
  [2025, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1968-04-13', 7, 7, 'CONSENSUS', []],
  [2026, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1969-04-13', 7, 7, 'CONSENSUS', []],
  [2027, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1970-04-14', 7, 7, 'CONSENSUS', []],
  [2028, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1971-04-14', 7, 7, 'CONSENSUS', []],
  [2029, [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30], '1972-04-13', 7, 7, 'CONSENSUS', []],
  [2030, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1973-04-13', 7, 7, 'CONSENSUS', []],
  [2031, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1974-04-14', 7, 7, 'CONSENSUS', []],
  [2032, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1975-04-14', 7, 7, 'CONSENSUS', []],
  [2033, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1976-04-13', 7, 7, 'CONSENSUS', []],
  [2034, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1977-04-13', 7, 7, 'CONSENSUS', []],
  [2035, [30, 32, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31], '1978-04-14', 7, 7, 'CONSENSUS', []],
  [2036, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1979-04-14', 7, 7, 'CONSENSUS', []],
  [2037, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1980-04-13', 7, 7, 'CONSENSUS', []],
  [2038, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1981-04-13', 7, 7, 'CONSENSUS', []],
  [2039, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '1982-04-14', 7, 7, 'CONSENSUS', []],
  [2040, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1983-04-14', 7, 7, 'CONSENSUS', []],
  [2041, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1984-04-13', 7, 7, 'CONSENSUS', []],
  [2042, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1985-04-13', 7, 7, 'CONSENSUS', []],
  [2043, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '1986-04-14', 7, 7, 'CONSENSUS', []],
  [2044, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1987-04-14', 7, 7, 'CONSENSUS', []],
  [2045, [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], '1988-04-13', 7, 7, 'CONSENSUS', []],
  [2046, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '1989-04-13', 7, 7, 'CONSENSUS', []],
  [2047, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '1990-04-14', 7, 7, 'CONSENSUS', []],
  [2048, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1991-04-14', 7, 7, 'CONSENSUS', []],
  [2049, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '1992-04-13', 7, 7, 'CONSENSUS', []],
  [2050, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1993-04-13', 7, 7, 'CONSENSUS', []],
  [2051, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '1994-04-14', 7, 7, 'CONSENSUS', []],
  [2052, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1995-04-14', 7, 7, 'CONSENSUS', []],
  [2053, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '1996-04-13', 7, 7, 'CONSENSUS', []],
  [2054, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '1997-04-13', 7, 7, 'CONSENSUS', []],
  [2055, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '1998-04-14', 7, 7, 'CONSENSUS', []],
  [2056, [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30], '1999-04-14', 7, 7, 'CONSENSUS', []],
  [2057, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '2000-04-13', 7, 7, 'CONSENSUS', []],
  [2058, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '2001-04-14', 7, 7, 'CONSENSUS', []],
  [2059, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2002-04-14', 7, 7, 'CONSENSUS', []],
  [2060, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '2003-04-14', 7, 7, 'CONSENSUS', []],
  [2061, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '2004-04-13', 7, 7, 'CONSENSUS', []],
  [2062, [30, 32, 31, 32, 31, 31, 29, 30, 29, 30, 29, 31], '2005-04-14', 6, 7, 'MAJORITY', []],
  [2063, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2006-04-14', 7, 7, 'CONSENSUS', []],
  [2064, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '2007-04-14', 7, 7, 'CONSENSUS', []],
  [2065, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '2008-04-13', 7, 7, 'CONSENSUS', []],
  [2066, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31], '2009-04-14', 7, 7, 'CONSENSUS', []],
  [2067, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2010-04-14', 7, 7, 'CONSENSUS', []],
  [2068, [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '2011-04-14', 7, 7, 'CONSENSUS', []],
  [2069, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '2012-04-13', 7, 7, 'CONSENSUS', []],
  [2070, [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], '2013-04-14', 7, 7, 'CONSENSUS', []],
  [2071, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2014-04-14', 7, 7, 'CONSENSUS', []],
  [2072, [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], '2015-04-14', 7, 7, 'CONSENSUS', []],
  [2073, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], '2016-04-13', 7, 7, 'CONSENSUS', []],
  [2074, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '2017-04-14', 7, 7, 'CONSENSUS', []],
  [2075, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2018-04-14', 7, 7, 'CONSENSUS', []],
  [2076, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '2019-04-14', 7, 7, 'CONSENSUS', []],
  [2077, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '2020-04-13', 7, 7, 'CONSENSUS', []],
  [2078, [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], '2021-04-14', 7, 7, 'CONSENSUS', []],
  [2079, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2022-04-14', 7, 7, 'CONSENSUS', []],
  [2080, [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], '2023-04-14', 7, 7, 'CONSENSUS', []],
  [2081, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], '2024-04-13', 7, 7, 'CONSENSUS', []],
  [2082, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2025-04-14', 7, 7, 'CONSENSUS', []],
  [2083, [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], '2026-04-14', 7, 7, 'CONSENSUS', []],
  [2084, [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], '2027-04-14', 6, 7, 'PROVISIONAL', ['Kartik', 'Mangsir', 'Magh']],
  [2085, [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], '2028-04-13', 5, 7, 'PROVISIONAL', []],
  [2086, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], '2029-04-14', 5, 7, 'PROVISIONAL', ['Jestha']],
  [2087, [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], '2030-04-14', 4, 7, 'PROVISIONAL', []],
  [2088, [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], '2031-04-15', 5, 7, 'PROVISIONAL', []],
  [2089, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], '2032-04-14', 5, 7, 'PROVISIONAL', []],
  [2090, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], '2033-04-14', 5, 7, 'PROVISIONAL', ['Jestha']],
  [2091, [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], '2034-04-14', 3, 5, 'PROVISIONAL', []],
  [2092, [30, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30], '2035-04-15', 3, 5, 'PROVISIONAL', []],
  [2093, [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], '2036-04-14', 3, 5, 'PROVISIONAL', []],
  [2094, [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], '2037-04-14', 3, 5, 'PROVISIONAL', []],
  [2095, [31, 31, 32, 31, 31, 31, 30, 29, 30, 30, 30, 30], '2038-04-14', 3, 5, 'PROVISIONAL', []],
  [2096, [30, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], '2039-04-15', 3, 5, 'PROVISIONAL', []],
  [2097, [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], '2040-04-13', 3, 5, 'PROVISIONAL', []],
  [2098, [31, 31, 32, 31, 31, 31, 29, 30, 29, 30, 29, 31], '2041-04-14', 3, 5, 'PROVISIONAL', ['Chaitra']],
  [2099, [31, 31, 32, 31, 31, 31, 30, 29, 29, 30, 30, 30], '2042-04-14', 2, 5, 'PROVISIONAL', []],
  [2100, [31, 32, 31, 32, 30, 31, 30, 29, 30, 29, 30, 30], '2043-04-14', 2, 3, 'PROVISIONAL', []],
];

/**
 * Built-in patches correcting confirmed upstream calendar defects
 * (e.g. BS 2096 raw sum = 364d breaks AD continuity from 2097 onward).
 */
export const BS_BUILTIN_PATCHES: Readonly<Record<number, readonly number[]>> = {
  2096: [30, 31, 32, 32, 31, 30, 30, 29, 30, 30, 30, 30],
};

function norm360(x: number): number {
  return ((x % 360) + 360) % 360;
}

function angDiff(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

/**
 * Strict UTC ISO date -> epoch day integer. Rejects calendar overflows like 2026-02-30.
 */
export function parseStrictIsoEpochDay(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso).trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return Math.floor(dt.getTime() / MS_PER_DAY);
}

export function epochDayToAdIso(epochDay: number): string {
  const dt = new Date(epochDay * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Meeus apparent solar longitude minus Lahiri ayanamsa (sidereal solar longitude in degrees).
 */
export function computeSiderealSunLon(epochDayFloat: number): number {
  const T = (epochDayFloat + 2440587.5 - 2451545.0) / 36525.0;
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = (norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T) * Math.PI) / 180;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  const omega = ((125.04 - 1934.136 * T) * Math.PI) / 180;
  const appLon = L0 + C - 0.00569 - 0.00478 * Math.sin(omega);
  const ayanamsa = 23.857092 + 1.39697128 * T + 0.0003086 * T * T;
  return norm360(appLon - ayanamsa);
}

function sankrantiNptDay(approxEpoch: number, targetDeg: number): number {
  let lo = approxEpoch - 7;
  let hi = approxEpoch + 7;
  while (angDiff(computeSiderealSunLon(lo), targetDeg) >= 0) lo -= 3;
  while (angDiff(computeSiderealSunLon(hi), targetDeg) < 0) hi += 3;
  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) * 0.5;
    if (angDiff(computeSiderealSunLon(mid), targetDeg) < 0) lo = mid;
    else hi = mid;
  }
  return Math.floor((lo + hi) * 0.5 + 5.75 / 24);
}

let cachedAstroRows: BsYearRecord[] | null = null;

function buildAstroRecords(): BsYearRecord[] {
  if (cachedAstroRows) return cachedAstroRows;
  cachedAstroRows = BS_RAW_RECORDS.map(([year, rawMonths, ad, agree, totalSources, , flags]) => {
    const base = parseStrictIsoEpochDay(ad) ?? 0;
    const ing = Array.from({ length: 13 }, (_, m) => sankrantiNptDay(base + m * 30.44, (m % 12) * 30));
    const months = Array.from({ length: 12 }, (_, m) => ing[m + 1] - ing[m]);
    const totalDays = months.reduce((a, b) => a + b, 0);
    const startEpochDay = ing[0];
    const baisakh1Ad = epochDayToAdIso(startEpochDay);
    const ratio = totalSources > 0 ? agree / totalSources : 0;
    return {
      year,
      months,
      rawMonths,
      baisakh1Ad,
      startEpochDay,
      endEpochDay: startEpochDay + totalDays - 1,
      totalDays,
      agree,
      totalSources,
      ratio,
      disputed: ratio < 0.6,
      status: 'ASTRONOMICAL' as const,
      flags,
      differsFromRaw: months.some((v, idx) => v !== rawMonths[idx]) || baisakh1Ad !== ad,
    };
  });
  return cachedAstroRows;
}

export function isValidMonthLengths(value: unknown): value is readonly number[] {
  if (!Array.isArray(value) || value.length !== 12) return false;
  let sum = 0;
  for (const n of value) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 28 || n > 32) return false;
    sum += n;
  }
  return sum >= 364 && sum <= 366;
}

export function loadBsUserPatches(): Record<number, number[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(BS_PATCH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<number, number[]> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const year = Number(k);
      if (Number.isInteger(year) && year >= BS_MIN_YEAR && year <= BS_MAX_YEAR && isValidMonthLengths(v)) {
        out[year] = [...v];
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveBsUserPatches(patches: Record<number, readonly number[]>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean: Record<number, number[]> = {};
    for (const [k, v] of Object.entries(patches)) {
      const year = Number(k);
      if (Number.isInteger(year) && year >= BS_MIN_YEAR && year <= BS_MAX_YEAR && isValidMonthLengths(v)) {
        clean[year] = [...v];
      }
    }
    if (Object.keys(clean).length === 0) {
      localStorage.removeItem(BS_PATCH_STORAGE_KEY);
    } else {
      localStorage.setItem(BS_PATCH_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function getActiveBsCalendarMode(): BsCalendarMode {
  try {
    if (typeof localStorage === 'undefined') return 'PATCHED';
    const raw = localStorage.getItem(BS_MODE_STORAGE_KEY);
    if (raw === 'RAW' || raw === 'PATCHED' || raw === 'ASTRO') return raw;
  } catch {
    // Fall back to PATCHED consensus mode when localStorage is unavailable or blocked.
  }
  return 'PATCHED';
}

export function setActiveBsCalendarMode(mode: BsCalendarMode): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BS_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors in restricted browsing or full-quota environments.
  }
}

export function buildBsRegistry(
  mode: BsCalendarMode = 'PATCHED',
  userPatches: Readonly<Record<number, readonly number[]>> = {}
): BsYearRecord[] {
  if (mode === 'ASTRO') {
    return buildAstroRecords();
  }

  let runningEpoch = parseStrictIsoEpochDay(BS_RAW_RECORDS[0][2]) ?? 0;

  return BS_RAW_RECORDS.map(([year, rawMonths, rawAd, agree, totalSources, rawStatus, flags]) => {
    const customPatch = mode === 'PATCHED' ? userPatches[year] : undefined;
    const builtInPatch = mode === 'PATCHED' ? BS_BUILTIN_PATCHES[year] : undefined;
    const chosenPatch =
      customPatch && isValidMonthLengths(customPatch)
        ? customPatch
        : builtInPatch;
    const months = chosenPatch ? [...chosenPatch] : [...rawMonths];
    const totalDays = months.reduce((a, b) => a + b, 0);

    const startEpochDay = mode === 'PATCHED' ? runningEpoch : (parseStrictIsoEpochDay(rawAd) ?? runningEpoch);
    const baisakh1Ad = mode === 'PATCHED' ? epochDayToAdIso(startEpochDay) : rawAd;
    runningEpoch = startEpochDay + totalDays;

    const ratio = totalSources > 0 ? agree / totalSources : 0;
    const status: BsYearStatus = chosenPatch ? 'PATCHED' : rawStatus;

    return {
      year,
      months,
      rawMonths,
      baisakh1Ad,
      startEpochDay,
      endEpochDay: startEpochDay + totalDays - 1,
      totalDays,
      agree,
      totalSources,
      ratio,
      disputed: ratio < 0.6,
      status,
      flags,
      differsFromRaw: months.some((v, idx) => v !== rawMonths[idx]) || baisakh1Ad !== rawAd,
    };
  });
}

export const PATCHED_BS_REGISTRY: readonly BsYearRecord[] = buildBsRegistry('PATCHED');
export const PATCHED_BS_BY_YEAR: ReadonlyMap<number, BsYearRecord> = new Map(
  PATCHED_BS_REGISTRY.map((r) => [r.year, r])
);

export const BS_MONTH_DAYS_1975_2100: Readonly<Record<number, readonly number[]>> = Object.freeze(
  PATCHED_BS_REGISTRY.reduce<Record<number, readonly number[]>>((acc, rec) => {
    acc[rec.year] = rec.months;
    return acc;
  }, {})
);

export function getBsYearMeta(
  bsYear: number,
  mode: BsCalendarMode = 'PATCHED',
  userPatches: Readonly<Record<number, readonly number[]>> = {}
): BsYearRecord | null {
  if (mode === 'PATCHED' && Object.keys(userPatches).length === 0) {
    return PATCHED_BS_BY_YEAR.get(bsYear) ?? null;
  }
  return buildBsRegistry(mode, userPatches).find((r) => r.year === bsYear) ?? null;
}

export function getBsYearWarningText(rec: BsYearRecord, monthNumber?: number, language: 'en' | 'ne' = 'en'): string | null {
  const monthName = monthNumber && monthNumber >= 1 && monthNumber <= 12 ? MONTHS_EN[monthNumber - 1] : undefined;
  const hasMonthFlag = Boolean(monthName && rec.flags.includes(monthName));

  if (rec.status === 'PATCHED') {
    return language === 'ne'
      ? `वि.सं. ${rec.year} मा सुधारिएको (Patched) मिति तालिका लागू छ।`
      : `BS ${rec.year} uses a patched month table to fix an upstream continuity defect.`;
  }
  if (rec.status === 'ASTRONOMICAL') {
    return language === 'ne'
      ? `वि.सं. ${rec.year} सूर्य सिद्धान्त / लाहिरी दृक गणना (NPT) बाट निकालिएको हो।`
      : `BS ${rec.year} is computed via Meeus solar longitude + Lahiri ayanamsa (NPT).`;
  }
  if (rec.status === 'PROVISIONAL') {
    const suffix = hasMonthFlag ? ` (${monthName} flagged near sankranti boundary)` : '';
    return language === 'ne'
      ? `अस्थायी अनुमान (${rec.agree}/${rec.totalSources} स्रोत) — आधिकारिक पञ्चाङ्ग प्रकाशित भएपछि पुष्टि गर्नुहोस्।`
      : `Provisional estimate (${rec.agree}/${rec.totalSources} sources)${suffix} — confirm against official patro.`;
  }
  if (rec.status === 'HISTORICAL-CHECK') {
    return language === 'ne'
      ? `ऐतिहासिक डेटा (${rec.agree}/${rec.totalSources} स्रोत) — २००० वि.सं. अघिको मिति।`
      : `Pre-2000 BS historical data (${rec.agree}/${rec.totalSources} sources).`;
  }
  if (hasMonthFlag) {
    return language === 'ne'
      ? `${monthName} महिनाको संक्रान्ति सीमामा ध्यान दिनुहोस्।`
      : `${monthName} falls near an astronomical sankranti boundary.`;
  }
  return null;
}

export function runBsPlausibilityAudit(records: readonly BsYearRecord[]): BsPlausibilityFinding[] {
  const out: BsPlausibilityFinding[] = [];
  const tails = new Map<string, number[]>();
  const fulls = new Map<string, number[]>();

  records.forEach((r, i) => {
    if (r.totalDays < 365 || r.totalDays > 366) {
      out.push({
        year: r.year,
        severity: 'ERROR',
        code: 'TOTAL_DAYS_INVALID',
        detail: `Year sums to ${r.totalDays} days (expected 365–366).`,
      });
    }
    if (i > 0 && r.startEpochDay !== records[i - 1].endEpochDay + 1) {
      out.push({
        year: r.year,
        severity: 'ERROR',
        code: 'AD_CONTINUITY_BREAK',
        detail: `AD start ${r.baisakh1Ad} breaks day-to-day continuity.`,
      });
    }
    if (r.months[9] + r.months[10] > 59) {
      out.push({
        year: r.year,
        severity: 'WARN',
        code: 'MAGH_FALGUN_GT_59',
        detail: `Magh+Falgun = ${r.months[9] + r.months[10]}d (unusual vs BS 1975–2083).`,
      });
    }
    if (r.totalDays === 366 && r.months[11] !== 31) {
      out.push({
        year: r.year,
        severity: 'WARN',
        code: 'LEAP_CHAITRA_NOT_31',
        detail: `366-day year has Chaitra = ${r.months[11]} instead of 31.`,
      });
    }
    if (r.disputed) {
      out.push({
        year: r.year,
        severity: 'WARN',
        code: 'DISPUTED_LT_60',
        detail: `Source agreement is ${r.agree}/${r.totalSources} (${Math.round(r.ratio * 100)}%).`,
      });
    }
    if (r.flags.length > 0) {
      out.push({
        year: r.year,
        severity: 'WARN',
        code: 'SANKRANTI_WINDOW',
        detail: `Outside expected sankranti window: ${r.flags.join(', ')}.`,
      });
    }

    const tailKey = r.months.slice(6).join(',');
    tails.set(tailKey, [...(tails.get(tailKey) ?? []), r.year]);
    const fullKey = r.months.join(',');
    fulls.set(fullKey, [...(fulls.get(fullKey) ?? []), r.year]);
  });

  for (const [tailKey, yrs] of tails.entries()) {
    let run = [yrs[0]];
    for (let i = 1; i <= yrs.length; i += 1) {
      if (i < yrs.length && yrs[i] === yrs[i - 1] + 1) {
        run.push(yrs[i]);
      } else {
        if (run.length >= 4) {
          out.push({
            year: run[0],
            severity: 'WARN',
            code: 'FROZEN_WINTER_BLOCK',
            detail: `BS ${run[0]}–${run[run.length - 1]} (${run.length} yrs) repeat Kartik–Chaitra [${tailKey}].`,
          });
        }
        if (i < yrs.length) run = [yrs[i]];
      }
    }
  }

  for (const [, yrs] of fulls.entries()) {
    const prov = yrs.filter((y) => y >= 2084);
    if (prov.length >= 2) {
      out.push({
        year: prov[0],
        severity: 'WARN',
        code: 'DUPLICATE_ROW',
        detail: `Identical 12-month row repeated in BS ${prov.join(', ')}.`,
      });
    }
  }

  return out.sort((a, b) => a.year - b.year || (a.severity === 'ERROR' ? -1 : 1));
}
