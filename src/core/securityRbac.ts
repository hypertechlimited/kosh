export type StaffRole =
  | 'OWNER'
  | 'ACCOUNTANT'
  | 'CASHIER'
  | 'AUDITOR'
  | 'GATEKEEPER'
  | 'STOREKEEPER'
  | 'DISPATCH_MANAGER'
  | 'PURCHASE_OFFICER';

export const ALL_STAFF_ROLES: readonly StaffRole[] = [
  'OWNER',
  'ACCOUNTANT',
  'CASHIER',
  'AUDITOR',
  'GATEKEEPER',
  'STOREKEEPER',
  'DISPATCH_MANAGER',
  'PURCHASE_OFFICER',
];

export const NON_OWNER_ROLES: readonly StaffRole[] = [
  'ACCOUNTANT',
  'CASHIER',
  'AUDITOR',
  'GATEKEEPER',
  'STOREKEEPER',
  'DISPATCH_MANAGER',
  'PURCHASE_OFFICER',
];

export interface StaffPinUser {
  id: string;
  name: string;
  role: StaffRole;
  salt: string;
  hash: string;
  iterations: number;
}

export type RestrictedAction =
  | 'MANAGE_USERS'
  | 'MANAGE_SECURITY'
  | 'START_FRESH'
  | 'EDIT_COMPANY'
  | 'RESTORE_BACKUP'
  | 'EXPORT_BACKUP'
  | 'CLOSE_DAYBOOK'
  | 'DAYBOOK_OVERRIDE'
  | 'IMPORT_TALLY'
  | 'BANK_RECON'
  | 'REPORTS_VIEW'
  | 'PURCHASES_TDS'
  | 'POS_BILLING'
  | 'INVENTORY_MANAGE'
  | 'GATES_LOG'
  | 'GATEPASS_MANAGE'
  | 'CHALLAN_MANAGE'
  | 'VCTS_MANAGE'
  | 'CONVERT_CHALLAN'
  | 'VERTICAL_FUEL_OPS'
  | 'VERTICAL_PROJECT_OPS'
  | 'VERTICAL_RESTAURANT_OPS'
  | 'VERTICAL_BATCH_OPS'
  | 'VERTICAL_SERVICE_OPS'
  | 'VERTICAL_POST_DRAFT'
  | 'APPROVE_CREDIT_OVERRIDE'
  | 'RELEASE_DEFERRED_REVENUE'
  | 'APPROVE_MILESTONE_BILLING';

export interface RolePermissionOverride {
  navSections?: string[];
  actions?: RestrictedAction[];
}

export type RolePermissionMatrix = Partial<Record<Exclude<StaffRole, 'OWNER'>, RolePermissionOverride>>;

export const EDITABLE_MATRIX_NAV_SECTIONS: readonly { id: string; en: string; ne: string }[] = [
  { id: 'overview', en: 'Overview', ne: 'मुख्य विवरण' },
  { id: 'pos', en: 'Inventory & POS', ne: 'स्टक र POS' },
  { id: 'invoices', en: 'Tax Invoices', ne: 'कर बीजक' },
  { id: 'gates', en: 'Gates & Dispatch', ne: 'गेट र चलानी' },
  { id: 'operations', en: 'Plugins & Ops', ne: 'प्लगइन र अपरेसन' },
  { id: 'udharo', en: 'Udharo & Parties', ne: 'उधारो र पार्टी' },
  { id: 'purchases', en: 'Purchases & TDS', ne: 'खरिद र TDS' },
  { id: 'reports', en: 'Reports', ne: 'रिपोर्ट' },
  { id: 'compliance', en: 'IRD Compliance', ne: 'IRD अनुपालन' },
  { id: 'advisor', en: 'Workflow Hub', ne: 'कार्यप्रवाह' },
];

