/**
 * Pure-TypeScript, offline 1D barcode decoder for Kosh POS.
 *
 * Used automatically whenever the browser lacks native `BarcodeDetector`
 * (e.g. Safari, Firefox, many desktop browsers) so live camera scanning and
 * image-file barcode lookups work everywhere without bloating the bundle.
 *
 * Supported symbologies:
 *  - EAN-13 (with mod-10 checksum verification)
 *  - UPC-A (normalized from 13-digit EAN with leading 0)
 *  - EAN-8 (with mod-10 checksum verification)
 *  - Code 39 (alphanumeric + `- . space $ / + %`)
 *  - Code 128 (Sets A, B, and C with mod-103 checksum verification)
 */

export type BarcodeSymbology = 'EAN_13' | 'UPC_A' | 'EAN_8' | 'CODE_39' | 'CODE_128';

export interface DecodedBarcode {
  value: string;
  format: BarcodeSymbology;
}

/* ─────────────────────────── EAN / UPC Tables ─────────────────────────── */

const EAN_L: Readonly<Record<string, string>> = {
  '0001101': '0',
  '0011001': '1',
  '0010011': '2',
  '0111101': '3',
  '0100011': '4',
  '0110001': '5',
  '0101111': '6',
  '0111011': '7',
  '0110111': '8',
  '0001011': '9',
};

const EAN_G: Readonly<Record<string, string>> = {
  '0100111': '0',
  '0110011': '1',
  '0011011': '2',
  '0100001': '3',
  '0011101': '4',
  '0111001': '5',
  '0000101': '6',
  '0010001': '7',
  '0001001': '8',
  '0010111': '9',
};

const EAN_R: Readonly<Record<string, string>> = {
  '1110010': '0',
  '1100110': '1',
  '1101100': '2',
  '1000010': '3',
  '1011100': '4',
  '1001110': '5',
  '1010000': '6',
  '1000100': '7',
  '1001000': '8',
  '1110100': '9',
};

const EAN_FIRST_DIGIT: Readonly<Record<string, string>> = {
  LLLLLL: '0',
  LLGLGG: '1',
  LLGGLG: '2',
  LLGGGL: '3',
  LGLLGG: '4',
  LGGLLG: '5',
  LGGGLL: '6',
  LGLGLG: '7',
  LGLGGL: '8',
  LGGLGL: '9',
};

/* ─────────────────────────── Code 39 Table ─────────────────────────── */

// Pattern of 9 bars/spaces (b,w,b,w,b,w,b,w,b): 0=narrow, 1=wide
const CODE39_PATTERNS: Readonly<Record<string, string>> = {
  '000110100': '0', '100100001': '1', '001100001': '2', '101100000': '3',
  '000110001': '4', '100110000': '5', '001110000': '6', '000100101': '7',
  '100100100': '8', '001100100': '9', '100001001': 'A', '001001001': 'B',
  '101001000': 'C', '000011001': 'D', '100011000': 'E', '001011000': 'F',
  '000001101': 'G', '100001100': 'H', '001001100': 'I', '000011100': 'J',
  '100000011': 'K', '001000011': 'L', '101000010': 'M', '000010011': 'N',
  '100010010': 'O', '001010010': 'P', '000000111': 'Q', '100000110': 'R',
  '001000110': 'S', '000010110': 'T', '110000001': 'U', '011000001': 'V',
  '111000000': 'W', '010010001': 'X', '110010000': 'Y', '011010000': 'Z',
  '010000101': '-', '110000100': '.', '011000100': ' ', '010101000': '$',
  '010100010': '/', '010001010': '+', '000101010': '%', '010010100': '*',
};

/* ─────────────────────────── Code 128 Table ─────────────────────────── */

// Each value 0..106 represented as 6 bar/space module widths (Stop has 7: 2331112).
const CODE128_WIDTHS: readonly string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312',
  '132212','221213','221312','231212','112232','122132','122231','113222',
  '123122','123221','223211','221132','221231','213212','223112','312131',
  '311222','321122','321221','312212','322112','322211','212123','212321',
  '232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121',
  '313121','211331','231131','213113','213311','213131','311123','311321',
  '331121','312113','312311','332111','314111','221411','431111','111224',
  '111422','121124','121421','141122','141221','112214','112412','122114',
  '122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112',
  '421211','212141','214121','412121','111143','111341','131141','114113',
  '114311','411113','411311','113141','114131','311141','411131','211412',
  '211214','211232','2331112',
];

const CODE128_MAP: Readonly<Record<string, number>> = (() => {
  const map: Record<string, number> = {};
  for (let i = 0; i < CODE128_WIDTHS.length; i++) map[CODE128_WIDTHS[i]] = i;
  return map;
})();

/* ─────────────────────────── Helpers ─────────────────────────── */

