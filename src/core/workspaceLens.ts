import type { NavSection } from './navigation';
import { canAccessNav, type RolePermissionMatrix, type StaffRole } from './security';
import type { Language } from './types';

export type WorkspaceLensSetting = 'AUTO' | 'SHOP' | 'ACCOUNTANT' | 'OWNER';
export type EffectiveWorkspaceLens =
  | 'SHOP'
  | 'ACCOUNTANT'
  | 'OWNER'
  | 'AUDITOR'
  | 'GATE'
  | 'STORE'
  | 'DISPATCH'
  | 'PURCHASE';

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
    summaryEn: 'Cash position, overdue Udharo, gates, daily close, compliance, and controls.',
    summaryNe: 'नगद स्थिति, उधारो बक्यौता, गेट, दैनिक बन्द र अनुपालन नियन्त्रण।',
    defaultNav: 'overview',
    primaryNavOrder: ['overview', 'gates', 'udharo', 'invoices', 'reports', 'compliance', 'advisor', 'operations'],
    mobilePrimaryIds: ['overview', 'gates', 'invoices', 'reports'],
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
    primaryNavOrder: ['pos', 'invoices', 'udharo', 'gates', 'overview', 'operations'],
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
    primaryNavOrder: ['overview', 'invoices', 'purchases', 'gates', 'udharo', 'reports', 'compliance', 'operations'],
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
    primaryNavOrder: ['overview', 'reports', 'invoices', 'purchases', 'gates', 'udharo', 'compliance'],
    mobilePrimaryIds: ['overview', 'reports', 'invoices', 'compliance'],
  },
  GATE: {
    id: 'GATE',
    labelEn: 'Gatekeeper',
    labelNe: 'गेटकिपर',
    shortLabelEn: 'Gate',
    shortLabelNe: 'गेट',
    summaryEn: 'Vehicle entry/exit register, weighbridge weights, and QR gate pass checks.',
    summaryNe: 'सवारी भित्र/बाहिर दर्ता, तौल र QR गेटपास जाँच।',
    defaultNav: 'gates',
    primaryNavOrder: ['gates'],
    mobilePrimaryIds: ['gates'],
  },
  STORE: {
    id: 'STORE',
    labelEn: 'Storekeeper',
    labelNe: 'स्टोरकिपर',
    shortLabelEn: 'Store',
    shortLabelNe: 'स्टोर',
    summaryEn: 'Scan-to-add products, godown stock, GRN receiving, and challans.',
    summaryNe: 'स्क्यान गरी सामान थप्ने, गोदाम स्टक, GRN र चलानी।',
    defaultNav: 'pos',
    primaryNavOrder: ['pos', 'gates', 'purchases'],
    mobilePrimaryIds: ['pos', 'gates', 'purchases'],
  },
  DISPATCH: {
    id: 'DISPATCH',
    labelEn: 'Dispatch Manager',
    labelNe: 'डिस्प्याच म्यानेजर',
    shortLabelEn: 'Dispatch',
    shortLabelNe: 'डिस्प्याच',
    summaryEn: 'Delivery challans, VCTS readiness, gate passes, and invoice conversion.',
    summaryNe: 'चलानी, VCTS तयारी, गेटपास र बिलिङ हस्तान्तरण।',
    defaultNav: 'gates',
    primaryNavOrder: ['gates', 'invoices', 'pos'],
    mobilePrimaryIds: ['gates', 'invoices', 'pos'],
  },
  PURCHASE: {
    id: 'PURCHASE',
    labelEn: 'Purchase Officer',
    labelNe: 'खरिद अधिकृत',
    shortLabelEn: 'Purchase',
    shortLabelNe: 'खरिद',
    summaryEn: 'Purchase orders, inward vehicle log, GRNs, supplier bills, and TDS.',
    summaryNe: 'PO, भित्री सवारी लग, GRN, साहु बिल र TDS।',
    defaultNav: 'purchases',
    primaryNavOrder: ['purchases', 'gates', 'pos', 'udharo'],
    mobilePrimaryIds: ['purchases', 'gates', 'pos', 'udharo'],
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
  if (staffRole === 'GATEKEEPER') return 'GATE';
  if (staffRole === 'STOREKEEPER') return 'STORE';
  if (staffRole === 'DISPATCH_MANAGER') return 'DISPATCH';
  if (staffRole === 'PURCHASE_OFFICER') return 'PURCHASE';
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
  staffRole: StaffRole | null | undefined,
  roleMatrix?: RolePermissionMatrix
): { primary: T[]; secondary: T[] } {
  const allowed = items.filter((item) => canAccessNav(staffRole, item.id, roleMatrix));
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
  staffRole: StaffRole | null | undefined,
  roleMatrix?: RolePermissionMatrix
): NavSection[] {
  return WORKSPACE_LENS_CONFIGS[lens].mobilePrimaryIds.filter((id) =>
    canAccessNav(staffRole, id, roleMatrix)
  );
}

export function getLensLabel(lens: EffectiveWorkspaceLens, language: Language): string {
  const cfg = WORKSPACE_LENS_CONFIGS[lens];
  return language === 'ne' ? cfg.labelNe : cfg.labelEn;
}
