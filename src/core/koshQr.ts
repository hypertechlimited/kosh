export interface KoshQrItemHint {
  name: string;
  sku?: string;
  qty: number;
  unit?: string;
  rate: number;
  isVatExempt?: boolean;
}

export interface KoshQrPayload {
  v: 1;
  pan: string;
  seller: string;
  bill: string;
  dateAd: string;
  taxable: number;
  vat: number;
  total: number;
  item?: KoshQrItemHint;
}

const PREFIX = 'KOSH-QR-V1';
const DATE_AD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function enc(value: string): string {
  return encodeURIComponent(value);
}

function dec(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function buildKoshQrPayload(input: KoshQrPayload): string {
  const parts = [
    PREFIX,
    `P=${enc(input.pan)}`,
    `S=${enc(input.seller)}`,
    `B=${enc(input.bill)}`,
    `D=${input.dateAd}`,
    `T=${input.taxable.toFixed(2)}`,
    `V=${input.vat.toFixed(2)}`,
    `G=${input.total.toFixed(2)}`,
  ];
  if (input.item) {
    parts.push(
      `I=${enc(input.item.name)}|${enc(input.item.sku ?? '')}|${input.item.qty}|${enc(
        input.item.unit ?? ''
      )}|${input.item.rate.toFixed(2)}|${input.item.isVatExempt ? 'E' : 'T'}`
    );
  }
  return parts.join(';');
}

export function parseKoshQrPayload(raw: string): KoshQrPayload | null {
  if (!raw || !raw.startsWith(`${PREFIX};`)) return null;

  let pan = '';
  let seller = '';
  let bill = '';
  let dateAd = '';
  let taxable = NaN;
  let vat = NaN;
  let total = NaN;
  let item: KoshQrItemHint | undefined;

  for (const field of raw.split(';').slice(1)) {
    const eq = field.indexOf('=');
    if (eq < 0) continue;
    const key = field.slice(0, eq);
    const value = field.slice(eq + 1);
    switch (key) {
      case 'P':
        pan = dec(value);
        break;
      case 'S':
        seller = dec(value);
        break;
      case 'B':
        bill = dec(value);
        break;
      case 'D':
        dateAd = value;
        break;
      case 'T':
        taxable = Number(value);
        break;
      case 'V':
        vat = Number(value);
        break;
      case 'G':
        total = Number(value);
        break;
      case 'I': {
        const seg = value.split('|');
        const qty = Number(seg[2]);
        const rate = Number(seg[4]);
        if (seg.length >= 6 && Number.isFinite(qty) && qty > 0 && Number.isFinite(rate)) {
          item = {
            name: dec(seg[0]),
            sku: dec(seg[1]) || undefined,
            qty,
            unit: dec(seg[3]) || undefined,
            rate,
            isVatExempt: seg[5] === 'E',
          };
        }
        break;
      }
    }
  }

  if (!bill.trim() || !DATE_AD_PATTERN.test(dateAd) || !Number.isFinite(total) || total <= 0) {
    return null;
  }

  return {
    v: 1,
    pan,
    seller,
    bill,
    dateAd,
    taxable: Number.isFinite(taxable) ? taxable : 0,
    vat: Number.isFinite(vat) ? vat : 0,
    total,
    item,
  };
}