export function verifyEanChecksum(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  if (digits.length !== 8 && digits.length !== 12 && digits.length !== 13) return false;
  let sum = 0;
  const len = digits.length;
  for (let i = 0; i < len - 1; i++) {
    const d = digits.charCodeAt(i) - 48;
    const weight = (len - 1 - i) % 2 === 1 ? 3 : 1;
    sum += d * weight;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === digits.charCodeAt(len - 1) - 48;
}

/** Extract alternating bar/space run lengths starting at the first black bar (`1`). */
function extractRuns(bits: Uint8Array): number[] {
  const runs: number[] = [];
  let i = 0;
  while (i < bits.length && bits[i] === 0) i++;
  if (i >= bits.length) return runs;
  let cur = 1;
  let count = 0;
  while (i < bits.length) {
    if (bits[i] === cur) {
      count++;
    } else {
      runs.push(count);
      cur = bits[i];
      count = 1;
    }
    i++;
  }
  runs.push(count);
  // Trim trailing white space run
  if (runs.length > 0 && runs.length % 2 === 0) runs.pop();
  return runs;
}

/** Quantize a slice of run lengths to a binary bitstring using the exact module count. */
function quantizeRunsToBits(
  runs: number[],
  start: number,
  count: number,
  totalModules: number,
  startWithBar = true
): string | null {
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const r = runs[start + i];
    if (!r || r <= 0) return null;
    sum += r;
  }
  const moduleWidth = sum / totalModules;
  if (moduleWidth <= 0) return null;

  let out = '';
  for (let i = 0; i < count; i++) {
    const n = Math.round(runs[start + i] / moduleWidth);
    if (n < 1 || n > 4) return null;
    const isBar = startWithBar ? i % 2 === 0 : i % 2 === 1;
    out += (isBar ? '1' : '0').repeat(n);
  }
  return out.length === totalModules ? out : null;
}

/** Quantize 6 (or 7) bar/space runs into module width digits string for Code 128. */
function quantizeRunsToWidths(runs: number[], start: number, count: number, totalModules: number): string | null {
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const r = runs[start + i];
    if (!r || r <= 0) return null;
    sum += r;
  }
  const unit = sum / totalModules;
  let key = '';
  let modSum = 0;
  for (let i = 0; i < count; i++) {
    const w = Math.max(1, Math.min(4, Math.round(runs[start + i] / unit)));
    key += String(w);
    modSum += w;
  }
  return modSum === totalModules ? key : null;
}

/* ─────────────────────────── Symbology Decoders ─────────────────────────── */

