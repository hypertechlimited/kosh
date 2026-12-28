import { fromDevanagariDigits } from './bikramSambat';

export type OcrMode = 'PRODUCT' | 'VEHICLE' | 'GENERAL';

export interface ParsedProductOcr {
  barcode?: string;
  sku?: string;
  name?: string;
  mrp?: number;
  hsCode?: string;
  batchNo?: string;
  expiryDate?: string;
  rawText: string;
}

export interface ParsedVehicleOcr {
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  driverLicenseNo?: string;
  rawText: string;
}

export interface OcrScanResult {
  mode: OcrMode;
  rawText: string;
  confidence: number;
  product?: ParsedProductOcr;
  vehicle?: ParsedVehicleOcr;
}

const NEPAL_PLATE_PATTERNS: RegExp[] = [
  // Provincial embossed/new format: BA 01-024 CHA 1234, PR 3-01-023 CHA 9876, Bagmati 01 025 Cha 1234
  /\b(?:BA|BAGMATI|PR|PROVINCE|GANDAKI|LUMBINI|KOSHI|MADHESH|KARNALI|SUDURPASHCHIM)\s*[0-9]{1,2}\s*[-/\s]?\s*[0-9]{1,3}\s*[-/\s]?\s*(?:CHA|KHA|KA|GA|PA|JHA|YA|HA|MA|TA|NA|BHA|SA|DA|RA|LA|WA)\s*[-/\s]?\s*[0-9]{3,4}\b/i,
  // Classic zonal format: BA 1 KHA 1234, NA 6 KHA 4567, GA 2 CHA 8899, LU 1 KHA 2244, KO 1 CHA 4455
  /\b(?:BA|NA|GA|LU|KO|ME|SA|JA|DHA|BHE|RA|SE|MA|KA|PA|GHA|CHA)\s*[-/\s]?\s*[0-9]{1,2}\s*[-/\s]?\s*(?:KHA|CHA|KA|GA|PA|JHA|YA|HA|TA|NA|BHA|SA|DA|MA|LA|RA|WA)\s*[-/\s]?\s*[0-9]{2,4}\b/i,
  // Generic uppercase plate fallback: 2 letters + 1-2 digits + 1-3 letters + 3-4 digits
  /\b[A-Z]{2}\s*[0-9]{1,2}\s*[A-Z]{1,3}\s*[0-9]{3,4}\b/,
];

