import { neutralizeFormulaCell } from './security';
import { escapeXml } from './xmlEscape';

export interface XlsxCell {
  value: string | number | boolean | null | undefined;
  type?: 'string' | 'number';
  style?: 'default' | 'header' | 'bold' | 'currency' | 'boldCurrency';
}

export interface XlsxSheet {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined | XlsxCell>>;
  columnWidths?: number[];
}

const STYLE_INDEX: Record<NonNullable<XlsxCell['style']>, number> = {
  default: 0,
  header: 1,
  bold: 2,
  currency: 3,
  boldCurrency: 4,
};

function sanitizeSheetName(raw: string, fallbackIndex: number): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
  const base = cleaned || `Sheet${fallbackIndex + 1}`;
  return base.slice(0, 31);
}

function makeUniqueSheetNames(sheets: readonly XlsxSheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((s, idx) => {
    const base = sanitizeSheetName(s.name, idx);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate.toLowerCase())) {
      const tag = ` (${suffix})`;
      candidate = `${base.slice(0, 31 - tag.length)}${tag}`;
      suffix += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

function colIndexToLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function renderCellXml(
  ref: string,
  raw: string | number | boolean | null | undefined | XlsxCell,
  defaultStyle?: XlsxCell['style']
): string {
  const cell: XlsxCell =
    typeof raw === 'object' && raw !== null && 'value' in raw
      ? raw
      : { value: raw as string | number | boolean | null | undefined };

  const val = cell.value;
  const isNum =
    cell.type === 'number' ||
    (cell.type === undefined && typeof val === 'number' && Number.isFinite(val));

  const styleIdx = STYLE_INDEX[cell.style ?? defaultStyle ?? (isNum ? 'currency' : 'default')];
  const styleAttr = styleIdx > 0 ? ` s="${styleIdx}"` : '';

  if (isNum) {
    const numVal = Number(val);
    return Number.isFinite(numVal)
      ? `<c r="${ref}"${styleAttr}><v>${numVal}</v></c>`
      : `<c r="${ref}" t="inlineStr"${styleAttr}><is><t></t></is></c>`;
  }

  const textVal = neutralizeFormulaCell(String(val ?? ''));
  const preserve = /^\s|\s$/.test(textVal) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t${preserve}>${escapeXml(textVal)}</t></is></c>`;
}

function buildWorksheetXml(sheet: XlsxSheet): string {
  const colCount = Math.max(
    sheet.headers.length,
    ...sheet.rows.map((r) => r.length),
    1
  );

  const colsXml =
    sheet.columnWidths && sheet.columnWidths.length > 0
      ? `<cols>${sheet.columnWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${Math.max(8, Math.min(60, w))}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : `<cols>${Array.from({ length: colCount }, (_, idx) => {
          const headerLen = String(sheet.headers[idx] ?? '').length;
          const width = Math.max(12, Math.min(36, headerLen + 6));
          return `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`;
        }).join('')}</cols>`;

  const rowXmls: string[] = [];
  const headerCells = sheet.headers
    .map((h, cIdx) => renderCellXml(`${colIndexToLetters(cIdx)}1`, { value: h, type: 'string', style: 'header' }))
    .join('');
  rowXmls.push(`<row r="1" ht="20" customHeight="1">${headerCells}</row>`);

  for (let rIdx = 0; rIdx < sheet.rows.length; rIdx += 1) {
    const row = sheet.rows[rIdx];
    if (!row) continue;
    const excelRow = rIdx + 2;
    const cells = row
      .map((cellVal, cIdx) => renderCellXml(`${colIndexToLetters(cIdx)}${excelRow}`, cellVal))
      .join('');
    rowXmls.push(`<row r="${excelRow}">${cells}</row>`);
  }

  const lastCol = colIndexToLetters(colCount - 1);
  const lastRow = sheet.rows.length + 1;

  return `${XML_DECL}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCol}${lastRow}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${colsXml}<sheetData>${rowXmls.join('')}</sheetData></worksheet>`;
}

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const STYLES_XML = `${XML_DECL}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="3"><font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/></cellXfs></styleSheet>`;

// Standard IEEE 802.3 CRC32 lookup table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    const idx = (crc ^ (bytes[i] ?? 0)) & 0xff;
    crc = (CRC32_TABLE[idx] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeU16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true);
}

function writeU32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

interface ZipEntry {
  nameBytes: Uint8Array;
  dataBytes: Uint8Array;
  crc: number;
  localOffset: number;
}

/**
 * Packages UTF-8 files into a valid uncompressed (STORE) ZIP archive.
 * Zero runtime dependencies; universally readable by Excel, LibreOffice, Google Sheets, and unzip tools.
 */
export function buildZipArchive(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [];
  let localTotal = 0;
  let centralTotal = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const entry: ZipEntry = {
      nameBytes,
      dataBytes,
      crc: crc32(dataBytes),
      localOffset: localTotal,
    };
    entries.push(entry);
    localTotal += 30 + nameBytes.length + dataBytes.length;
    centralTotal += 46 + nameBytes.length;
  }

  const totalSize = localTotal + centralTotal + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let pos = 0;

  // Local file headers + payloads
  for (const e of entries) {
    writeU32(view, pos, 0x04034b50); // signature
    writeU16(view, pos + 4, 20); // version needed
    writeU16(view, pos + 6, 0x0800); // UTF-8 filename flag
    writeU16(view, pos + 8, 0); // STORE (no compression)
    writeU16(view, pos + 10, 0); // mod time
    writeU16(view, pos + 12, 0x5421); // fixed valid DOS date
    writeU32(view, pos + 14, e.crc);
    writeU32(view, pos + 18, e.dataBytes.length);
    writeU32(view, pos + 22, e.dataBytes.length);
    writeU16(view, pos + 26, e.nameBytes.length);
    writeU16(view, pos + 28, 0); // extra length
    pos += 30;
    out.set(e.nameBytes, pos);
    pos += e.nameBytes.length;
    out.set(e.dataBytes, pos);
    pos += e.dataBytes.length;
  }

  // Central directory headers
  const cdOffset = pos;
  for (const e of entries) {
    writeU32(view, pos, 0x02014b50); // signature
    writeU16(view, pos + 4, 20); // version made by
    writeU16(view, pos + 6, 20); // version needed
    writeU16(view, pos + 8, 0x0800); // UTF-8 filename flag
    writeU16(view, pos + 10, 0); // STORE
    writeU16(view, pos + 12, 0); // mod time
    writeU16(view, pos + 14, 0x5421); // DOS date
    writeU32(view, pos + 16, e.crc);
    writeU32(view, pos + 20, e.dataBytes.length);
    writeU32(view, pos + 24, e.dataBytes.length);
    writeU16(view, pos + 28, e.nameBytes.length);
    writeU16(view, pos + 30, 0); // extra len
    writeU16(view, pos + 32, 0); // comment len
    writeU16(view, pos + 34, 0); // disk start
    writeU16(view, pos + 36, 0); // internal attrs
    writeU32(view, pos + 38, 0); // external attrs
    writeU32(view, pos + 42, e.localOffset);
    pos += 46;
    out.set(e.nameBytes, pos);
    pos += e.nameBytes.length;
  }

  // End of central directory record
  writeU32(view, pos, 0x06054b50);
  writeU16(view, pos + 4, 0);
  writeU16(view, pos + 6, 0);
  writeU16(view, pos + 8, entries.length);
  writeU16(view, pos + 10, entries.length);
  writeU32(view, pos + 12, centralTotal);
  writeU32(view, pos + 16, cdOffset);
  writeU16(view, pos + 20, 0);

  return out;
}

/**
 * Generates a real OOXML `.xlsx` workbook as a binary Uint8Array with zero external dependencies.
 */
export function buildXlsxWorkbookBytes(sheets: XlsxSheet[]): Uint8Array {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', headers: ['Empty'], rows: [] }];
  const sheetNames = makeUniqueSheetNames(safeSheets);

  const sheetOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypesXml = `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheetOverrides}</Types>`;
  const rootRelsXml = `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbookSheetsXml = sheetNames
    .map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  const workbookXml = `${XML_DECL}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheetsXml}</sheets></workbook>`;
  const workbookRelsXml = `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('')}<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const files: Array<{ name: string; content: string }> = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: STYLES_XML },
    ...safeSheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s),
    })),
  ];

  return buildZipArchive(files);
}

export function downloadBinaryFile(filename: string, bytes: Uint8Array, mimeType: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