function decodeEan13Runs(runs: number[]): DecodedBarcode | null {
  // 59 runs = 3 start + 24 left + 5 center + 24 right + 3 end
  if (runs.length < 59) return null;
  for (let s = 0; s <= runs.length - 59; s += 2) {
    // Check start guard 101 (starts with bar)
    if (quantizeRunsToBits(runs, s, 3, 3, true) !== '101') continue;
    // Check center guard 01010 (starts with space)
    if (quantizeRunsToBits(runs, s + 27, 5, 5, false) !== '01010') continue;
    // Check end guard 101 (starts with bar)
    if (quantizeRunsToBits(runs, s + 56, 3, 3, true) !== '101') continue;

    let parity = '';
    let leftDigits = '';
    let ok = true;
    for (let d = 0; d < 6; d++) {
      const idx = s + 3 + d * 4;
      // Left digits in EAN start with a space (0)
      const bits = quantizeRunsToBits(runs, idx, 4, 7, false);
      if (!bits) { ok = false; break; }
      if (EAN_L[bits] !== undefined) {
        parity += 'L';
        leftDigits += EAN_L[bits];
      } else if (EAN_G[bits] !== undefined) {
        parity += 'G';
        leftDigits += EAN_G[bits];
      } else {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const firstDigit = EAN_FIRST_DIGIT[parity];
    if (firstDigit === undefined) continue;

    let rightDigits = '';
    for (let d = 0; d < 6; d++) {
      const idx = s + 32 + d * 4;
      const bits = quantizeRunsToBits(runs, idx, 4, 7);
      if (!bits || EAN_R[bits] === undefined) { ok = false; break; }
      rightDigits += EAN_R[bits];
    }
    if (!ok) continue;

    const full = firstDigit + leftDigits + rightDigits;
    if (!verifyEanChecksum(full)) continue;
    if (full.startsWith('0')) {
      return { value: full.slice(1), format: 'UPC_A' };
    }
    return { value: full, format: 'EAN_13' };
  }
  return null;
}

function decodeEan8Runs(runs: number[]): DecodedBarcode | null {
  // 43 runs = 3 start + 16 left + 5 center + 16 right + 3 end
  if (runs.length < 43) return null;
  for (let s = 0; s <= runs.length - 43; s += 2) {
    if (quantizeRunsToBits(runs, s, 3, 3, true) !== '101') continue;
    if (quantizeRunsToBits(runs, s + 19, 5, 5, false) !== '01010') continue;
    if (quantizeRunsToBits(runs, s + 40, 3, 3, true) !== '101') continue;

    let digits = '';
    let ok = true;
    for (let d = 0; d < 4; d++) {
      const bits = quantizeRunsToBits(runs, s + 3 + d * 4, 4, 7, false);
      if (!bits || EAN_L[bits] === undefined) { ok = false; break; }
      digits += EAN_L[bits];
    }
    if (!ok) continue;
    for (let d = 0; d < 4; d++) {
      const bits = quantizeRunsToBits(runs, s + 24 + d * 4, 4, 7, true);
      if (!bits || EAN_R[bits] === undefined) { ok = false; break; }
      digits += EAN_R[bits];
    }
    if (!ok) continue;
    if (verifyEanChecksum(digits)) {
      return { value: digits, format: 'EAN_8' };
    }
  }
  return null;
}

function decodeCode39Runs(runs: number[]): DecodedBarcode | null {
  // Each char has 9 runs separated by 1 narrow space run → stride 10
  if (runs.length < 29) return null;
  const decodeChar = (startIdx: number): string | null => {
    const slice = runs.slice(startIdx, startIdx + 9);
    if (slice.length !== 9) return null;
    const sorted = [...slice].sort((a, b) => a - b);
    // 6 narrow elements, 3 wide elements
    const threshold = (sorted[5] + sorted[6]) / 2;
    if (sorted[6] / Math.max(0.5, sorted[0]) < 1.5) return null;
    const pattern = slice.map((r) => (r > threshold ? '1' : '0')).join('');
    return CODE39_PATTERNS[pattern] ?? null;
  };

  for (let s = 0; s <= runs.length - 29; s += 2) {
    if (decodeChar(s) !== '*') continue;
    let text = '';
    let pos = s + 10;
    let valid = true;
    while (pos + 9 <= runs.length) {
      const ch = decodeChar(pos);
      if (!ch) { valid = false; break; }
      if (ch === '*') {
        if (text.length >= 1) return { value: text, format: 'CODE_39' };
        valid = false;
        break;
      }
      text += ch;
      pos += 10;
    }
    if (valid) continue;
  }
  return null;
}

function decodeCode128Runs(runs: number[]): DecodedBarcode | null {
  // Start(6) + data(6 each) + checksum(6) + stop(7) = at least 25 runs
  if (runs.length < 25) return null;
  for (let s = 0; s <= runs.length - 25; s += 2) {
    const startKey = quantizeRunsToWidths(runs, s, 6, 11);
    const startCode = startKey !== null ? CODE128_MAP[startKey] : undefined;
    if (startCode !== 103 && startCode !== 104 && startCode !== 105) continue;

    let codeSet: 'A' | 'B' | 'C' = startCode === 103 ? 'A' : startCode === 104 ? 'B' : 'C';
    const codes: number[] = [];
    let pos = s + 6;
    let foundStop = false;
    while (pos + 6 <= runs.length) {
      if (pos + 7 <= runs.length) {
        const stopKey = quantizeRunsToWidths(runs, pos, 7, 13);
        if (stopKey === '2331112') {
          foundStop = true;
          break;
        }
      }
      const key = quantizeRunsToWidths(runs, pos, 6, 11);
      const val = key !== null ? CODE128_MAP[key] : undefined;
      if (val === undefined || val >= 103) break;
      codes.push(val);
      pos += 6;
    }
    if (!foundStop || codes.length < 2) continue;

    // Verify mod-103 checksum (last code before stop is checksum)
    const checkVal = codes[codes.length - 1];
    const dataCodes = codes.slice(0, -1);
    let weightedSum = startCode;
    for (let i = 0; i < dataCodes.length; i++) {
      weightedSum += dataCodes[i] * (i + 1);
    }
    if (weightedSum % 103 !== checkVal) continue;

    let out = '';
    for (const c of dataCodes) {
      if (codeSet === 'C') {
        if (c <= 99) out += String(c).padStart(2, '0');
        else if (c === 100) codeSet = 'B';
        else if (c === 101) codeSet = 'A';
      } else if (codeSet === 'B') {
        if (c <= 95) out += String.fromCharCode(c + 32);
        else if (c === 99) codeSet = 'C';
        else if (c === 101) codeSet = 'A';
      } else {
        if (c <= 63) out += String.fromCharCode(c + 32);
        else if (c <= 95) out += String.fromCharCode(c - 64);
        else if (c === 99) codeSet = 'C';
        else if (c === 100) codeSet = 'B';
      }
    }
    if (out.length > 0) {
      return { value: out, format: 'CODE_128' };
    }
  }
  return null;
}

/** Decode a single binarized horizontal scanline (1 = dark bar, 0 = light space). */
export function decodeBarcodeScanline(bits: Uint8Array): DecodedBarcode | null {
  const tryDecode = (line: Uint8Array): DecodedBarcode | null => {
    const runs = extractRuns(line);
    if (runs.length < 25) return null;
    return (
      decodeEan13Runs(runs) ??
      decodeEan8Runs(runs) ??
      decodeCode128Runs(runs) ??
      decodeCode39Runs(runs)
    );
  };

  const forward = tryDecode(bits);
  if (forward) return forward;

  // Support upside-down barcodes
  const reversed = new Uint8Array(bits.length);
  for (let i = 0; i < bits.length; i++) reversed[i] = bits[bits.length - 1 - i];
  return tryDecode(reversed);
}

/** Convert one horizontal row of RGBA pixel data into a binary bar/space array using adaptive local threshold. */
function binarizeRow(data: Uint8ClampedArray, width: number, y: number): Uint8Array {
  const gray = new Uint8Array(width);
  const rowOffset = y * width * 4;
  let minLum = 255;
  let maxLum = 0;
  for (let x = 0; x < width; x++) {
    const p = rowOffset + x * 4;
    const lum = Math.round(data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114);
    gray[x] = lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }

  const bits = new Uint8Array(width);
  // Skip near-flat frames (low contrast)
  if (maxLum - minLum < 32) return bits;

  const globalMid = (minLum + maxLum) * 0.5;
  const halfWin = Math.max(12, Math.floor(width / 24));
  const prefix = new Uint32Array(width + 1);
  for (let x = 0; x < width; x++) prefix[x + 1] = prefix[x] + gray[x];

  for (let x = 0; x < width; x++) {
    const l = Math.max(0, x - halfWin);
    const r = Math.min(width, x + halfWin + 1);
    const localAvg = (prefix[r] - prefix[l]) / (r - l);
    const threshold = localAvg * 0.72 + globalMid * 0.28;
    bits[x] = gray[x] < threshold ? 1 : 0;
  }
  return bits;
}

/**
 * Sample multiple horizontal rows across an RGBA ImageData buffer and return
 * the first valid checksum-verified barcode found.
 */
export function decodeBarcodeFromImageData(
  imageData: { data: Uint8ClampedArray; width: number; height: number }
): DecodedBarcode | null {
  const { data, width, height } = imageData;
  if (width < 40 || height < 4) return null;

  // Favor the middle reticle band first, then fan outward
  const fractions = [0.5, 0.44, 0.56, 0.36, 0.64, 0.26, 0.74];
  for (const frac of fractions) {
    const y = Math.min(height - 1, Math.max(0, Math.floor(height * frac)));
    const bits = binarizeRow(data, width, y);
    const found = decodeBarcodeScanline(bits);
    if (found) return found;
  }
  return null;
}

/** Encode helpers exported purely for unit tests (round-trip verification). */
export function encodeEan13ForTest(digits13: string): Uint8Array {
  if (!/^\d{13}$/.test(digits13)) throw new Error('Expected 13 digits');
  const first = digits13[0];
  const revParity = Object.entries(EAN_FIRST_DIGIT).find(([, d]) => d === first)?.[0];
  if (!revParity) throw new Error('Invalid first digit');
  const inv = (tbl: Readonly<Record<string, string>>) =>
    Object.fromEntries(Object.entries(tbl).map(([k, v]) => [v, k]));
  const L = inv(EAN_L);
  const G = inv(EAN_G);
  const R = inv(EAN_R);
  let bits = '0000101';
  for (let i = 0; i < 6; i++) {
    const ch = digits13[1 + i];
    bits += revParity[i] === 'L' ? L[ch] : G[ch];
  }
  bits += '01010';
  for (let i = 0; i < 6; i++) {
    bits += R[digits13[7 + i]];
  }
  bits += '1010000';
  return Uint8Array.from(bits, (c) => (c === '1' ? 1 : 0));
}

export function encodeCode128BForTest(text: string): Uint8Array {
  const start = 104;
  const codes = [start];
  let sum = start;
  for (let i = 0; i < text.length; i++) {
    const v = text.charCodeAt(i) - 32;
    codes.push(v);
    sum += v * (i + 1);
  }
  codes.push(sum % 103);
  codes.push(106);
  let bits = '0000';
  for (const code of codes) {
    const w = CODE128_WIDTHS[code];
    for (let i = 0; i < w.length; i++) {
      bits += (i % 2 === 0 ? '1' : '0').repeat(Number(w[i]));
    }
  }
  bits += '0000';
  return Uint8Array.from(bits, (c) => (c === '1' ? 1 : 0));
}