function normalizeOcrLines(rawText: string): string[] {
  return fromDevanagariDigits(rawText)
    .split(/\r?\n/)
    .map((line) => line.replace(/[|]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2);
}

/**
 * Extracts structured product fields (barcode, SKU, name, MRP, HS code, batch, expiry)
 * from raw in-browser OCR text. Pure TypeScript, zero network dependency.
 */
export function parseProductLabelText(rawText: string): ParsedProductOcr {
  const normalized = fromDevanagariDigits(rawText);
  const lines = normalizeOcrLines(rawText);
  const result: ParsedProductOcr = { rawText };

  // EAN-13 / EAN-8 / UPC-A / numeric barcode (8 to 14 digits)
  const barcodeLabelMatch = normalized.match(
    /(?:BAR\s*CODE|EAN|UPC|GTIN)\s*[:#-]?\s*([0-9]{8,14})/i
  );
  if (barcodeLabelMatch) {
    result.barcode = barcodeLabelMatch[1];
  } else {
    const standaloneDigits = normalized.match(/(?:^|\s)([0-9]{12,14}|[0-9]{8})(?:\s|$)/);
    if (standaloneDigits) {
      result.barcode = standaloneDigits[1];
    }
  }

  // SKU / Item Code / Part No
  const skuMatch = normalized.match(
    /(?:SKU|ITEM\s*CODE|PART\s*NO|MODEL|CODE)\s*[:#-]?\s*([A-Z0-9][A-Z0-9._/-]{2,20})/i
  );
  if (skuMatch) {
    result.sku = skuMatch[1].toUpperCase();
  }

  // HS Code (4 to 10 digits)
  const hsMatch = normalized.match(
    /(?:HSN|HS\s*CODE|HS)\s*[:#-]?\s*([0-9]{4}(?:\.[0-9]{2}){0,3}|[0-9]{4,10})/i
  );
  if (hsMatch) {
    result.hsCode = hsMatch[1];
  }

  // MRP / Price / Rate (handles NPR, Rs., रु, ₹)
  const mrpMatch = normalized.match(
    /(?:M\.?R\.?P\.?|MAX\.?\s*RETAIL\s*PRICE|PRICE|RATE|NPR|RS\.?)\s*[:=-]?\s*(?:NPR|RS\.?|₹)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i
  );
  if (mrpMatch) {
    const parsed = Number(mrpMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 10_000_000) {
      result.mrp = parsed;
    }
  }

  // Batch / Lot number
  const batchMatch = normalized.match(
    /(?:BATCH(?:\s*NO\.?)?|B\.?\s*NO\.?|LOT(?:\s*NO\.?)?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/_-]{1,18})/i
  );
  if (batchMatch) {
    result.batchNo = batchMatch[1].toUpperCase();
  }

  // Expiry Date (supports YYYY-MM-DD, DD/MM/YYYY, MM/YYYY, MM-YY)
  const expMatch = normalized.match(
    /(?:EXP(?:IRY)?(?:\s*DATE)?|BEST\s*BEFORE|USE\s*BY)\s*[:#-]?\s*([0-9]{4}[-/][0-9]{1,2}(?:[-/][0-9]{1,2})?|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4}|[0-9]{1,2}[-/][0-9]{2,4})/i
  );
  if (expMatch) {
    result.expiryDate = expMatch[1];
  }

  // Candidate product name: first clean alpha-bearing line not dominated by metadata prefixes
  const metadataPrefixRe =
    /^(?:MRP|M\.R\.P|PRICE|RATE|NPR|RS\.?|BATCH|B\.NO|LOT|EXP|MFG|PKD|HSN|HS\s*CODE|SKU|EAN|UPC|BARCODE|NET\s*WT|WEIGHT|MADE\s*IN|PACKED|QTY|CODE)\b/i;
  const candidateName = lines.find((line) => {
    if (metadataPrefixRe.test(line)) return false;
    const letters = (line.match(/[A-Za-z]/g) ?? []).length;
    return letters >= 3 && line.length >= 3 && line.length <= 72;
  });
  if (candidateName) {
    result.name = candidateName.replace(/^[-:.,;\s]+|[-:.,;\s]+$/g, '');
  }

  return result;
}

/**
 * Extracts Nepal / regional vehicle registration plate and optional driver contact hints
 * from OCR text (e.g., gate photo or weighbridge slip).
 */
export function parseVehiclePlateText(rawText: string): ParsedVehicleOcr {
  const normalized = fromDevanagariDigits(rawText).toUpperCase();
  const result: ParsedVehicleOcr = { rawText };

  for (const pattern of NEPAL_PLATE_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      result.vehicleNo = match[0].replace(/\s+/g, ' ').trim();
      break;
    }
  }

  const phoneMatch = normalized.match(/(?:\+?977[-\s]?)?(9[678][0-9]{8})/);
  if (phoneMatch) {
    result.driverPhone = phoneMatch[1];
  }

  const licenseMatch = normalized.match(
    /(?:LICENSE|LIC\.?|DL)\s*(?:NO\.?)?\s*[:#-]?\s*([0-9]{2}[-/][0-9]{2}[-/][0-9]{5,10}|[A-Z0-9-]{6,18})/i
  );
  if (licenseMatch) {
    result.driverLicenseNo = licenseMatch[1];
  }

  const driverMatch = rawText.match(
    /(?:DRIVER|OPERATOR)(?:[ \t]+NAME)?[ \t]*[:#-]?[ \t]*([A-Za-z][A-Za-z .]{2,36})/i
  );
  if (driverMatch) {
    result.driverName = driverMatch[1].replace(/[ \t]+/g, ' ').trim();
  }

  return result;
}

/**
 * Downscales and boosts grayscale contrast on a canvas for sharper offline OCR
 * without sending any pixels outside the browser.
 */
export function preprocessImageForOcr(
  source: HTMLCanvasElement | HTMLVideoElement | ImageBitmap,
  maxDimension = 1280
): HTMLCanvasElement {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source.height;

  const scale = Math.min(1, maxDimension / Math.max(1, srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(source, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // Grayscale luminance + mild contrast stretch for printed labels & number plates
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const contrasted = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.28 + 128)));
    data[i] = contrasted;
    data[i + 1] = contrasted;
    data[i + 2] = contrasted;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * Runs lazy-loaded Tesseract.js OCR strictly in-browser (no cloud vision APIs).
 * Returns parsed product or vehicle fields alongside raw recognized text.
 */
export async function recognizeImageTextOffline(
  source: HTMLCanvasElement | HTMLVideoElement | ImageBitmap,
  mode: OcrMode,
  onProgress?: (pct: number) => void
): Promise<OcrScanResult> {
  const processedCanvas = preprocessImageForOcr(source);
  const tesseractMod = await import('tesseract.js');
  const createWorker = tesseractMod.createWorker;

  const worker = await createWorker('eng', 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (onProgress && m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const res = await worker.recognize(processedCanvas);
    const rawText = (res.data?.text ?? '').trim();
    const confidence = typeof res.data?.confidence === 'number' ? Math.round(res.data.confidence) : 0;

    return {
      mode,
      rawText,
      confidence,
      product: mode === 'PRODUCT' || mode === 'GENERAL' ? parseProductLabelText(rawText) : undefined,
      vehicle: mode === 'VEHICLE' || mode === 'GENERAL' ? parseVehiclePlateText(rawText) : undefined,
    };
  } finally {
    await worker.terminate().catch(() => {});
  }
}