export const EDITABLE_MATRIX_ACTIONS: readonly { id: RestrictedAction; en: string; ne: string }[] = [
  { id: 'POS_BILLING', en: 'POS Billing', ne: 'POS बिलिङ' },
  { id: 'INVENTORY_MANAGE', en: 'Add / Scan Stock', ne: 'स्टक थप्ने/स्क्यान' },
  { id: 'GATES_LOG', en: 'Vehicle Entry', ne: 'सवारी दर्ता' },
  { id: 'GATEPASS_MANAGE', en: 'Gate Passes', ne: 'गेटपास' },
  { id: 'CHALLAN_MANAGE', en: 'Delivery Challans', ne: 'चलानी जारी' },
  { id: 'VCTS_MANAGE', en: 'VCTS Queue', ne: 'VCTS विवरण' },
  { id: 'CONVERT_CHALLAN', en: 'Challan → Bill', ne: 'चलानी → बिल' },
  { id: 'VERTICAL_FUEL_OPS', en: 'Fuel & Fleet Ops', ne: 'इन्धन र सवारी अपरेसन' },
  { id: 'VERTICAL_PROJECT_OPS', en: 'Projects & BOQ', ne: 'निर्माण परियोजना' },
  { id: 'VERTICAL_RESTAURANT_OPS', en: 'Restaurant & KOT', ne: 'रेस्टुरेन्ट र KOT' },
  { id: 'VERTICAL_BATCH_OPS', en: 'Batch Tracking', ne: 'ब्याच ट्रेसिङ' },
  { id: 'VERTICAL_SERVICE_OPS', en: 'Daily Services', ne: 'दैनिक सेवा' },
  { id: 'VERTICAL_POST_DRAFT', en: 'Post Draft Vouchers', ne: 'ड्राफ्ट भौचर पोस्ट' },
  { id: 'APPROVE_MILESTONE_BILLING', en: 'Approve Milestone Billing', ne: 'माइलस्टोन बिल स्वीकृति' },
  { id: 'RELEASE_DEFERRED_REVENUE', en: 'Release Deferred Revenue', ne: 'स्थगित आम्दानी मिलान' },
  { id: 'APPROVE_CREDIT_OVERRIDE', en: 'Override Credit Hold', ne: 'उधारो रोक फुकुवा' },
  { id: 'PURCHASES_TDS', en: 'Purchases & TDS', ne: 'खरिद र TDS' },
  { id: 'BANK_RECON', en: 'Bank Recon', ne: 'बैंक मिलान' },
  { id: 'REPORTS_VIEW', en: 'View Reports', ne: 'रिपोर्ट हेर्ने' },
  { id: 'EXPORT_BACKUP', en: 'Export Backup', ne: 'ब्याकअप डाउनलोड' },
  { id: 'CLOSE_DAYBOOK', en: 'Close Daybook', ne: 'दिन खाता बन्द' },
];

const ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<RestrictedAction>> = {
  OWNER: new Set<RestrictedAction>([
    'MANAGE_USERS',
    'MANAGE_SECURITY',
    'START_FRESH',
    'EDIT_COMPANY',
    'RESTORE_BACKUP',
    'EXPORT_BACKUP',
    'CLOSE_DAYBOOK',
    'DAYBOOK_OVERRIDE',
    'IMPORT_TALLY',
    'BANK_RECON',
    'REPORTS_VIEW',
    'PURCHASES_TDS',
    'POS_BILLING',
    'INVENTORY_MANAGE',
    'GATES_LOG',
    'GATEPASS_MANAGE',
    'CHALLAN_MANAGE',
    'VCTS_MANAGE',
    'CONVERT_CHALLAN',
    'VERTICAL_FUEL_OPS',
    'VERTICAL_PROJECT_OPS',
    'VERTICAL_RESTAURANT_OPS',
    'VERTICAL_BATCH_OPS',
    'VERTICAL_SERVICE_OPS',
    'VERTICAL_POST_DRAFT',
    'APPROVE_CREDIT_OVERRIDE',
    'RELEASE_DEFERRED_REVENUE',
    'APPROVE_MILESTONE_BILLING',
  ]),
  ACCOUNTANT: new Set<RestrictedAction>([
    'EDIT_COMPANY',
    'EXPORT_BACKUP',
    'CLOSE_DAYBOOK',
    'IMPORT_TALLY',
    'BANK_RECON',
    'REPORTS_VIEW',
    'PURCHASES_TDS',
    'POS_BILLING',
    'INVENTORY_MANAGE',
    'CHALLAN_MANAGE',
    'VCTS_MANAGE',
    'CONVERT_CHALLAN',
    'VERTICAL_FUEL_OPS',
    'VERTICAL_PROJECT_OPS',
    'VERTICAL_RESTAURANT_OPS',
    'VERTICAL_BATCH_OPS',
    'VERTICAL_SERVICE_OPS',
    'VERTICAL_POST_DRAFT',
    'RELEASE_DEFERRED_REVENUE',
    'APPROVE_MILESTONE_BILLING',
  ]),
  CASHIER: new Set<RestrictedAction>([
    'POS_BILLING',
    'VERTICAL_FUEL_OPS',
    'VERTICAL_RESTAURANT_OPS',
    'VERTICAL_SERVICE_OPS',
  ]),
  AUDITOR: new Set<RestrictedAction>(['REPORTS_VIEW', 'EXPORT_BACKUP']),
  GATEKEEPER: new Set<RestrictedAction>(['GATES_LOG', 'GATEPASS_MANAGE']),
  STOREKEEPER: new Set<RestrictedAction>([
    'INVENTORY_MANAGE',
    'GATES_LOG',
    'GATEPASS_MANAGE',
    'CHALLAN_MANAGE',
    'VERTICAL_BATCH_OPS',
    'VERTICAL_PROJECT_OPS',
  ]),
  DISPATCH_MANAGER: new Set<RestrictedAction>([
    'GATES_LOG',
    'GATEPASS_MANAGE',
    'CHALLAN_MANAGE',
    'VCTS_MANAGE',
    'CONVERT_CHALLAN',
    'POS_BILLING',
    'VERTICAL_FUEL_OPS',
    'VERTICAL_BATCH_OPS',
  ]),
  PURCHASE_OFFICER: new Set<RestrictedAction>([
    'PURCHASES_TDS',
    'INVENTORY_MANAGE',
    'GATES_LOG',
    'VERTICAL_PROJECT_OPS',
    'VERTICAL_BATCH_OPS',
  ]),
};

