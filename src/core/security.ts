import type { KoshLedgerState } from './types';

export const IMPORT_LIMITS = {
  MAX_BACKUP_BYTES: 10 * 1024 * 1024, // 10 MB
  MAX_CSV_BYTES: 2 * 1024 * 1024, // 2 MB
  MAX_CSV_ROWS: 5000,
  MAX_XML_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_TALLY_VOUCHERS: 5000,
} as const;

const FORMULA_TRIGGER_RE = /^[\s\u00A0]*[=+\-@\t\r]/;
const UNSAFE_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const PIN_STORAGE_KEY = 'kosh_pin_lock_v1';
const PBKDF2_BACKUP_ITERATIONS = 210_000;
const PBKDF2_PIN_ITERATIONS = 120_000;

/**
 * Neutralizes spreadsheet formula injection in string cells opened by Excel,
 * LibreOffice Calc, or Google Sheets while leaving genuine numbers untouched.
 */
export function neutralizeFormulaCell(raw: string): string {
  if (!raw) return raw;
  if (FORMULA_TRIGGER_RE.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

/**
 * Parses JSON safely, enforcing a byte cap and stripping prototype-pollution keys.
 */
export function safeJsonParse<T = unknown>(
  rawJson: string,
  maxBytes: number = IMPORT_LIMITS.MAX_BACKUP_BYTES
): T {
  const byteLength = new TextEncoder().encode(rawJson).byteLength;
  if (byteLength > maxBytes) {
    throw new Error(
      `File is too large (${(byteLength / (1024 * 1024)).toFixed(1)} MB). Maximum allowed is ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`
    );
  }
  return JSON.parse(rawJson, (key, value: unknown) => {
    if (UNSAFE_JSON_KEYS.has(key)) {
      return undefined;
    }
    return value;
  }) as T;
}

/**
 * Validates that a configured external CBMS endpoint uses HTTPS (or localhost
 * loopback for local testing), contains no embedded credentials, and does not
 * point to link-local/private metadata IP ranges.
 */
export function validateCbmsEndpointUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'CBMS endpoint URL is empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'CBMS endpoint URL is not a valid URL.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'CBMS endpoint URL must not include embedded credentials.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    return { ok: false, error: 'CBMS endpoint must use HTTPS to protect taxpayer data and tokens.' };
  }
  const isPrivateOrReserved =
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('127.') && !isLoopback ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.startsWith('::ffff:') ||
    host.startsWith('fe80:') ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    host === '::';
  if (isPrivateOrReserved) {
    return { ok: false, error: 'CBMS endpoint cannot target private, unspecified, or link-local network addresses.' };
  }
  return { ok: true, url: parsed.toString() };
}

/**
 * Removes bearer tokens before exporting plain JSON backups so files can be
 * shared safely with accountants or auditors.
 */
export function redactSensitiveLedgerFields(state: KoshLedgerState): KoshLedgerState {
  if (!state.company.cbmsToken) return state;
  const company = { ...state.company };
  delete company.cbmsToken;
  return {
    ...state,
    company,
  };
}

