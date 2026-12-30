/**
 * Pure-TypeScript ISO 18004 QR Code detector & decoder fallback for Kosh POS.
 *
 * Used automatically in ScanModal when the browser lacks native `BarcodeDetector`
 * for QR codes (e.g. Safari/WebKit, Firefox, privacy browsers). Supports
 * Versions 1–10 (21x21 to 57x57 modules), Byte / Numeric / Alphanumeric modes,
 * BCH(15,5) format error-tolerance, and GF(256) Reed-Solomon error correction.
 */

export interface DecodedQrResult {
  value: string;
  version: number;
  ecLevel: 'L' | 'M' | 'Q' | 'H';
}

/* ─────────────────────────── GF(256) & Reed-Solomon ─────────────────────────── */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function gfInv(a: number): number {
  return GF_EXP[255 - (GF_LOG[a] ?? 0)] ?? 1;
}

function rsCorrectBlock(codewords: Uint8Array, ecCount: number): Uint8Array | null {
  const n = codewords.length;
  const syndromes = new Uint8Array(ecCount);
  let hasError = false;
  for (let i = 0; i < ecCount; i += 1) {
    let val = 0;
    const root = GF_EXP[i] ?? 1;
    for (let j = 0; j < n; j += 1) {
      val = gfMul(val, root) ^ (codewords[j] ?? 0);
    }
    syndromes[i] = val;
    if (val !== 0) hasError = true;
  }
  if (!hasError) return codewords;

  // Berlekamp-Massey for error locator polynomial Sigma
  let sigma = [1];
  let prev = [1];
  for (let k = 0; k < ecCount; k += 1) {
    let delta = syndromes[k] ?? 0;
    for (let j = 1; j < sigma.length; j += 1) {
      delta ^= gfMul(sigma[j] ?? 0, syndromes[k - j] ?? 0);
    }
    prev.unshift(0);
    if (delta !== 0) {
      if (prev.length > sigma.length) {
        const nextSigma = prev.map((c) => gfMul(c, delta));
        prev = sigma.map((c) => gfMul(c, gfInv(delta)));
        sigma = nextSigma;
      } else {
        while (sigma.length < prev.length) sigma.push(0);
      }
      for (let j = 0; j < prev.length; j += 1) {
        sigma[j] = (sigma[j] ?? 0) ^ gfMul(delta, prev[j] ?? 0);
      }
    }
  }

  const errCount = sigma.length - 1;
  if (errCount === 0 || errCount * 2 > ecCount) return null;

  // Chien search
  const errPos: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const xInv = GF_EXP[(255 - (n - 1 - i)) % 255] ?? 1;
    let evalSum = 0;
    let pow = 1;
    for (let j = 0; j < sigma.length; j += 1) {
      evalSum ^= gfMul(sigma[j] ?? 0, pow);
      pow = gfMul(pow, xInv);
    }
    if (evalSum === 0) errPos.push(i);
  }
  if (errPos.length !== errCount) return null;

  // Error evaluator Omega = (S * Sigma) mod x^ecCount
  const omega = new Uint8Array(ecCount);
  for (let i = 0; i < ecCount; i += 1) {
    let acc = 0;
    for (let j = 0; j <= i && j < sigma.length; j += 1) {
      acc ^= gfMul(syndromes[i - j] ?? 0, sigma[j] ?? 0);
    }
    omega[i] = acc;
  }

  const corrected = new Uint8Array(codewords);
  for (const pos of errPos) {
    const X = GF_EXP[(n - 1 - pos) % 255] ?? 1;
    const xInv = gfInv(X);
    let num = 0;
    let pow = 1;
    for (let i = 0; i < ecCount; i += 1) {
      num ^= gfMul(omega[i] ?? 0, pow);
      pow = gfMul(pow, xInv);
    }
    let den = 0;
    for (let j = 1; j < sigma.length; j += 2) {
      let xPow = 1;
      for (let p = 0; p < j - 1; p += 1) xPow = gfMul(xPow, xInv);
      den ^= gfMul(sigma[j] ?? 0, xPow);
    }
    if (den === 0) return null;
    const mag = gfMul(X, gfMul(num, gfInv(den)));
    corrected[pos] = (corrected[pos] ?? 0) ^ mag;
  }
  return corrected;
}