/**
 * Default visible navigation per role.
 * Settings ('settings') and Workflow ('advisor') are STRICTLY hidden from all non-owners.
 * Owner can optionally enable 'advisor' or other operational modules per role in roleMatrix.
 */
const ROLE_ALLOWED_NAV: Record<StaffRole, ReadonlySet<string>> = {
  OWNER: new Set([
    'overview',
    'pos',
    'invoices',
    'gates',
    'operations',
    'udharo',
    'purchases',
    'reports',
    'compliance',
    'advisor',
    'settings',
    'architecture',
  ]),
  ACCOUNTANT: new Set([
    'overview',
    'pos',
    'invoices',
    'gates',
    'operations',
    'udharo',
    'purchases',
    'reports',
    'compliance',
    'architecture',
  ]),
  CASHIER: new Set(['pos', 'invoices', 'operations', 'architecture']),
  AUDITOR: new Set([
    'overview',
    'invoices',
    'gates',
    'operations',
    'udharo',
    'purchases',
    'reports',
    'compliance',
    'architecture',
  ]),
  GATEKEEPER: new Set(['gates', 'architecture']),
  STOREKEEPER: new Set(['pos', 'gates', 'operations', 'purchases', 'architecture']),
  DISPATCH_MANAGER: new Set(['gates', 'invoices', 'pos', 'operations', 'architecture']),
  PURCHASE_OFFICER: new Set(['purchases', 'gates', 'pos', 'operations', 'udharo', 'architecture']),
};

export function getDefaultRoleActions(role: StaffRole): RestrictedAction[] {
  return Array.from(ROLE_PERMISSIONS[role]);
}

export function getDefaultRoleNavSections(role: StaffRole): string[] {
  return Array.from(ROLE_ALLOWED_NAV[role]);
}

export function getEffectiveRoleHomeNav(
  role: StaffRole | null | undefined,
  roleMatrix?: RolePermissionMatrix
): string {
  if (!role || role === 'OWNER') return 'overview';
  if (role === 'GATEKEEPER' && canAccessNav(role, 'gates', roleMatrix)) return 'gates';
  if (role === 'DISPATCH_MANAGER' && canAccessNav(role, 'gates', roleMatrix)) return 'gates';
  if (role === 'STOREKEEPER' && canAccessNav(role, 'pos', roleMatrix)) return 'pos';
  if (role === 'PURCHASE_OFFICER' && canAccessNav(role, 'purchases', roleMatrix)) return 'purchases';
  if (role === 'CASHIER' && canAccessNav(role, 'pos', roleMatrix)) return 'pos';
  if (role === 'AUDITOR' && canAccessNav(role, 'reports', roleMatrix)) return 'reports';
  if (role === 'ACCOUNTANT' && canAccessNav(role, 'overview', roleMatrix)) return 'overview';
  const fallback = ['overview', 'gates', 'pos', 'invoices', 'purchases', 'udharo', 'reports', 'compliance'];
  return fallback.find((s) => canAccessNav(role, s, roleMatrix)) ?? 'architecture';
}

export function canPerformAction(
  role: StaffRole | null | undefined,
  action: RestrictedAction,
  roleMatrix?: RolePermissionMatrix
): boolean {
  if (!role || role === 'OWNER') return true;
  const override = roleMatrix?.[role]?.actions;
  if (Array.isArray(override)) {
    return override.includes(action);
  }
  return ROLE_PERMISSIONS[role].has(action);
}

export function isReadOnlyRole(role: StaffRole | null | undefined): boolean {
  return role === 'AUDITOR';
}

export function canAccessNav(
  role: StaffRole | null | undefined,
  section: string,
  roleMatrix?: RolePermissionMatrix
): boolean {
  if (!role || role === 'OWNER') return true;
  if (section === 'settings') return false;
  if (section === 'architecture') return true;
  const override = roleMatrix?.[role]?.navSections;
  if (Array.isArray(override)) {
    return override.includes(section);
  }
  return ROLE_ALLOWED_NAV[role].has(section);
}

