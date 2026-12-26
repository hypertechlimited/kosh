/**
 * Canonical RFC-4180 CSV row parser for Kosh (single implementation).
 *
 * Handles BOM, quoted fields, escaped double-quotes, CRLF/CR/LF row breaks,
 * trims unquoted cells, and drops rows that are entirely empty. Quoted field
 * content is preserved verbatim (including embedded CR/LF).
 *
 * This is the one parser used by both bulk SKU/party import (`csvImport.ts`,
 * exported there as `parseCsvRows`) and bank-statement import
 * (`bankCsvImport.ts`, exported there as `parseCsvMatrix`).
 *
 * Exception: `plugins/workerSandbox.ts` carries its own split logic because
 * `parseBankCsvCore` is serialized with `Function.toString()` into a Web
 * Worker and therefore cannot import this module. Keep the two row-splitting
 * behaviours identical when either changes.
 */
export function parseCsv(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') {
        i++;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }
  return rows;
}
