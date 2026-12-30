import type { PosHotkeyAction, PosHotkeyConfig } from './types';

export interface PosHotkeyMeta {
  action: PosHotkeyAction;
  labelEn: string;
  labelNe: string;
  shortEn: string;
  shortNe: string;
}

export const POS_HOTKEY_META: PosHotkeyMeta[] = [
  {
    action: 'focusLookup',
    labelEn: 'Focus Item Lookup / Barcode',
    labelNe: 'सामान खोज / बारकोड फोकस',
    shortEn: 'Lookup',
    shortNe: 'खोज',
  },
  {
    action: 'qtyIncrement',
    labelEn: 'Active Line Qty +1',
    labelNe: 'परिमाण +१',
    shortEn: 'Qty +',
    shortNe: 'परिमाण +',
  },
  {
    action: 'qtyDecrement',
    labelEn: 'Active Line Qty -1',
    labelNe: 'परिमाण -१',
    shortEn: 'Qty -',
    shortNe: 'परिमाण -',
  },
  {
    action: 'tenderCash',
    labelEn: 'Select Cash Tender',
    labelNe: 'नगद भुक्तानी छान्नुहोस्',
    shortEn: 'Cash',
    shortNe: 'नगद',
  },
  {
    action: 'tenderBankQr',
    labelEn: 'Select QR / Bank Tender',
    labelNe: 'QR / बैंक छान्नुहोस्',
    shortEn: 'QR/Bank',
    shortNe: 'QR/बैंक',
  },
  {
    action: 'tenderUdharo',
    labelEn: 'Select Udharo Credit',
    labelNe: 'उधारो छान्नुहोस्',
    shortEn: 'Udharo',
    shortNe: 'उधारो',
  },
  {
    action: 'tenderSplit',
    labelEn: 'Select Split Tender',
    labelNe: 'मिश्रित भुक्तानी छान्नुहोस्',
    shortEn: 'Split',
    shortNe: 'मिश्रित',
  },
  {
    action: 'completeBill',
    labelEn: 'Complete POS Bill',
    labelNe: 'POS बिल पूरा गर्नुहोस्',
    shortEn: 'Post Bill',
    shortNe: 'बिल जारी',
  },
  {
    action: 'parkCart',
    labelEn: 'Park / Hold Current Cart',
    labelNe: 'हालको कार्ट होल्ड गर्नुहोस्',
    shortEn: 'Park',
    shortNe: 'होल्ड',
  },
];

export const DEFAULT_POS_HOTKEYS: PosHotkeyConfig = {
  focusLookup: 'F2',
  qtyIncrement: '+',
  qtyDecrement: '-',
  tenderCash: 'Alt+C',
  tenderBankQr: 'Alt+Q',
  tenderUdharo: 'Alt+U',
  tenderSplit: 'Alt+S',
  completeBill: 'F8',
  parkCart: 'Alt+P',
};

const ACTION_KEYS: PosHotkeyAction[] = POS_HOTKEY_META.map((m) => m.action);

export function resolvePosHotkeys(saved?: Partial<PosHotkeyConfig> | null): PosHotkeyConfig {
  const out: PosHotkeyConfig = { ...DEFAULT_POS_HOTKEYS };
  if (!saved) return out;
  for (const key of ACTION_KEYS) {
    const val = saved[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      out[key] = val.trim();
    }
  }
  return out;
}

export function normalizeHotkeyBinding(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed === '+' || trimmed === '-') return trimmed;
  const parts = trimmed.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return '';
  const mods: string[] = [];
  let key = '';
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === 'ctrl' || low === 'control') {
      if (!mods.includes('Ctrl')) mods.push('Ctrl');
    } else if (low === 'alt' || low === 'option') {
      if (!mods.includes('Alt')) mods.push('Alt');
    } else if (low === 'shift') {
      if (!mods.includes('Shift')) mods.push('Shift');
    } else if (/^f([1-9]|1[0-2])$/i.test(p)) {
      key = p.toUpperCase();
    } else if (p.length === 1) {
      key = p.toUpperCase();
    } else {
      key = p[0]!.toUpperCase() + p.slice(1);
    }
  }
  return key ? [...mods, key].join('+') : '';
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean | undefined;
  metaKey?: boolean | undefined;
  altKey?: boolean | undefined;
  shiftKey?: boolean | undefined;
}

export function eventToHotkeyBinding(e: KeyEventLike): string {
  const rawKey = e.key;
  if (
    rawKey === 'Control' ||
    rawKey === 'Alt' ||
    rawKey === 'Shift' ||
    rawKey === 'Meta' ||
    rawKey === 'Escape' ||
    rawKey === 'Tab'
  ) {
    return '';
  }
  if ((rawKey === '+' || rawKey === '=') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return '+';
  }
  if ((rawKey === '-' || rawKey === '_') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return '-';
  }
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey && rawKey.length > 1) mods.push('Shift');
  const normKey =
    /^f([1-9]|1[0-2])$/i.test(rawKey)
      ? rawKey.toUpperCase()
      : rawKey.length === 1
        ? rawKey.toUpperCase()
        : rawKey === ' '
          ? 'Space'
          : rawKey;
  return [...mods, normKey].join('+');
}

export function matchesPosHotkey(e: KeyEventLike, binding: string): boolean {
  const normTarget = normalizeHotkeyBinding(binding);
  if (!normTarget) return false;
  if (normTarget === '+') {
    return (e.key === '+' || (e.key === '=' && Boolean(e.shiftKey))) && !e.ctrlKey && !e.metaKey && !e.altKey;
  }
  if (normTarget === '-') {
    return e.key === '-' && !e.ctrlKey && !e.metaKey && !e.altKey;
  }
  const pressed = normalizeHotkeyBinding(eventToHotkeyBinding(e));
  return Boolean(pressed) && pressed === normTarget;
}

export interface PosHotkeyValidationResult {
  valid: boolean;
  errors: string[];
  conflicts: Array<{ binding: string; actions: PosHotkeyAction[] }>;
}

export function validatePosHotkeys(config: PosHotkeyConfig): PosHotkeyValidationResult {
  const errors: string[] = [];
  const byBinding = new Map<string, PosHotkeyAction[]>();
  for (const action of ACTION_KEYS) {
    const norm = normalizeHotkeyBinding(config[action] ?? '');
    if (!norm) {
      errors.push(`Missing binding for ${action}.`);
      continue;
    }
    const existing = byBinding.get(norm) ?? [];
    existing.push(action);
    byBinding.set(norm, existing);
  }
  const conflicts: Array<{ binding: string; actions: PosHotkeyAction[] }> = [];
  for (const [binding, actions] of byBinding.entries()) {
    if (actions.length > 1) {
      conflicts.push({ binding, actions });
      errors.push(`Duplicate hotkey "${binding}" assigned to ${actions.join(', ')}.`);
    }
  }
  return { valid: errors.length === 0, errors, conflicts };
}