/* ─────────────────────────── ISO 18004 Spec Tables (V1–V10) ─────────────────────────── */

type EcLevelIdx = 0 | 1 | 2 | 3; // 0=M, 1=L, 2=H, 3=Q (QR format bits encoding)
const EC_NAMES: Readonly<Record<EcLevelIdx, 'L' | 'M' | 'Q' | 'H'>> = {
  0: 'M',
  1: 'L',
  2: 'H',
  3: 'Q',
};

// [blocks1, dataPerBlock1, ecPerBlock, blocks2, dataPerBlock2] indexed by version (1..10) & ecIdx (0=M,1=L,2=H,3=Q)
type BlockSpec = readonly [number, number, number, number, number];
const VERSION_EC_SPECS: Readonly<Record<number, Readonly<Record<EcLevelIdx, BlockSpec>>>> = {
  1: { 1: [1, 19, 7, 0, 0], 0: [1, 16, 10, 0, 0], 3: [1, 13, 13, 0, 0], 2: [1, 9, 17, 0, 0] },
  2: { 1: [1, 34, 10, 0, 0], 0: [1, 28, 16, 0, 0], 3: [1, 22, 22, 0, 0], 2: [1, 16, 28, 0, 0] },
  3: { 1: [1, 55, 15, 0, 0], 0: [1, 44, 26, 0, 0], 3: [2, 17, 18, 0, 0], 2: [2, 13, 22, 0, 0] },
  4: { 1: [1, 80, 20, 0, 0], 0: [2, 32, 18, 0, 0], 3: [2, 24, 26, 0, 0], 2: [4, 9, 16, 0, 0] },
  5: { 1: [1, 108, 26, 0, 0], 0: [2, 43, 24, 0, 0], 3: [2, 15, 18, 2, 16], 2: [2, 11, 22, 2, 12] },
  6: { 1: [2, 68, 18, 0, 0], 0: [4, 27, 16, 0, 0], 3: [4, 19, 24, 0, 0], 2: [4, 15, 28, 0, 0] },
  7: { 1: [2, 78, 20, 0, 0], 0: [4, 31, 18, 0, 0], 3: [2, 14, 18, 4, 15], 2: [4, 13, 26, 1, 14] },
  8: { 1: [2, 97, 24, 0, 0], 0: [2, 38, 22, 2, 39], 3: [4, 18, 22, 2, 19], 2: [4, 14, 26, 2, 15] },
  9: { 1: [2, 116, 30, 0, 0], 0: [3, 36, 22, 2, 37], 3: [4, 16, 20, 4, 17], 2: [4, 12, 24, 4, 13] },
  10: { 1: [2, 68, 18, 2, 69], 0: [4, 43, 26, 1, 44], 3: [6, 19, 24, 2, 20], 2: [6, 15, 28, 2, 16] },
};

const ALIGNMENT_CENTERS: Readonly<Record<number, readonly number[]>> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

// Format lookup table generated using BCH(15,5) + mask 0x5412
const FORMAT_DECODE_TABLE: ReadonlyArray<{ formatBits: number; ecIdx: EcLevelIdx; mask: number }> = (() => {
  const entries: Array<{ formatBits: number; ecIdx: EcLevelIdx; mask: number }> = [];
  for (let data = 0; data < 32; data += 1) {
    let rem = data << 10;
    for (let i = 14; i >= 10; i -= 1) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    const raw = ((data << 10) | rem) ^ 0x5412;
    const ecIdx = ((data >> 3) & 0x3) as EcLevelIdx;
    const mask = data & 0x7;
    entries.push({ formatBits: raw, ecIdx, mask });
  }
  return entries;
})();

