/**
 * Single XML escaper shared by the Excel (.xls / SpreadsheetML) and Tally XML
 * exporters. Strips XML 1.0-illegal control characters (preserving tab, LF
 * and CR) before escaping the five predefined entities, so exported files
 * stay parseable even when party/item names contain stray control bytes.
 */
export function escapeXml(raw: string | number | undefined | null): string {
  const s = String(raw ?? '');
  // Strip XML 1.0 illegal control characters while preserving tab, LF, CR.
  // eslint-disable-next-line no-control-regex
  const cleaned = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