/**
 * Base64 helpers that work identically in browser and Node.js test environments.
 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptedBackupEnvelope {
  format: 'KOSH_ENCRYPTED_BACKUP';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  cipher: 'AES-256-GCM';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  meta: {
    companyName: string;
    panVatNo: string;
    fiscalYear: string;
    exportedAtIso: string;
  };
}

export function isEncryptedBackupEnvelope(rawText: string): boolean {
  try {
    const parsed = safeJsonParse<Record<string, unknown>>(rawText);
    return (
      !!parsed &&
      typeof parsed === 'object' &&
      parsed.format === 'KOSH_ENCRYPTED_BACKUP' &&
      parsed.cipher === 'AES-256-GCM' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ciphertext === 'string'
    );
  } catch {
    return false;
  }
}

export async function encryptBackupPayload(
  state: KoshLedgerState,
  passphrase: string,
  options?: { iterations?: number; exportedAtIso?: string }
): Promise<EncryptedBackupEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 8) {
    throw new Error('Backup passphrase must be at least 8 characters long.');
  }
  const iterations = Math.max(100_000, options?.iterations ?? PBKDF2_BACKUP_ITERATIONS);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(state));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    plaintext
  );
  return {
    format: 'KOSH_ENCRYPTED_BACKUP',
    version: 1,
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-256-GCM',
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    meta: {
      companyName: state.company.legalName,
      panVatNo: state.company.panVatNo,
      fiscalYear: state.company.fiscalYear,
      exportedAtIso: options?.exportedAtIso ?? new Date().toISOString(),
    },
  };
}

export async function decryptBackupPayload(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): Promise<string> {
  if (
    !envelope ||
    envelope.format !== 'KOSH_ENCRYPTED_BACKUP' ||
    envelope.cipher !== 'AES-256-GCM' ||
    typeof envelope.salt !== 'string' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.ciphertext !== 'string' ||
    typeof envelope.iterations !== 'number' ||
    envelope.iterations < 50_000 ||
    envelope.iterations > 1_000_000
  ) {
    throw new Error('Invalid encrypted backup envelope.');
  }
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Enter the backup passphrase to decrypt.');
  }
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const key = await deriveAesKey(cleanPass, salt, envelope.iterations);
  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    throw new Error('Incorrect passphrase or backup file was modified.');
  }
}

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
  | 'CONVERT_CHALLAN';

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
  ]),
  CASHIER: new Set<RestrictedAction>(['POS_BILLING']),
  AUDITOR: new Set<RestrictedAction>(['REPORTS_VIEW', 'EXPORT_BACKUP']),
  GATEKEEPER: new Set<RestrictedAction>(['GATES_LOG', 'GATEPASS_MANAGE']),
  STOREKEEPER: new Set<RestrictedAction>([
    'INVENTORY_MANAGE',
    'GATES_LOG',
    'GATEPASS_MANAGE',
    'CHALLAN_MANAGE',
  ]),
  DISPATCH_MANAGER: new Set<RestrictedAction>([
    'GATES_LOG',
    'GATEPASS_MANAGE',
    'CHALLAN_MANAGE',
    'VCTS_MANAGE',
    'CONVERT_CHALLAN',
    'POS_BILLING',
  ]),
  PURCHASE_OFFICER: new Set<RestrictedAction>([
    'PURCHASES_TDS',
    'INVENTORY_MANAGE',
    'GATES_LOG',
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
    'udharo',
    'purchases',
    'reports',
    'compliance',
    'architecture',
  ]),
  CASHIER: new Set(['pos', 'invoices', 'architecture']),
  AUDITOR: new Set([
    'overview',
    'invoices',
    'gates',
    'udharo',
    'purchases',
    'reports',
    'compliance',
    'architecture',
  ]),
  GATEKEEPER: new Set(['gates', 'architecture']),
  STOREKEEPER: new Set(['pos', 'gates', 'purchases', 'architecture']),
  DISPATCH_MANAGER: new Set(['gates', 'invoices', 'pos', 'architecture']),
  PURCHASE_OFFICER: new Set(['purchases', 'gates', 'pos', 'udharo', 'architecture']),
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
  // No PIN lock configured / unlocked single-operator mode keeps full access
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
  // Settings is strictly Owner-only — never grantable to non-owner roles.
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

export function getStaffUsers(config: PinLockConfig): StaffPinUser[] {
  if (Array.isArray(config.staffUsers) && config.staffUsers.length > 0) {
    return config.staffUsers;
  }
  return [
    {
      id: 'owner_primary',
      name: 'Owner',
      role: 'OWNER',
      salt: config.salt,
      hash: config.hash,
      iterations: config.iterations,
    },
  ];
}

export function countOwners(config: PinLockConfig): number {
  return getStaffUsers(config).filter((u) => u.role === 'OWNER').length;
}

export interface PinLockConfig {
  enabled: boolean;
  salt: string;
  hash: string;
  iterations: number;
  autoLockMinutes: number;
  lockOnHide?: boolean;
  failedAttempts: number;
  lockedUntilMs: number;
  staffUsers?: StaffPinUser[];
  roleMatrix?: RolePermissionMatrix;
  recoverySalt?: string;
  recoveryHash?: string;
  recoveryIterations?: number;
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a high-entropy 16-character Owner Recovery Key formatted as XXXX-XXXX-XXXX-XXXX.
 * Only its salted PBKDF2-SHA256 hash is ever persisted.
 */