function popCount(n: number): number {
  let c = 0;
  let x = n;
  while (x !== 0) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

function decodeFormatInfo(raw15: number): { ecIdx: EcLevelIdx; mask: number } | null {
  let bestDist = 4;
  let best: { ecIdx: EcLevelIdx; mask: number } | null = null;
  for (const entry of FORMAT_DECODE_TABLE) {
    const dist = popCount(raw15 ^ entry.formatBits);
    if (dist < bestDist) {
      bestDist = dist;
      best = { ecIdx: entry.ecIdx, mask: entry.mask };
      if (dist === 0) break;
    }
  }
  return best;
}

function isMaskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function buildFunctionMask(version: number, size: number): Uint8Array {
  const fn = new Uint8Array(size * size);
  const markRect = (r0: number, c0: number, h: number, w: number) => {
    for (let r = r0; r < r0 + h; r += 1) {
      for (let c = c0; c < c0 + w; c += 1) {
        if (r >= 0 && r < size && c >= 0 && c < size) fn[r * size + c] = 1;
      }
    }
  };
  // Finders + separators + format strips
  markRect(0, 0, 9, 9);
  markRect(0, size - 8, 9, 8);
  markRect(size - 8, 0, 8, 9);
  // Timing strips
  for (let i = 0; i < size; i += 1) {
    fn[6 * size + i] = 1;
    fn[i * size + 6] = 1;
  }
  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version] ?? [];
  for (const cr of centers) {
    for (const cc of centers) {
      if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 8) || (cr >= size - 8 && cc <= 8)) {
        continue;
      }
      markRect(cr - 2, cc - 2, 5, 5);
    }
  }
  // Version blocks for v >= 7
  if (version >= 7) {
    markRect(0, size - 11, 6, 3);
    markRect(size - 11, 0, 3, 6);
  }
  return fn;
}

class BitReader {
  private bitPos = 0;
  constructor(private readonly data: Uint8Array) {}
  get remainingBits(): number {
    return this.data.length * 8 - this.bitPos;
  }
  readBits(count: number): number | null {
    if (this.bitPos + count > this.data.length * 8) return null;
    let val = 0;
    for (let i = 0; i < count; i += 1) {
      const byteIdx = (this.bitPos + i) >> 3;
      const bitIdx = 7 - ((this.bitPos + i) & 7);
      const bit = ((this.data[byteIdx] ?? 0) >> bitIdx) & 1;
      val = (val << 1) | bit;
    }
    this.bitPos += count;
    return val;
  }
}

const ALPHANUMERIC_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

function decodeDataPayload(data: Uint8Array, version: number): string | null {
  const reader = new BitReader(data);
  const bytes: number[] = [];

  while (reader.remainingBits >= 4) {
    const mode = reader.readBits(4);
    if (mode === null || mode === 0) break;

    if (mode === 1) {
      // Numeric mode
      const countBits = version <= 9 ? 10 : 12;
      const count = reader.readBits(countBits);
      if (count === null) return null;
      let rem = count;
      while (rem >= 3) {
        const g = reader.readBits(10);
        if (g === null || g > 999) return null;
        const s = String(g).padStart(3, '0');
        bytes.push(s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2));
        rem -= 3;
      }
      if (rem === 2) {
        const g = reader.readBits(7);
        if (g === null || g > 99) return null;
        const s = String(g).padStart(2, '0');
        bytes.push(s.charCodeAt(0), s.charCodeAt(1));
      } else if (rem === 1) {
        const g = reader.readBits(4);
        if (g === null || g > 9) return null;
        bytes.push(48 + g);
      }
    } else if (mode === 2) {
      // Alphanumeric mode
      const countBits = version <= 9 ? 9 : 11;
      const count = reader.readBits(countBits);
      if (count === null) return null;
      let rem = count;
      while (rem >= 2) {
        const g = reader.readBits(11);
        if (g === null || g >= 45 * 45) return null;
        const c1 = ALPHANUMERIC_CHARS[Math.floor(g / 45)];
        const c2 = ALPHANUMERIC_CHARS[g % 45];
        if (!c1 || !c2) return null;
        bytes.push(c1.charCodeAt(0), c2.charCodeAt(0));
        rem -= 2;
      }
      if (rem === 1) {
        const g = reader.readBits(6);
        const c1 = g !== null ? ALPHANUMERIC_CHARS[g] : undefined;
        if (!c1) return null;
        bytes.push(c1.charCodeAt(0));
      }
    } else if (mode === 4) {
      // Byte mode (UTF-8 / Latin-1)
      const countBits = version <= 9 ? 8 : 16;
      const count = reader.readBits(countBits);
      if (count === null) return null;
      for (let i = 0; i < count; i += 1) {
        const b = reader.readBits(8);
        if (b === null) return null;
        bytes.push(b);
      }
    } else if (mode === 7) {
      // ECI assignment: skip 8-bit indicator and continue
      if (reader.readBits(8) === null) return null;
    } else {
      return null;
    }
  }

  if (bytes.length === 0) return null;
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

