import { Language } from './types';

export type NavSection =
  | 'overview'
  | 'pos'
  | 'invoices'
  | 'gates'
  | 'operations'
  | 'udharo'
  | 'purchases'
  | 'reports'
  | 'compliance'
  | 'advisor'
  | 'settings'
  | 'architecture';

export type SettingsTabId =
  | 'profile'
  | 'business'
  | 'print'
  | 'security'
  | 'sync'
  | 'system';

export type GuideTopicId =
  | 'start'
  | 'sales'
  | 'inventory'
  | 'udharo'
  | 'purchases'
  | 'payroll_assets'
  | 'reports'
  | 'safety';

export type ShortLinkSlug =
  | 'overview'
  | 'setup-company'
  | 'profile'
  | 'print-settings'
  | 'security-pin'
  | 'pos-sale'
  | 'stock-adjust'
  | 'tax-invoice'
  | 'new-invoice'
  | 'udharo-settle'
  | 'party-master'
  | 'bank-recon'
  | 'bill-tds'
  | 'tds-challan'
  | 'payroll-run'
  | 'maskebari'
  | 'khata-reports'
  | 'asset-pool'
  | 'year-end'
  | 'backup-restore'
  | 'ask-advisor'
  | 'gates'
  | 'vehicle-log'
  | 'vcts-queue'
  | 'operations';

export interface ShortLinkTarget {
  slug: ShortLinkSlug;
  code: string;
  section: NavSection;
  subTab?: string;
  focusId?: string;
  openNewInvoice?: boolean;
  guideTopic: GuideTopicId;
  labelEn: string;
  labelNe: string;
  summaryEn: string;
  summaryNe: string;
}