export function generateRecoveryKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let chars = '';
  for (let i = 0; i < bytes.length; i += 1) {
    chars += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}

export function normalizeRecoveryKey(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function attachRecoveryKey(
  config: PinLockConfig,
  rawRecoveryKey: string
): Promise<PinLockConfig> {
  const normalized = normalizeRecoveryKey(rawRecoveryKey);
  if (normalized.length < 12) {
    throw new Error('Recovery key must contain at least 12 characters.');
  }
  const recoverySalt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const recoveryHash = await hashPinWithSalt(normalized, recoverySalt, PBKDF2_PIN_ITERATIONS);
  return {
    ...config,
    recoverySalt,
    recoveryHash,
    recoveryIterations: PBKDF2_PIN_ITERATIONS,
  };
}

export async function verifyRecoveryKeyAndResetOwnerPin(
  config: PinLockConfig,
  rawRecoveryKey: string,
  newOwnerPin: string
): Promise<PinLockConfig> {
  if (!config.recoverySalt || !config.recoveryHash || !config.recoveryIterations) {
    throw new Error('No Owner Recovery Key is configured for this workspace.');
  }
  if (!/^\d{4,6}$/.test(newOwnerPin)) {
    throw new Error('New Owner PIN must be 4 to 6 digits.');
  }
  const normalized = normalizeRecoveryKey(rawRecoveryKey);
  const candidate = await hashPinWithSalt(normalized, config.recoverySalt, config.recoveryIterations);
  if (!constantTimeEqual(candidate, config.recoveryHash)) {
    throw new Error('Recovery key is incorrect.');
  }
  const users = getStaffUsers(config);
  const primaryOwner = users.find((u) => u.id === 'owner_primary') ?? users.find((u) => u.role === 'OWNER');
  if (!primaryOwner) {
    throw new Error('No Owner account found to reset.');
  }
  const reset = await updateStaffPinUser(config, {
    id: primaryOwner.id,
    name: primaryOwner.name,
    role: 'OWNER',
    newPin: newOwnerPin,
  });
  return { ...reset, failedAttempts: 0, lockedUntilMs: 0 };
}

export function normalizeAutoLockMinutes(raw: number): number {
  if (!Number.isFinite(raw)) return 10;
  return Math.min(120, Math.max(1, Math.floor(raw)));
}

export async function hashPinWithSalt(
  pin: string,
  saltB64: string,
  iterations: number = PBKDF2_PIN_ITERATIONS
): Promise<string> {
  const salt = base64ToBytes(saltB64);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return bytesToBase64(new Uint8Array(bits));
}

export async function createPinLockConfig(
  pin: string,
  autoLockMinutes = 10,
  ownerName = 'Owner',
  lockOnHide = false
): Promise<PinLockConfig> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('PIN must be 4 to 6 digits.');
  }
  const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPinWithSalt(pin, salt, PBKDF2_PIN_ITERATIONS);
  return {
    enabled: true,
    salt,
    hash,
    iterations: PBKDF2_PIN_ITERATIONS,
    autoLockMinutes: normalizeAutoLockMinutes(autoLockMinutes),
    lockOnHide: Boolean(lockOnHide),
    failedAttempts: 0,
    lockedUntilMs: 0,
    staffUsers: [
      {
        id: 'owner_primary',
        name: ownerName.trim() || 'Owner',
        role: 'OWNER',
        salt,
        hash,
        iterations: PBKDF2_PIN_ITERATIONS,
      },
    ],
  };
}

