import type { NavSection } from './navigation';
import { canAccessNav, type StaffRole } from './security';
import type { Language } from './types';

export type WorkspaceLensSetting = 'AUTO' | 'SHOP' | 'ACCOUNTANT' | 'OWNER';
export type EffectiveWorkspaceLens = 'SHOP' | 'ACCOUNTANT' | 'OWNER' | 'AUDITOR';

export interface WorkspaceLensConfig {
  id: EffectiveWorkspaceLens;
  labelEn: string;
  labelNe: string;
  shortLabelEn: string;
  shortLabelNe: string;
  summaryEn: string;
  summaryNe: string;
  defaultNav: NavSection;
  primaryNavOrder: readonly NavSection[];
  mobilePrimaryIds: readonly NavSection[];
}

export const WORKSPACE_LENS_CONFIGS: Record<EffectiveWorkspaceLens, WorkspaceLensConfig> = {
  OWNER: {
    id: 'OWNER',
    labelEn: 'Owner',
    labelNe: 'मालिक',
    shortLabelEn: 'Owner',
    shortLabelNe: 'मालिक',
    summaryEn: 'Cash position, overdue Udharo, daily close, compliance health, and controls.',
    summaryNe: 'नगद स्थिति, उधारो बक्यौता, दैनिक बन्द र अनुपालन नियन्त्रण।',
    defaultNav: 'overview',
    primaryNavOrder: ['overview', 'udharo', 'invoices', 'reports', 'compliance', 'advisor'],
    mobilePrimaryIds: ['overview', 'udharo', 'invoices', 'reports'],
  },
  SHOP: {
    id: 'SHOP',
    labelEn: 'Shop',
    labelNe: 'पसल',
    shortLabelEn: 'Shop',
    shortLabelNe: 'पसल',
    summaryEn: 'Fast POS counter, billing, quick Udharo collection, and stock lookup.',
    summaryNe: 'छिटो POS काउन्टर, बिलिङ, उधारो असुली र स्टक खोज।',
    defaultNav: 'pos',
    primaryNavOrder: ['pos', 'invoices', 'udharo', 'overview'],
    mobilePrimaryIds: ['pos', 'invoices', 'udharo', 'overview'],
  },
  ACCOUNTANT: {
    id: 'ACCOUNTANT',
    labelEn: 'Accountant',
    labelNe: 'लेखापाल',
    shortLabelEn: 'Accountant',
    shortLabelNe: 'लेखा',
    summaryEn: 'Purchases & TDS, bank reconciliation, VAT Maskebari, Annex 13, and close.',
    summaryNe: 'खरिद/TDS, बैंक मिलान, भ्याट मास्केबारी, अनुसूची १३ र लेखा बन्द।',
    defaultNav: 'overview',
    primaryNavOrder: ['overview', 'invoices', 'purchases', 'udharo', 'reports', 'compliance', 'advisor'],
    mobilePrimaryIds: ['overview', 'invoices', 'purchases', 'reports'],
  },
  AUDITOR: {
    id: 'AUDITOR',
    labelEn: 'Auditor (Read-Only)',
    labelNe: 'अडिटर (हेर्ने मात्र)',
    shortLabelEn: 'Auditor',
    shortLabelNe: 'अडिटर',
    summaryEn: 'Read-only verification across ledgers, VAT books, reports, and audit trail.',
    summaryNe: 'खाता बही, भ्याट पुस्तक, रिपोर्ट र अडिट चेनको सुरक्षित अवलोकन।',
    defaultNav: 'reports',
    primaryNavOrder: ['overview', 'reports', 'invoices', 'purchases', 'udharo', 'compliance'],
    mobilePrimaryIds: ['overview', 'reports', 'invoices', 'compliance'],
  },
};

export const SWITCHABLE_LENSES: readonly WorkspaceLensSetting[] = ['OWNER', 'SHOP', 'ACCOUNTANT'];

export const LENS_STORAGE_KEY = 'kosh_workspace_lens';

/**
 * Resolves the effective navigation lens, strictly honoring staff role restrictions
 * when a PIN-authenticated user is active.
 */
export function resolveEffectiveLens(
  setting: WorkspaceLensSetting,
  staffRole: StaffRole | null | undefined
): EffectiveWorkspaceLens {
  if (staffRole === 'CASHIER') return 'SHOP';
  if (staffRole === 'AUDITOR') return 'AUDITOR';
  if (staffRole === 'ACCOUNTANT' && setting === 'AUTO') return 'ACCOUNTANT';
  if (setting === 'SHOP') return 'SHOP';
  if (setting === 'ACCOUNTANT') return 'ACCOUNTANT';
  return 'OWNER';
}

export function canSwitchLensFreely(staffRole: StaffRole | null | undefined): boolean {
  return !staffRole || staffRole === 'OWNER' || staffRole === 'ACCOUNTANT';
}

/**
 * Partitions nav items into primary (prioritized for the active lens) and secondary ("More").
 * Never drops an item that the user's role is permitted to access.
 */
export function partitionNavByLens<T extends { id: NavSection }>(
  items: readonly T[],
  lens: EffectiveWorkspaceLens,
  staffRole: StaffRole | null | undefined
): { primary: T[]; secondary: T[] } {
  const allowed = items.filter((item) => canAccessNav(staffRole, item.id));
  const byId = new Map<NavSection, T>();
  for (const item of allowed) byId.set(item.id, item);

  const config = WORKSPACE_LENS_CONFIGS[lens];
  const primary: T[] = [];
  const placed = new Set<NavSection>();

  for (const id of config.primaryNavOrder) {
    const found = byId.get(id);
    if (found) {
      primary.push(found);
      placed.add(id);
    }
  }

  const secondary = allowed.filter((item) => !placed.has(item.id));
  return { primary, secondary };
}

export function getLensMobilePrimaryIds(
  lens: EffectiveWorkspaceLens,
  staffRole: StaffRole | null | undefined
): NavSection[] {
  return WORKSPACE_LENS_CONFIGS[lens].mobilePrimaryIds.filter((id) => canAccessNav(staffRole, id));
}

export function getLensLabel(lens: EffectiveWorkspaceLens, language: Language): string {
  const cfg = WORKSPACE_LENS_CONFIGS[lens];
  return language === 'ne' ? cfg.labelNe : cfg.labelEn;
}