export const SHORT_LINK_REGISTRY: Record<ShortLinkSlug, ShortLinkTarget> = {
  overview: {
    slug: 'overview',
    code: '#go/overview',
    section: 'overview',
    guideTopic: 'start',
    labelEn: 'Dashboard Overview',
    labelNe: 'मुख्य ड्यासबोर्ड',
    summaryEn: 'See live sales, net VAT, Udharo due, and CBMS queue at a glance.',
    summaryNe: 'बिक्री, भ्याट, उधारो र CBMS अवस्था एकै नजरमा हेर्नुहोस्।',
  },
  'setup-company': {
    slug: 'setup-company',
    code: '#go/setup-company',
    section: 'settings',
    subTab: 'business',
    focusId: 'company-profile-card',
    guideTopic: 'start',
    labelEn: 'Business & Tax Defaults',
    labelNe: 'व्यवसाय र कर सेटिङ',
    summaryEn: 'Edit business PAN/VAT, active Nepali date, tax slab year, or start clean books.',
    summaryNe: 'कम्पनीको PAN/VAT, नेपाली मिति र नयाँ सफा खाता सेटअप गर्नुहोस्।',
  },
  profile: {
    slug: 'profile',
    code: '#go/profile',
    section: 'settings',
    subTab: 'profile',
    focusId: 'account-profile-card',
    guideTopic: 'start',
    labelEn: 'Profile & Preferences',
    labelNe: 'प्रोफाइल र प्राथमिकता',
    summaryEn: 'Update operator display name, theme, language, and active workspace.',
    summaryNe: 'अपरेटर नाम, थिम, भाषा र सक्रिय कार्यक्षेत्र व्यवस्थापन गर्नुहोस्।',
  },
  'print-settings': {
    slug: 'print-settings',
    code: '#go/print-settings',
    section: 'settings',
    subTab: 'print',
    focusId: 'print-settings-card',
    guideTopic: 'sales',
    labelEn: 'Print, QR & Receipts',
    labelNe: 'प्रिन्ट, QR र रसिद',
    summaryEn: 'Configure default A4/A5/thermal layout, branding logo, stamp, and QR details.',
    summaryNe: 'A4/A5/थर्मल साइज, लोगो, छाप र QR रसिद विवरण सेट गर्नुहोस्।',
  },
  'security-pin': {
    slug: 'security-pin',
    code: '#go/security-pin',
    section: 'settings',
    subTab: 'security',
    focusId: 'security-pin-card',
    guideTopic: 'safety',
    labelEn: 'Security, PIN & Staff Roles',
    labelNe: 'सुरक्षा, PIN र भूमिका',
    summaryEn: 'Manage PIN lock, idle auto-lock timeout, and Owner/Accountant/Cashier/Auditor roles.',
    summaryNe: 'PIN लक, स्वतः लक समय र कर्मचारी भूमिकाहरू व्यवस्थापन गर्नुहोस्।',
  },
  'pos-sale': {
    slug: 'pos-sale',
    code: '#go/pos-sale',
    section: 'pos',
    subTab: 'pos',
    focusId: 'pos-cart-card',
    guideTopic: 'sales',
    labelEn: 'Quick POS Counter',
    labelNe: 'छिटो POS काउन्टर',
    summaryEn: 'Tap items to bill retail customers fast with 13% VAT and 80mm thermal receipts.',
    summaryNe: 'सामान छानेर १३% भ्याट र ८० मिमि थर्मल रसिद सहित छिटो बिल काट्नुहोस्।',
  },
  'stock-adjust': {
    slug: 'stock-adjust',
    code: '#go/stock-adjust',
    section: 'pos',
    subTab: 'stock',
    focusId: 'stock-master-card',
    guideTopic: 'inventory',
    labelEn: 'Stock Master & Adjustments',
    labelNe: 'स्टक र मौज्दात समायोजन',
    summaryEn: 'Add SKUs, monitor low stock, check batch expiry (FEFO), or write off wastage.',
    summaryNe: 'नयाँ सामान थप्नुहोस्, म्याद जाँच (FEFO) र नोक्सानी समायोजन गर्नुहोस्।',
  },
  'tax-invoice': {
    slug: 'tax-invoice',
    code: '#go/tax-invoice',
    section: 'invoices',
    subTab: 'register',
    focusId: 'invoices-register-card',
    guideTopic: 'sales',
    labelEn: 'Tax Invoices & Credit Notes',
    labelNe: 'कर बीजक र क्रेडिट नोट',
    summaryEn: 'Search bills, print Original/Copy receipts, or reverse mistakes with Credit Notes.',
    summaryNe: 'बिल खोज्नुहोस्, प्रतिलिपि छाप्नुहोस् वा क्रेडिट नोट मार्फत फिर्ता गर्नुहोस्।',
  },
  'new-invoice': {
    slug: 'new-invoice',
    code: '#go/new-invoice',
    section: 'invoices',
    openNewInvoice: true,
    guideTopic: 'sales',
    labelEn: 'Issue New Tax Invoice',
    labelNe: 'नयाँ कर बीजक जारी',
    summaryEn: 'Open the full multi-line B2B/B2C VAT invoice form immediately.',
    summaryNe: 'तुरुन्तै नयाँ भ्याट बिल फारम खोल्नुहोस्।',
  },
  'udharo-settle': {
    slug: 'udharo-settle',
    code: '#go/udharo-settle',
    section: 'udharo',
    subTab: 'settlement',
    focusId: 'udharo-settlement-card',
    guideTopic: 'udharo',
    labelEn: 'Udharo Settlements & Aging',
    labelNe: 'उधारो असुली र बक्यौता',
    summaryEn: 'Collect cash/QR payments from customers, pay suppliers, and inspect 30/60/90-day aging.',
    summaryNe: 'ग्राहकबाट उधारो उठाउनुहोस् र ३०/६०/९० दिनको बक्यौता हेर्नुहोस्।',
  },
  'party-master': {
    slug: 'party-master',
    code: '#go/party-master',
    section: 'udharo',
    subTab: 'parties',
    focusId: 'party-directory-card',
    guideTopic: 'udharo',
    labelEn: 'Customers, Suppliers & Statements',
    labelNe: 'ग्राहक, साहु र स्टेटमेन्ट',
    summaryEn: 'Add/edit PAN/VAT parties, set credit limits, and print full Party Statements.',
    summaryNe: 'पार्टी विवरण, उधारो सीमा र स्टेटमेन्ट हेर्नुहोस् वा छाप्नुहोस्।',
  },
  'bank-recon': {
    slug: 'bank-recon',
    code: '#go/bank-recon',
    section: 'udharo',
    subTab: 'bank',
    focusId: 'bank-recon-card',
    guideTopic: 'udharo',
    labelEn: 'Fonepay / QR & Bank Recon',
    labelNe: 'फोनपे / क्यूआर र बैंक मिलान',
    summaryEn: 'Match QR/bank settlements against invoices and automatically expense MDR fees.',
    summaryNe: 'क्यूआर भुक्तानीलाई बिलसँग मिलाउनुहोस् र बैंक शुल्क खर्च लेख्नुहोस्।',
  },
  'bill-tds': {
    slug: 'bill-tds',
    code: '#go/bill-tds',
    section: 'purchases',
    subTab: 'bills',
    focusId: 'purchase-entry-card',
    guideTopic: 'purchases',
    labelEn: 'Purchases, Expenses & Debit Notes',
    labelNe: 'खरिद, खर्च र डेबिट नोट',
    summaryEn: 'Log supplier VAT bills, auto-compute 1.5%/15%/10% TDS, and return defective stock.',
    summaryNe: 'साहुको बिल, TDS कटौती र खरिद फिर्ता (डेबिट नोट) दर्ता गर्नुहोस्।',
  },
  'tds-challan': {
    slug: 'tds-challan',
    code: '#go/tds-challan',
    section: 'purchases',
    subTab: 'challan',
    focusId: 'tds-deposit-card',
    guideTopic: 'purchases',
    labelEn: 'TDS & SSF Deposit Challan',
    labelNe: 'TDS र SSF दाखिला',
    summaryEn: 'Deposit withheld vendor, rent, and salary TDS plus SSF before the 25th BS deadline.',
    summaryNe: 'अर्को महिनाको २५ गते भित्र बाँकी TDS र SSF दाखिला गर्नुहोस्।',
  },
  'payroll-run': {
    slug: 'payroll-run',
    code: '#go/payroll-run',
    section: 'purchases',
    subTab: 'payroll',
    focusId: 'payroll-engine-card',
    guideTopic: 'payroll_assets',
    labelEn: 'Monthly Payroll & Salary Tax',
    labelNe: 'मासिक तलब र आयकर',
    summaryEn: 'Compute monthly salary TDS using FY 2083/84 unified or 2082/83 classic slabs.',
    summaryNe: 'कर्मचारीको तलब, SSF र आयकर स्ल्याब अनुसार मासिक तलब पोस्ट गर्नुहोस्।',
  },
  maskebari: {
    slug: 'maskebari',
    code: '#go/maskebari',
    section: 'reports',
    subTab: 'maskebari',
    focusId: 'vat-maskebari-card',
    guideTopic: 'reports',
    labelEn: 'Monthly BS VAT Maskebari & Annex 13',
    labelNe: 'मासिक भ्याट मास्केबारी र अनुसूची १३',
    summaryEn: 'Filter Bikri/Kharid Khata by Nepali month and review >= NPR 1 Lakh Annex 13 parties.',
    summaryNe: 'नेपाली महिना अनुसार बिक्री/खरिद खाता र १ लाख माथिको अनुसूची १३ हेर्नुहोस्।',
  },
  'khata-reports': {
    slug: 'khata-reports',
    code: '#go/khata-reports',
    section: 'reports',
    subTab: 'ledger',
    focusId: 'gl-reports-card',
    guideTopic: 'reports',
    labelEn: 'Account Khata, Trial Balance & P&L',
    labelNe: 'खाता बही, ट्रायल ब्यालेन्स र नाफा-नोक्सान',
    summaryEn: 'Drill into any GL account running balance, create custom accounts, and view Balance Sheet.',
    summaryNe: 'प्रत्येक खाताको चलनचल्ती बाँकी, नयाँ खाता र वासलात हेर्नुहोस्।',
  },
  'asset-pool': {
    slug: 'asset-pool',
    code: '#go/asset-pool',
    section: 'reports',
    subTab: 'assets',
    focusId: 'fixed-assets-card',
    guideTopic: 'payroll_assets',
    labelEn: 'Schedule 2 Fixed Assets & Disposal',
    labelNe: 'अनुसूची २ स्थिर सम्पत्ति र ह्रासकट्टी',
    summaryEn: 'Add Pools A–E assets, run annual tax depreciation once per FY, or sell/dispose assets.',
    summaryNe: 'स्थिर सम्पत्ति थप्नुहोस्, वार्षिक ह्रासकट्टी कटाउनुहोस् वा सम्पत्ति बिक्री गर्नुहोस्।',
  },
  'year-end': {
    slug: 'year-end',
    code: '#go/year-end',
    section: 'reports',
    subTab: 'closing',
    focusId: 'year-end-closing-card',
    guideTopic: 'safety',
    labelEn: 'Year-End Closing & Manual Journals',
    labelNe: 'आर्थिक वर्ष बन्द र म्यानुअल भौचर',
    summaryEn: 'Post double-entry adjustment vouchers and close Ashadh 31 books into Shrawan 1.',
    summaryNe: 'असार मसान्तमा खाता बन्द गरी साउन १ को नयाँ वर्षमा सार्नुहोस्।',
  },
  'backup-restore': {
    slug: 'backup-restore',
    code: '#go/backup-restore',
    section: 'settings',
    subTab: 'sync',
    focusId: 'backup-restore-card',
    guideTopic: 'safety',
    labelEn: 'Sync, Backup & Restore',
    labelNe: 'सिङ्क, ब्याकअप र रिस्टोर',
    summaryEn: 'Export encrypted backups, restore verified books, or sync with your own server.',
    summaryNe: 'इन्क्रिप्टेड ब्याकअप डाउनलोड, प्रमाणित रिस्टोर वा आफ्नै सर्भर सिङ्क गर्नुहोस्।',
  },
  'ask-advisor': {
    slug: 'ask-advisor',
    code: '#go/ask-advisor',
    section: 'advisor',
    focusId: 'tax-advisor-card',
    guideTopic: 'reports',
    labelEn: 'Automation & Compliance Hub',
    labelNe: 'स्वचालन तथा अनुपालन केन्द्र',
    summaryEn: 'Run deterministic audits, recurring vouchers, local backup snapshots, and offline Nepal tax checks.',
    summaryNe: 'अफलाइन अडिट, नियमित भौचर, स्थानीय ब्याकअप भल्ट र नेपाल कर नियम जाँच गर्नुहोस्।',
  },
  gates: {
    slug: 'gates',
    code: '#go/gates',
    section: 'gates',
    subTab: 'vehicles',
    guideTopic: 'inventory',
    labelEn: 'Gates, Vehicle Entry & Dispatch',
    labelNe: 'गेट, सवारी दर्ता र चलानी',
    summaryEn: 'Manage inward/outward vehicle logs, gate passes, delivery challans, and VCTS compliance.',
    summaryNe: 'भित्र/बाहिर सवारी दर्ता, गेटपास, चलानी र VCTS विवरण व्यवस्थापन गर्नुहोस्।',
  },
  'vehicle-log': {
    slug: 'vehicle-log',
    code: '#go/vehicle-log',
    section: 'gates',
    subTab: 'vehicles',
    guideTopic: 'inventory',
    labelEn: 'Vehicle Entry Register',
    labelNe: 'सवारी दर्ता पुस्तिका',
    summaryEn: 'Log inward and outward vehicles, driver info, weighbridge weights, and linked documents.',
    summaryNe: 'सवारी साधन, चालक, तौल र सम्बन्धित बिल/चलानी दर्ता गर्नुहोस्।',
  },
  'vcts-queue': {
    slug: 'vcts-queue',
    code: '#go/vcts-queue',
    section: 'gates',
    subTab: 'vcts',
    guideTopic: 'safety',
    labelEn: 'Nepal VCTS Consignment Queue',
    labelNe: 'नेपाल VCTS ढुवानी सूची',
    summaryEn: 'Validate mandatory DRI fields, multi-drop order, and copy VCTS payloads before dispatch.',
    summaryNe: 'राजस्व अनुसन्धान विभागको VCTS विवरण जाँच गरी कपी वा ट्र्याक गर्नुहोस्।',
  },
  operations: {
    slug: 'operations',
    code: '#go/operations',
    section: 'operations',
    subTab: 'petrol',
    guideTopic: 'inventory',
    labelEn: 'Plugins & Operations Hub',
    labelNe: 'प्लगइन र अपरेसन केन्द्र',
    summaryEn: 'Petrol pump shifts, fleet fuel logs, construction projects, restaurant KOT orders, batch traceability, and daily-life plugins.',
    summaryNe: 'पेट्रोल पम्प, इन्धन खपत, निर्माण प्रोजेक्ट, रेस्टुरेन्ट अर्डर, ब्याच ट्रेसबिलिटी र दैनिक व्यवसाय प्लगइनहरू।',
  },
};