export async function upsertStaffPinUser(
  config: PinLockConfig,
  input: { id?: string; name: string; role: StaffRole; pin: string }
): Promise<PinLockConfig> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Staff name is required.');
  if (!/^\d{4,6}$/.test(input.pin)) throw new Error('PIN must be 4 to 6 digits.');

  const existing = config.staffUsers ?? [
    {
      id: 'owner_primary',
      name: 'Owner',
      role: 'OWNER' as StaffRole,
      salt: config.salt,
      hash: config.hash,
      iterations: config.iterations,
    },
  ];

  // Prevent duplicate identical PIN across different staff members
  for (const user of existing) {
    if (input.id && user.id === input.id) continue;
    const candidate = await hashPinWithSalt(input.pin, user.salt, user.iterations);
    if (constantTimeEqual(candidate, user.hash)) {
      throw new Error(`That PIN is already assigned to ${user.name}. Choose a unique PIN.`);
    }
  }

  const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPinWithSalt(input.pin, salt, PBKDF2_PIN_ITERATIONS);
  const id = input.id ?? `staff_${Date.now()}_${existing.length + 1}`;
  const updatedUser: StaffPinUser = {
    id,
    name: cleanName,
    role: input.role,
    salt,
    hash,
    iterations: PBKDF2_PIN_ITERATIONS,
  };

  const nextUsers = existing.some((u) => u.id === id)
    ? existing.map((u) => (u.id === id ? updatedUser : u))
    : [...existing, updatedUser];

  const primaryOwner = nextUsers.find((u) => u.role === 'OWNER');
  return {
    ...config,
    ...(primaryOwner && primaryOwner.id === id
      ? { salt: updatedUser.salt, hash: updatedUser.hash, iterations: updatedUser.iterations }
      : {}),
    staffUsers: nextUsers,
  };
}

export async function updateStaffPinUser(
  config: PinLockConfig,
  input: { id: string; name: string; role: StaffRole; newPin?: string }
): Promise<PinLockConfig> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Staff name is required.');
  const existing = getStaffUsers(config);
  const target = existing.find((u) => u.id === input.id);
  if (!target) throw new Error('Staff member not found.');

  // Guard against demoting the final Owner account
  if (target.role === 'OWNER' && input.role !== 'OWNER') {
    const ownerCount = existing.filter((u) => u.role === 'OWNER').length;
    if (ownerCount <= 1) {
      throw new Error('At least one Owner account must remain configured.');
    }
  }

  let nextSalt = target.salt;
  let nextHash = target.hash;
  let nextIterations = target.iterations;

  if (input.newPin && input.newPin.trim().length > 0) {
    const pin = input.newPin.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      throw new Error('PIN must be 4 to 6 digits.');
    }
    for (const user of existing) {
      if (user.id === target.id) continue;
      const candidate = await hashPinWithSalt(pin, user.salt, user.iterations);
      if (constantTimeEqual(candidate, user.hash)) {
        throw new Error(`That PIN is already assigned to ${user.name}. Choose a unique PIN.`);
      }
    }
    nextSalt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
    nextHash = await hashPinWithSalt(pin, nextSalt, PBKDF2_PIN_ITERATIONS);
    nextIterations = PBKDF2_PIN_ITERATIONS;
  }

  const updated: StaffPinUser = {
    id: target.id,
    name: cleanName,
    role: input.role,
    salt: nextSalt,
    hash: nextHash,
    iterations: nextIterations,
  };
  const nextUsers = existing.map((u) => (u.id === target.id ? updated : u));
  const primaryOwner = nextUsers.find((u) => u.role === 'OWNER')!;
  return {
    ...config,
    salt: primaryOwner.salt,
    hash: primaryOwner.hash,
    iterations: primaryOwner.iterations,
    staffUsers: nextUsers,
  };
}