export function decodeQrMatrix(modules: Uint8Array, size: number): DecodedQrResult | null {
  if (size < 21 || (size - 17) % 4 !== 0) return null;
  const version = (size - 17) / 4;
  const specsForVersion = VERSION_EC_SPECS[version];
  if (!specsForVersion) return null;

  const at = (r: number, c: number) => (modules[r * size + c] ?? 0) !== 0;

  // Read top-left 15 format bits (MSB index 14 at (8,0) .. LSB index 0 at (0,8))
  const coords1: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmt1 = 0;
  for (const [r, c] of coords1) {
    fmt1 = (fmt1 << 1) | (at(r, c) ? 1 : 0);
  }
  const coords2: Array<[number, number]> = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
  ];
  let fmt2 = 0;
  for (const [r, c] of coords2) {
    fmt2 = (fmt2 << 1) | (at(r, c) ? 1 : 0);
  }

  const fmt = decodeFormatInfo(fmt1) ?? decodeFormatInfo(fmt2);
  if (!fmt) return null;

  const spec = specsForVersion[fmt.ecIdx];
  const fnMask = buildFunctionMask(version, size);

  // Extract unmasked codewords following zig-zag scan
  const totalCodewords =
    spec[0] * (spec[1] + spec[2]) + spec[3] * (spec[4] + (spec[3] > 0 ? spec[2] : 0));
  const rawCodewords = new Uint8Array(totalCodewords);
  let byteIdx = 0;
  let bitAcc = 0;
  let bitCount = 0;
  let dirUp = true;

  for (let colRight = size - 1; colRight > 0; colRight -= 2) {
    if (colRight === 6) colRight -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = dirUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = colRight - dc;
        if (fnMask[r * size + c] === 1) continue;
        const dark = at(r, c) !== isMaskBit(fmt.mask, r, c);
        bitAcc = (bitAcc << 1) | (dark ? 1 : 0);
        bitCount += 1;
        if (bitCount === 8) {
          if (byteIdx < totalCodewords) {
            rawCodewords[byteIdx] = bitAcc;
            byteIdx += 1;
          }
          bitAcc = 0;
          bitCount = 0;
        }
      }
    }
    dirUp = !dirUp;
  }

  // De-interleave blocks, run Reed-Solomon, concatenate data bytes
  const [b1, d1, ecLen, b2, d2] = spec;
  const totalBlocks = b1 + b2;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let i = 0; i < totalBlocks; i += 1) {
    dataBlocks.push(new Uint8Array(i < b1 ? d1 : d2));
    ecBlocks.push(new Uint8Array(ecLen));
  }

  let rawCursor = 0;
  const maxDataLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      const blk = dataBlocks[b];
      if (blk && i < blk.length) {
        blk[i] = rawCodewords[rawCursor] ?? 0;
        rawCursor += 1;
      }
    }
  }
  for (let i = 0; i < ecLen; i += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      const ecBlk = ecBlocks[b];
      if (ecBlk) {
        ecBlk[i] = rawCodewords[rawCursor] ?? 0;
        rawCursor += 1;
      }
    }
  }

  const allData: number[] = [];
  for (let b = 0; b < totalBlocks; b += 1) {
    const dBlk = dataBlocks[b];
    const eBlk = ecBlocks[b];
    if (!dBlk || !eBlk) return null;
    const combined = new Uint8Array(dBlk.length + eBlk.length);
    combined.set(dBlk, 0);
    combined.set(eBlk, dBlk.length);
    const corrected = rsCorrectBlock(combined, ecLen);
    if (!corrected) return null;
    for (let i = 0; i < dBlk.length; i += 1) {
      allData.push(corrected[i] ?? 0);
    }
  }

  const decodedText = decodeDataPayload(new Uint8Array(allData), version);
  if (!decodedText) return null;

  return {
    value: decodedText,
    version,
    ecLevel: EC_NAMES[fmt.ecIdx],
  };
}

