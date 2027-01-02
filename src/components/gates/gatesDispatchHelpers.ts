import { getTodayAdIso } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type {
  ChallanLine,
  DeliveryChallan,
  GatePass,
  InventoryItem,
  KoshLedgerState,
  Language,
} from '../../core/types';

export function parseOptionalPositiveNumber(
  raw: string,
  labelEn: string,
  labelNe: string,
  language: Language
): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = parseStrictAmount(trimmed, {
    allowZero: labelEn === 'tare weight',
    maxDecimals: 3,
  });
  if (!parsed.ok) {
    throw new Error(tx(language, `Enter a valid ${labelEn}.`, `मान्य ${labelNe} प्रविष्ट गर्नुहोस्।`));
  }
  return parsed.value;
}

export function resolveGatePassLines(
  language: Language,
  selectedChallan: DeliveryChallan | undefined,
  itemDesc: string,
  itemQty: string,
  itemUnit: string
): { ok: true; lines: Array<Omit<ChallanLine, 'id'>> } | { ok: false; error: string } {
  const parsedQty = parseStrictAmount(itemQty, { allowZero: false, maxDecimals: 3 });
  if (!selectedChallan && !parsedQty.ok) {
    return {
      ok: false,
      error: tx(language, 'Enter a valid positive quantity.', 'मान्य धनात्मक परिमाण प्रविष्ट गर्नुहोस्।'),
    };
  }
  if (selectedChallan) {
    return {
      ok: true,
      lines: selectedChallan.lines.map((l) => ({
        itemId: l.itemId,
        itemCode: l.itemCode,
        hsCode: l.hsCode,
        description: l.description,
        unit: l.unit,
        quantity: l.quantity,
        batchNo: l.batchNo,
        estimatedValue: l.estimatedValue,
      })),
    };
  }
  return {
    ok: true,
    lines: [
      {
        itemCode: 'GP-ITEM',
        description: itemDesc.trim() || 'Dispatched Goods',
        unit: itemUnit.trim() || 'Pcs',
        quantity: parsedQty.ok ? parsedQty.value : 1,
      },
    ],
  };
}

export function validateChallanQtyAndValue(
  language: Language,
  itemQty: string,
  itemValue: string
): { ok: true; qty: number; val: number } | { ok: false; error: string } {
  const qty = Number(itemQty.trim());
  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      ok: false,
      error: tx(language, 'Enter a valid positive quantity.', 'मान्य धनात्मक परिमाण प्रविष्ट गर्नुहोस्।'),
    };
  }
  const rawVal = itemValue.trim();
  const val = rawVal === '' ? 0 : Number(rawVal);
  if (!Number.isFinite(val) || val < 0) {
    return {
      ok: false,
      error: tx(language, 'Enter a valid non-negative estimated value.', 'मान्य अनुमानित मूल्य प्रविष्ट गर्नुहोस्।'),
    };
  }
  return { ok: true, qty, val };
}

export function buildChallanLineDraft(
  language: Language,
  inventory: InventoryItem[],
  itemId: string,
  itemDesc: string,
  itemQty: string,
  itemUnit: string,
  itemValue: string,
  existingCount: number
): { ok: true; line: Omit<ChallanLine, 'id'> | null } | { ok: false; error: string } {
  const v = validateChallanQtyAndValue(language, itemQty, itemValue);
  if (!v.ok) return v;
  const sku = inventory.find((i) => i.id === itemId);
  const desc = sku?.name || itemDesc.trim();
  if (!desc) return { ok: true, line: null };
  return {
    ok: true,
    line: {
      itemId: sku?.id,
      itemCode: sku?.sku || `ITEM-${existingCount + 1}`,
      hsCode: sku?.hsCode,
      description: desc,
      unit: sku?.unit || itemUnit.trim() || 'Pcs',
      quantity: v.qty,
      estimatedValue: v.val > 0 ? v.val : sku ? sku.sellingPrice * v.qty : 0,
    },
  };
}

export function findGatePassByCode(gatePasses: GatePass[], raw: string): GatePass | undefined {
  const code = raw.trim().toUpperCase();
  return gatePasses.find(
    (gp) => gp.gatePassNo.toUpperCase() === code || gp.id.toUpperCase() === code
  );
}

export function getActiveDate(state: KoshLedgerState): string {
  return state.company.activeDateAd || getTodayAdIso();
}