export async function changeOwnPin(
  config: PinLockConfig,
  userId: string,
  currentPin: string,
  newPin: string
): Promise<PinLockConfig> {
  const existing = getStaffUsers(config);
  const target = existing.find((u) => u.id === userId);
  if (!target) throw new Error('Active staff account not found.');
  const currentCandidate = await hashPinWithSalt(currentPin, target.salt, target.iterations);
  if (!constantTimeEqual(currentCandidate, target.hash)) {
    throw new Error('Current PIN is incorrect.');
  }
  return updateStaffPinUser(config, {
    id: target.id,
    name: target.name,
    role: target.role,
    newPin,
  });
}

export function removeStaffPinUser(config: PinLockConfig, userId: string): PinLockConfig {
  const existing = getStaffUsers(config);
  const target = existing.find((u) => u.id === userId);
  if (!target) return config;
  const remaining = existing.filter((u) => u.id !== userId);
  if (!remaining.some((u) => u.role === 'OWNER')) {
    throw new Error('At least one Owner PIN must remain configured.');
  }
  const primaryOwner = remaining.find((u) => u.role === 'OWNER')!;
  return {
    ...config,
    salt: primaryOwner.salt,
    hash: primaryOwner.hash,
    iterations: primaryOwner.iterations,
    staffUsers: remaining,
  };
}

export function getPinCooldownMs(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  if (failedAttempts < 8) return 30_000;
  if (failedAttempts < 10) return 120_000;
  return 300_000;
}

export async function verifyPinAttempt(
  config: PinLockConfig,
  enteredPin: string,
  nowMs: number = Date.now(),
  options?: { expectedUserId?: string }
): Promise<{
  ok: boolean;
  updated: PinLockConfig;
  cooldownRemainingSec: number;
  matchedUser?: { id: string; name: string; role: StaffRole };
}> {
  if (config.lockedUntilMs > nowMs) {
    return {
      ok: false,
      updated: config,
      cooldownRemainingSec: Math.ceil((config.lockedUntilMs - nowMs) / 1000),
    };
  }

  const users = getStaffUsers(config);
  const candidates = options?.expectedUserId
    ? users.filter((u) => u.id === options.expectedUserId)
    : users;

  for (const user of candidates) {
    const candidate = await hashPinWithSalt(enteredPin, user.salt, user.iterations);
    if (constantTimeEqual(candidate, user.hash)) {
      return {
        ok: true,
        updated: { ...config, failedAttempts: 0, lockedUntilMs: 0 },
        cooldownRemainingSec: 0,
        matchedUser: { id: user.id, name: user.name, role: user.role },
      };
    }
  }

  const failedAttempts = config.failedAttempts + 1;
  const cooldownMs = getPinCooldownMs(failedAttempts);
  return {
    ok: false,
    updated: {
      ...config,
      failedAttempts,
      lockedUntilMs: cooldownMs > 0 ? nowMs + cooldownMs : 0,
    },
    cooldownRemainingSec: Math.ceil(cooldownMs / 1000),
  };
}

export function pinStorageKey(workspaceId?: string): string {
  const clean = workspaceId?.trim();
  if (!clean || clean === 'default') return PIN_STORAGE_KEY;
  return `${PIN_STORAGE_KEY}::${clean}`;
}

export function loadPinLockConfig(workspaceId?: string): PinLockConfig | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw =
      window.localStorage.getItem(pinStorageKey(workspaceId)) ??
      (workspaceId && workspaceId !== 'default'
        ? null
        : window.localStorage.getItem(PIN_STORAGE_KEY));
    if (!raw) return null;
    const parsed = safeJsonParse<PinLockConfig>(raw, 16_384);
    if (
      !parsed ||
      typeof parsed.enabled !== 'boolean' ||
      typeof parsed.salt !== 'string' ||
      typeof parsed.hash !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePinLockConfig(config: PinLockConfig, workspaceId?: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(pinStorageKey(workspaceId), JSON.stringify(config));
    }
  } catch {
    // ignore quota errors
  }
}

export function clearPinLockConfig(workspaceId?: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(pinStorageKey(workspaceId));
    }
  } catch {
    // ignore storage errors
  }
}