/* ─────────────────────────── ImageData Finder & Grid Sampler ─────────────────────────── */

interface FinderCenter {
  cx: number;
  cy: number;
  modulePx: number;
}

function findFinderCentersInBinary(bits: Uint8Array, width: number, height: number): FinderCenter[] {
  const rawCenters: FinderCenter[] = [];

  for (let y = 2; y < height - 2; y += 2) {
    const rowOff = y * width;
    const runs: Array<{ val: number; start: number; len: number }> = [];
    let cur = bits[rowOff] ?? 0;
    let start = 0;
    for (let x = 1; x < width; x += 1) {
      const v = bits[rowOff + x] ?? 0;
      if (v !== cur) {
        runs.push({ val: cur, start, len: x - start });
        cur = v;
        start = x;
      }
    }
    runs.push({ val: cur, start, len: width - start });

    for (let i = 0; i <= runs.length - 5; i += 1) {
      const r0 = runs[i];
      const r1 = runs[i + 1];
      const r2 = runs[i + 2];
      const r3 = runs[i + 3];
      const r4 = runs[i + 4];
      if (!r0 || !r1 || !r2 || !r3 || !r4) continue;
      if (r0.val !== 1 || r1.val !== 0 || r2.val !== 1 || r3.val !== 0 || r4.val !== 1) continue;
      const total = r0.len + r1.len + r2.len + r3.len + r4.len;
      if (total < 14) continue;
      const mod = total / 7;
      const tol = mod * 0.55;
      if (
        Math.abs(r0.len - mod) <= tol &&
        Math.abs(r1.len - mod) <= tol &&
        Math.abs(r2.len - 3 * mod) <= tol * 2.2 &&
        Math.abs(r3.len - mod) <= tol &&
        Math.abs(r4.len - mod) <= tol
      ) {
        const cx = r2.start + r2.len / 2;
        const ix = Math.round(cx);
        // Verify vertical 1:1:3:1:1 ratio around (ix, y)
        let uStart = y;
        while (uStart > 0 && bits[(uStart - 1) * width + ix] === 1) uStart -= 1;
        let dEnd = y;
        while (dEnd + 1 < height && bits[(dEnd + 1) * width + ix] === 1) dEnd += 1;
        const centerVert = dEnd - uStart + 1;
        if (Math.abs(centerVert - 3 * mod) <= mod * 2.2) {
          rawCenters.push({ cx, cy: (uStart + dEnd) / 2, modulePx: mod });
        }
      }
    }
  }

  // Cluster nearby detections
  const clusters: Array<{ sumX: number; sumY: number; sumMod: number; count: number }> = [];
  for (const pt of rawCenters) {
    const existing = clusters.find(
      (c) => Math.hypot(c.sumX / c.count - pt.cx, c.sumY / c.count - pt.cy) < pt.modulePx * 3.5
    );
    if (existing) {
      existing.sumX += pt.cx;
      existing.sumY += pt.cy;
      existing.sumMod += pt.modulePx;
      existing.count += 1;
    } else {
      clusters.push({ sumX: pt.cx, sumY: pt.cy, sumMod: pt.modulePx, count: 1 });
    }
  }

  return clusters
    .filter((c) => c.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((c) => ({
      cx: c.sumX / c.count,
      cy: c.sumY / c.count,
      modulePx: c.sumMod / c.count,
    }));
}

function tryDecodeFromFinderTriplet(
  bits: Uint8Array,
  width: number,
  height: number,
  cA: FinderCenter,
  cB: FinderCenter,
  cC: FinderCenter
): DecodedQrResult | null {
  // Identify topLeft (corner of right triangle) vs topRight & bottomLeft
  const dAB = Math.hypot(cA.cx - cB.cx, cA.cy - cB.cy);
  const dBC = Math.hypot(cB.cx - cC.cx, cB.cy - cC.cy);
  const dCA = Math.hypot(cC.cx - cA.cx, cC.cy - cA.cy);

  let topLeft = cA;
  let other1 = cB;
  let other2 = cC;
  if (dBC >= dAB && dBC >= dCA) {
    topLeft = cA;
    other1 = cB;
    other2 = cC;
  } else if (dCA >= dAB && dCA >= dBC) {
    topLeft = cB;
    other1 = cA;
    other2 = cC;
  } else {
    topLeft = cC;
    other1 = cA;
    other2 = cB;
  }

  // Order topRight and bottomLeft using 2D cross product so topLeft -> topRight x topLeft -> bottomLeft > 0
  const v1x = other1.cx - topLeft.cx;
  const v1y = other1.cy - topLeft.cy;
  const v2x = other2.cx - topLeft.cx;
  const v2y = other2.cy - topLeft.cy;
  const cross = v1x * v2y - v1y * v2x;
  const topRight = cross > 0 ? other1 : other2;
  const bottomLeft = cross > 0 ? other2 : other1;

  const avgMod = (topLeft.modulePx + topRight.modulePx + bottomLeft.modulePx) / 3;
  const spanX = Math.hypot(topRight.cx - topLeft.cx, topRight.cy - topLeft.cy);
  const spanY = Math.hypot(bottomLeft.cx - topLeft.cx, bottomLeft.cy - topLeft.cy);
  const rawDim = Math.round(((spanX + spanY) / (2 * avgMod)) + 7);
  const snappedSize = Math.max(21, Math.min(57, Math.round((rawDim - 17) / 4) * 4 + 17));

  for (const candidateSize of [snappedSize, snappedSize - 4, snappedSize + 4]) {
    if (candidateSize < 21 || candidateSize > 57) continue;
    const modSpan = candidateSize - 7;
    const ux = (topRight.cx - topLeft.cx) / modSpan;
    const uy = (topRight.cy - topLeft.cy) / modSpan;
    const vx = (bottomLeft.cx - topLeft.cx) / modSpan;
    const vy = (bottomLeft.cy - topLeft.cy) / modSpan;

    // Origin at module (0, 0) center: finder center is at module (3.5, 3.5) -> offset -3.0 from (3.5,3.5) center
    const originX = topLeft.cx - 3.0 * ux - 3.0 * vx;
    const originY = topLeft.cy - 3.0 * uy - 3.0 * vy;

    const modules = new Uint8Array(candidateSize * candidateSize);
    let inBounds = true;
    for (let r = 0; r < candidateSize && inBounds; r += 1) {
      for (let c = 0; c < candidateSize; c += 1) {
        const px = Math.round(originX + c * ux + r * vx);
        const py = Math.round(originY + c * uy + r * vy);
        if (px < 0 || px >= width || py < 0 || py >= height) {
          inBounds = false;
          break;
        }
        modules[r * candidateSize + c] = bits[py * width + px] ?? 0;
      }
    }
    if (!inBounds) continue;
    const decoded = decodeQrMatrix(modules, candidateSize);
    if (decoded) return decoded;
  }
  return null;
}

/**
 * Decodes a QR code directly from a browser/canvas RGBA `ImageData` buffer.
 */
export function decodeQrFromImageData(
  imageData: { data: Uint8ClampedArray; width: number; height: number }
): DecodedQrResult | null {
  const { data, width, height } = imageData;
  if (width < 40 || height < 40) return null;

  const gray = new Uint8Array(width * height);
  let minLum = 255;
  let maxLum = 0;
  for (let i = 0; i < width * height; i += 1) {
    const p = i * 4;
    const lum = Math.round((data[p] ?? 255) * 0.299 + (data[p + 1] ?? 255) * 0.587 + (data[p + 2] ?? 255) * 0.114);
    gray[i] = lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }
  if (maxLum - minLum < 30) return null;

  const threshold = (minLum + maxLum) * 0.52;
  const bits = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i += 1) {
    bits[i] = (gray[i] ?? 255) < threshold ? 1 : 0;
  }

  const centers = findFinderCentersInBinary(bits, width, height);
  if (centers.length < 3) return null;

  for (let i = 0; i < centers.length - 2; i += 1) {
    for (let j = i + 1; j < centers.length - 1; j += 1) {
      for (let k = j + 1; k < centers.length; k += 1) {
        const a = centers[i];
        const b = centers[j];
        const c = centers[k];
        if (!a || !b || !c) continue;
        const decoded = tryDecodeFromFinderTriplet(bits, width, height, a, b, c);
        if (decoded) return decoded;
      }
    }
  }
  return null;
}