export type SecureSettingsTab = 'profile' | 'business' | 'print' | 'security' | 'sync' | 'system';

const ROLE_ALLOWED_SETTINGS_TABS: Record<StaffRole, readonly SecureSettingsTab[]> = {
  OWNER: ['profile', 'business', 'print', 'security', 'sync', 'system'],
  ACCOUNTANT: [],
  CASHIER: [],
  AUDITOR: [],
  GATEKEEPER: [],
  STOREKEEPER: [],
  DISPATCH_MANAGER: [],
  PURCHASE_OFFICER: [],
};

export function getAllowedSettingsTabs(
  role: StaffRole | null | undefined
): readonly SecureSettingsTab[] {
  if (!role || role === 'OWNER') return ROLE_ALLOWED_SETTINGS_TABS.OWNER;
  return ROLE_ALLOWED_SETTINGS_TABS[role];
}

export function canAccessSettingsTab(
  role: StaffRole | null | undefined,
  tab: SecureSettingsTab
): boolean {
  return getAllowedSettingsTabs(role).includes(tab);
}

export function getStaffRoleLabel(role: StaffRole, lang: 'en' | 'ne'): string {
  if (role === 'OWNER') return lang === 'ne' ? 'मालिक (Owner)' : 'Owner';
  if (role === 'ACCOUNTANT') return lang === 'ne' ? 'लेखापाल (Accountant)' : 'Accountant';
  if (role === 'AUDITOR') return lang === 'ne' ? 'अडिटर (हेर्ने मात्र)' : 'Auditor (Read-Only)';
  if (role === 'GATEKEEPER') return lang === 'ne' ? 'गेटकिपर (Gatekeeper)' : 'Gatekeeper';
  if (role === 'STOREKEEPER') return lang === 'ne' ? 'स्टोरकिपर (Storekeeper)' : 'Storekeeper';
  if (role === 'DISPATCH_MANAGER') return lang === 'ne' ? 'डिस्प्याच म्यानेजर' : 'Dispatch Manager';
  if (role === 'PURCHASE_OFFICER') return lang === 'ne' ? 'खरिद अधिकृत' : 'Purchase Officer';
  return lang === 'ne' ? 'क्यासियर (Cashier)' : 'Cashier';
}

export function getStaffRoleSummary(role: StaffRole, lang: 'en' | 'ne'): string {
  if (role === 'OWNER') {
    return lang === 'ne'
      ? 'पूर्ण नियन्त्रण: सेटिङ, कार्यप्रवाह, भूमिका म्याट्रिक्स, सुरक्षा र सबै खाता।'
      : 'Full control: Settings, Workflow, permission matrix, security, and all ledgers.';
  }
  if (role === 'ACCOUNTANT') {
    return lang === 'ne'
      ? 'बिलिङ, खरिद/TDS, बैंक मिलान, चलानी र रिपोर्ट (सेटिङ र कार्यप्रवाह बाहेक)।'
      : 'Billing, purchases/TDS, bank recon, challans, and reports (Settings & Workflow hidden).';
  }
  if (role === 'AUDITOR') {
    return lang === 'ne'
      ? 'हेर्ने र डाउनलोड मात्र: सबै खाता, रिपोर्ट र अडिट चेन जाँच (सम्पादन निषेध)।'
      : 'Read-only inspection and export across ledgers, reports, and audit trail.';
  }
  if (role === 'GATEKEEPER') {
    return lang === 'ne'
      ? 'गेट मात्र: सवारी भित्र/बाहिर दर्ता, तौल र गेटपास स्क्यान/जाँच।'
      : 'Gate desk only: inward/outward vehicle log, weighbridge, and gate pass verification.';
  }
  if (role === 'STOREKEEPER') {
    return lang === 'ne'
      ? 'स्टक र गोदाम: सामान स्क्यान/दर्ता, GRN प्राप्त, चलानी र गेटपास।'
      : 'Stock & godown: scan/add items, GRN receiving, challans, and gate passes.';
  }
  if (role === 'DISPATCH_MANAGER') {
    return lang === 'ne'
      ? 'डिस्प्याच: चलानी, VCTS तयारी, गेटपास, सवारी र बिलिङ हस्तान्तरण।'
      : 'Dispatch desk: challans, VCTS readiness, gate passes, and invoice conversion.';
  }
  if (role === 'PURCHASE_OFFICER') {
    return lang === 'ne'
      ? 'खरिद: PO, भित्री सवारी लग, GRN, साहु बिल र TDS।'
      : 'Procurement: PO, inward vehicle entry, GRN, supplier bills, and TDS.';
  }
  return lang === 'ne'
    ? 'काउन्टर बिलिङ मात्र: POS र कर बीजक हेर्ने/जारी गर्ने।'
    : 'Counter billing only: POS and Tax Invoices (Settings & Workflow hidden).';
}