export interface NavigationIntent {
  section: NavSection;
  subTab?: string;
  focusId?: string;
  openNewInvoice?: boolean;
  guideTopic?: GuideTopicId;
  fromGuide?: boolean;
  nonce: number;
}

export function resolveShortLink(slug: ShortLinkSlug, fromGuide = true): NavigationIntent {
  const target = SHORT_LINK_REGISTRY[slug] ?? SHORT_LINK_REGISTRY.overview;
  return {
    section: target.section,
    subTab: target.subTab,
    focusId: target.focusId,
    openNewInvoice: target.openNewInvoice,
    fromGuide,
    nonce: Date.now(),
  };
}

export function parseKoshHash(hash: string): NavigationIntent | null {
  const cleaned = hash.replace(/^#/, '').trim();
  if (!cleaned) return null;

  if (cleaned.startsWith('go/')) {
    const slugPart = cleaned.slice(3).split('?')[0] as ShortLinkSlug;
    if (slugPart in SHORT_LINK_REGISTRY) {
      return resolveShortLink(slugPart, false);
    }
  }

  if (cleaned.startsWith('guide/')) {
    const topicPart = cleaned.slice(6).split('?')[0] as GuideTopicId;
    return {
      section: 'architecture',
      guideTopic: topicPart,
      nonce: Date.now(),
    };
  }

  return null;
}

export function getShortLinkLabel(target: ShortLinkTarget, language: Language): string {
  return language === 'ne' ? target.labelNe : target.labelEn;
}
