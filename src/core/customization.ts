/**
 * Business-mode presets, Invoice/Receipt Designer defaults, multi-tier price resolution,
 * custom field sanitizers, share template interpolation, and cashier guardrails.
 * Pure, DOM-free module so it can be unit-tested in Node and used in print/UI views.
 */

import { roundPaisa } from './ledger/constantsAndGuards';
import type { StaffRole } from './security';
import type {
  BusinessModePreset,
  CompanyProfile,
  CustomFieldDefinition,
  CustomFieldEntity,
  InventoryItem,
  InvoiceAccentTone,
  InvoiceDesignConfig,
  Party,
  PriceTier,
  PrintFormatPreset,
  ShareTemplateConfig,
  StaffGuardrailsConfig,
} from './types';

export interface BusinessModeProfile {
  id: BusinessModePreset;
  labelEn: string;
  labelNe: string;
  summaryEn: string;
  summaryNe: string;
  recommendedPrintFormat: PrintFormatPreset;
  recommendedPluginIds: readonly string[];
  features: {
    showPosCounter: boolean;
    showBatchExpiry: boolean;
    showAltUnits: boolean;
    showPriceTiers: boolean;
    showQuotations: boolean;
    showPoGrn: boolean;
    showGodowns: boolean;
    showProjectTags: boolean;
    emphasizeGenericSalt: boolean;
    emphasizeRackLocation: boolean;
  };
}

export const BUSINESS_MODE_PRESETS: Record<BusinessModePreset, BusinessModeProfile> = {
  ALL: {
    id: 'ALL',
    labelEn: 'All-Rounder (Full Suite)',
    labelNe: 'सम्पूर्ण (सबै सुविधा)',
    summaryEn: 'Shows every module: POS, batches, wholesale tiers, PO/GRN, godowns & full IRD compliance.',
    summaryNe: 'सबै मोड्युल देखिने: POS, ब्याच, थोक दर, PO/GRN, गोदाम र पूर्ण IRD अनुपालन।',
    recommendedPrintFormat: 'a4',
    recommendedPluginIds: [
      'plug-nepal-qr-settlements',
      'plug-pharmacy-fefo-guard',
      'plug-wholesale-godown-audit',
      'plug-fy2083-salary-guard',
    ],
    features: {
      showPosCounter: true,
      showBatchExpiry: true,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: true,
      showPoGrn: true,
      showGodowns: true,
      showProjectTags: true,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: true,
    },
  },
  KIRANA_RETAIL: {
    id: 'KIRANA_RETAIL',
    labelEn: 'Kirana & Mini-Mart Retail',
    labelNe: 'किराना तथा खुद्रा पसल',
    summaryEn: 'Streamlined for barcode counter billing, 80mm/58mm thermal receipts, daily Udharo & QR recon.',
    summaryNe: 'बारकोड POS, ८० मिमी रसिद, दैनिक उधारो र QR मिलानका लागि सरल बनाइएको।',
    recommendedPrintFormat: '80mm',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-fy2083-salary-guard'],
    features: {
      showPosCounter: true,
      showBatchExpiry: false,
      showAltUnits: true,
      showPriceTiers: false,
      showQuotations: false,
      showPoGrn: false,
      showGodowns: false,
      showProjectTags: false,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: true,
    },
  },
  PHARMACY: {
    id: 'PHARMACY',
    labelEn: 'Pharmacy & Medical Hall',
    labelNe: 'फार्मेसी तथा औषधि पसल',
    summaryEn: 'Highlights FEFO batch & expiry tracking, generic salt names, rack locations, and MRP pricing.',
    summaryNe: 'FEFO ब्याच र म्याद, जेनेरिक नाम, र‍्याक स्थान र MRP बिलिङमा केन्द्रित।',
    recommendedPrintFormat: '80mm',
    recommendedPluginIds: [
      'plug-nepal-qr-settlements',
      'plug-pharmacy-fefo-guard',
      'plug-fy2083-salary-guard',
    ],
    features: {
      showPosCounter: true,
      showBatchExpiry: true,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: false,
      showPoGrn: true,
      showGodowns: false,
      showProjectTags: false,
      emphasizeGenericSalt: true,
      emphasizeRackLocation: true,
    },
  },
  WHOLESALE_HARDWARE: {
    id: 'WHOLESALE_HARDWARE',
    labelEn: 'Wholesale, Distributors & Hardware',
    labelNe: 'थोक बिक्रेता तथा हार्डवेयर',
    summaryEn: 'Focuses on A4/A5 invoices, multi-tier Dealer/Wholesale pricing, bulk packs, PO/GRN, and godowns.',
    summaryNe: 'A4/A5 बिल, डिलर/थोक दर सूची, कार्टुन एकाइ, PO/GRN र बहु-गोदाम स्टकमा केन्द्रित।',
    recommendedPrintFormat: 'a4',
    recommendedPluginIds: [
      'plug-nepal-qr-settlements',
      'plug-wholesale-godown-audit',
      'plug-fy2083-salary-guard',
    ],
    features: {
      showPosCounter: true,
      showBatchExpiry: false,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: true,
      showPoGrn: true,
      showGodowns: true,
      showProjectTags: true,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: true,
    },
  },
  SERVICE_CONTRACTOR: {
    id: 'SERVICE_CONTRACTOR',
    labelEn: 'Consultancy, IT & Contractors',
    labelNe: 'सेवा, परामर्श र ठेक्का व्यवसाय',
    summaryEn: 'Optimized for A4 service invoices, proforma quotations, project tags, TDS compliance, and payroll.',
    summaryNe: 'A4 सेवा बीजक, कोटेसन, प्रोजेक्ट ट्याग, TDS कटौती र तलब व्यवस्थापनका लागि उपयुक्त।',
    recommendedPrintFormat: 'a4',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-fy2083-salary-guard'],
    features: {
      showPosCounter: false,
      showBatchExpiry: false,
      showAltUnits: false,
      showPriceTiers: true,
      showQuotations: true,
      showPoGrn: false,
      showGodowns: false,
      showProjectTags: true,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: false,
    },
  },
  PETROL_PUMP: {
    id: 'PETROL_PUMP',
    labelEn: 'Petrol Pump & Fuel Station',
    labelNe: 'पेट्रोल पम्प र इन्धन स्टेसन',
    summaryEn: 'Nozzle shifts, tank dip shrinkage checks, fleet fuel consumption, credit slips & 80mm receipts.',
    summaryNe: 'नोजल सिफ्ट, ट्याङ्क डिप जाँच, सवारी इन्धन खपत र उधारो कुपन व्यवस्थापन।',
    recommendedPrintFormat: '80mm',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-petrol-pump-ops', 'plug-fleet-fuel-log', 'plug-fy2083-salary-guard'],
    features: {
      showPosCounter: true,
      showBatchExpiry: false,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: false,
      showPoGrn: true,
      showGodowns: true,
      showProjectTags: false,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: false,
    },
  },
  CONSTRUCTION: {
    id: 'CONSTRUCTION',
    labelEn: 'Construction & Infrastructure',
    labelNe: 'निर्माण र ठेक्का परियोजना',
    summaryEn: 'Project sites, BOQ progress, material/fuel logs, daily labor muster rolls & batch traceability.',
    summaryNe: 'साइटअनुसार BOQ प्रगति, सामग्री/इन्धन खर्च, दैनिक ज्याला र ब्याच ट्र्याकिङ।',
    recommendedPrintFormat: 'a4',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-construction-project-track', 'plug-fleet-fuel-log', 'plug-batch-traceability-guard'],
    features: {
      showPosCounter: false,
      showBatchExpiry: false,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: true,
      showPoGrn: true,
      showGodowns: true,
      showProjectTags: true,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: true,
    },
  },
  RESTAURANT_CAFE: {
    id: 'RESTAURANT_CAFE',
    labelEn: 'Restaurant, Cafe & Bakery',
    labelNe: 'रेस्टुरेन्ट, क्याफे र बेकरी',
    summaryEn: 'Table & takeaway orders, KOT kitchen tickets, service charge + 13% VAT & production batch yields.',
    summaryNe: 'टेबुल अर्डर, KOT टिकट, सेवा शुल्क, १३% भ्याट र उत्पादन ब्याच व्यवस्थापन।',
    recommendedPrintFormat: '80mm',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-restaurant-kot-ops', 'plug-bakery-production-yield', 'plug-batch-traceability-guard'],
    features: {
      showPosCounter: true,
      showBatchExpiry: true,
      showAltUnits: true,
      showPriceTiers: false,
      showQuotations: false,
      showPoGrn: true,
      showGodowns: false,
      showProjectTags: false,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: false,
    },
  },
  DAIRY_AGRO: {
    id: 'DAIRY_AGRO',
    labelEn: 'Dairy, Agro & Small Factory',
    labelNe: 'डेरी, कृषि र साना उद्योग',
    summaryEn: 'Milk collection with Fat/SNF pricing, production yield batches & FEFO lot traceability.',
    summaryNe: 'फ्याट/SNF अनुसार दूध दर, उत्पादन ब्याच र FEFO लट ट्र्याकिङ।',
    recommendedPrintFormat: '58mm',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-dairy-fat-snf', 'plug-bakery-production-yield', 'plug-batch-traceability-guard'],
    features: {
      showPosCounter: true,
      showBatchExpiry: true,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: false,
      showPoGrn: true,
      showGodowns: true,
      showProjectTags: false,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: true,
    },
  },
  AUTO_WORKSHOP: {
    id: 'AUTO_WORKSHOP',
    labelEn: 'Auto Workshop & Garage',
    labelNe: 'अटो वर्कसप र ग्यारेज',
    summaryEn: 'Vehicle job cards, odometer tracking, spare parts billing & fuel logs.',
    summaryNe: 'सवारी मर्मत जब कार्ड, ओडोमिटर, पार्ट्स बिलिङ र इन्धन लग।',
    recommendedPrintFormat: 'a5',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-auto-workshop-jobcard', 'plug-fleet-fuel-log'],
    features: {
      showPosCounter: true,
      showBatchExpiry: false,
      showAltUnits: true,
      showPriceTiers: true,
      showQuotations: true,
      showPoGrn: true,
      showGodowns: false,
      showProjectTags: false,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: true,
    },
  },
  CLINIC_DIAGNOSTIC: {
    id: 'CLINIC_DIAGNOSTIC',
    labelEn: 'Clinic & Diagnostic Lab',
    labelNe: 'क्लिनिक र डायग्नोस्टिक ल्याब',
    summaryEn: 'OPD patient tokens, lab tests, FEFO reagent/medicine batches & 5% HST/VAT exemptions.',
    summaryNe: 'बिरामी टोकन, ल्याब परीक्षण, म्याद जाँच र भ्याट छुट बिलिङ।',
    recommendedPrintFormat: 'a5',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-clinic-diagnostic-queue', 'plug-pharmacy-fefo-guard', 'plug-batch-traceability-guard'],
    features: {
      showPosCounter: true,
      showBatchExpiry: true,
      showAltUnits: true,
      showPriceTiers: false,
      showQuotations: false,
      showPoGrn: true,
      showGodowns: false,
      showProjectTags: false,
      emphasizeGenericSalt: true,
      emphasizeRackLocation: true,
    },
  },
  HOTEL_LODGE: {
    id: 'HOTEL_LODGE',
    labelEn: 'Hotel, Homestay & Lodge',
    labelNe: 'होटल, होमस्टे र लज',
    summaryEn: 'Room folios, guest check-ins, restaurant KOT integration & tax invoices.',
    summaryNe: 'कोठा खाता, पाहुना चेक-इन, रेस्टुरेन्ट अर्डर र कर बीजक।',
    recommendedPrintFormat: 'a4',
    recommendedPluginIds: ['plug-nepal-qr-settlements', 'plug-hotel-lodge-folio', 'plug-restaurant-kot-ops'],
    features: {
      showPosCounter: true,
      showBatchExpiry: false,
      showAltUnits: false,
      showPriceTiers: true,
      showQuotations: true,
      showPoGrn: true,
      showGodowns: false,
      showProjectTags: false,
      emphasizeGenericSalt: false,
      emphasizeRackLocation: false,
    },
  },
};

export function getBusinessModeProfile(mode?: BusinessModePreset): BusinessModeProfile {
  if (mode && mode in BUSINESS_MODE_PRESETS) {
    return BUSINESS_MODE_PRESETS[mode];
  }
  return BUSINESS_MODE_PRESETS.ALL;
}

export const DEFAULT_INVOICE_DESIGN: InvoiceDesignConfig = {
  ecoBwMode: false,
  printLanguage: 'bilingual',
  accentTone: 'teal',
  fontScale: 'normal',
  columns: {
    showSku: false,
    showHsCode: false,
    showBatchExpiry: true,
    showDiscount: true,
    showUnit: true,
    showAmountInWords: true,
    showQr: true,
    showStamp: true,
    showBankDetails: true,
  },
  headerTagline: '',
  footerTerms: 'Goods once sold cannot be returned without an IRD Credit Note. E. & O.E.',
};

export function resolveInvoiceDesign(company?: CompanyProfile | null): InvoiceDesignConfig {
  const custom = company?.invoiceDesign;
  const cols = custom?.columns;
  return {
    ecoBwMode: custom?.ecoBwMode ?? DEFAULT_INVOICE_DESIGN.ecoBwMode,
    printLanguage: custom?.printLanguage ?? DEFAULT_INVOICE_DESIGN.printLanguage,
    accentTone: custom?.accentTone ?? DEFAULT_INVOICE_DESIGN.accentTone,
    fontScale: custom?.fontScale ?? DEFAULT_INVOICE_DESIGN.fontScale,
    columns: {
      showSku: cols?.showSku ?? DEFAULT_INVOICE_DESIGN.columns.showSku,
      showHsCode: cols?.showHsCode ?? DEFAULT_INVOICE_DESIGN.columns.showHsCode,
      showBatchExpiry: cols?.showBatchExpiry ?? DEFAULT_INVOICE_DESIGN.columns.showBatchExpiry,
      showDiscount: cols?.showDiscount ?? DEFAULT_INVOICE_DESIGN.columns.showDiscount,
      showUnit: cols?.showUnit ?? DEFAULT_INVOICE_DESIGN.columns.showUnit,
      showAmountInWords: cols?.showAmountInWords ?? DEFAULT_INVOICE_DESIGN.columns.showAmountInWords,
      showQr: cols?.showQr ?? DEFAULT_INVOICE_DESIGN.columns.showQr,
      showStamp: cols?.showStamp ?? DEFAULT_INVOICE_DESIGN.columns.showStamp,
      showBankDetails: cols?.showBankDetails ?? DEFAULT_INVOICE_DESIGN.columns.showBankDetails,
    },
    headerTagline: custom?.headerTagline ?? DEFAULT_INVOICE_DESIGN.headerTagline,
    footerTerms:
      custom?.footerTerms !== undefined ? custom.footerTerms : DEFAULT_INVOICE_DESIGN.footerTerms,
  };
}

export interface AccentStyleTokens {
  headingText: string;
  borderAccent: string;
  tableHeaderBg: string;
  badgeText: string;
}

export function getInvoiceAccentTokens(tone: InvoiceAccentTone, ecoBwMode: boolean): AccentStyleTokens {
  if (ecoBwMode) {
    return {
      headingText: 'text-slate-900',
      borderAccent: 'border-slate-900',
      tableHeaderBg: 'bg-white border-b-2 border-slate-900 text-slate-900',
      badgeText: 'text-slate-900',
    };
  }
  switch (tone) {
    case 'slate':
      return {
        headingText: 'text-slate-800',
        borderAccent: 'border-slate-400',
        tableHeaderBg: 'bg-slate-100 border-b border-slate-300 text-slate-800',
        badgeText: 'text-slate-800',
      };
    case 'indigo':
      return {
        headingText: 'text-indigo-800',
        borderAccent: 'border-indigo-300',
        tableHeaderBg: 'bg-indigo-50 border-b border-indigo-200 text-indigo-900',
        badgeText: 'text-indigo-800',
      };
    case 'amber':
      return {
        headingText: 'text-amber-800',
        borderAccent: 'border-amber-300',
        tableHeaderBg: 'bg-amber-50 border-b border-amber-200 text-amber-900',
        badgeText: 'text-amber-800',
      };
    case 'rose':
      return {
        headingText: 'text-rose-800',
        borderAccent: 'border-rose-300',
        tableHeaderBg: 'bg-rose-50 border-b border-rose-200 text-rose-900',
        badgeText: 'text-rose-800',
      };
    case 'teal':
    default:
      return {
        headingText: 'text-teal-800',
        borderAccent: 'border-teal-300',
        tableHeaderBg: 'bg-slate-50 border-b border-slate-200 text-slate-700',
        badgeText: 'text-teal-800',
      };
  }
}

export const PRICE_TIER_OPTIONS: Array<{ value: PriceTier; labelEn: string; labelNe: string }> = [
  { value: 'RETAIL', labelEn: 'Retail (Default)', labelNe: 'खुद्रा (सामान्य)' },
  { value: 'MRP', labelEn: 'MRP Rate', labelNe: 'अधिकतम खुद्रा (MRP)' },
  { value: 'WHOLESALE', labelEn: 'Wholesale', labelNe: 'थोक दर' },
  { value: 'DEALER', labelEn: 'Dealer / Distributor', labelNe: 'डिलर / वितरक' },
  { value: 'VIP', labelEn: 'VIP / Contract', labelNe: 'विशेष / सम्झौता दर' },
];

export function resolveItemPriceForParty(
  item: Pick<InventoryItem, 'sellingPrice' | 'tierPrices' | 'unit' | 'altUnit' | 'conversionFactor'>,
  party?: Pick<Party, 'priceTier'> | null,
  selectedUnit?: string
): number {
  const tier = party?.priceTier;
  const tierRate = tier && item.tierPrices ? item.tierPrices[tier] : undefined;
  const basePrice =
    typeof tierRate === 'number' && Number.isFinite(tierRate) && tierRate >= 0
      ? tierRate
      : item.sellingPrice;

  if (
    selectedUnit &&
    item.altUnit &&
    item.conversionFactor &&
    item.conversionFactor > 0 &&
    selectedUnit.trim().toLowerCase() === item.altUnit.trim().toLowerCase()
  ) {
    return roundPaisa(basePrice * item.conversionFactor);
  }
  return roundPaisa(basePrice);
}

export function getCustomFieldsForEntity(
  company: Pick<CompanyProfile, 'customFields'> | undefined,
  entity: CustomFieldEntity
): CustomFieldDefinition[] {
  return (company?.customFields ?? []).filter((f) => f.entity === entity);
}

export function sanitizeCustomFieldDefinitions(defs: CustomFieldDefinition[]): CustomFieldDefinition[] {
  const seen = new Set<string>();
  const cleaned: CustomFieldDefinition[] = [];
  for (const def of defs) {
    const label = def.label.trim();
    if (!label) continue;
    const rawId = def.id.trim() || `cf_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    if (seen.has(rawId)) continue;
    seen.add(rawId);
    cleaned.push({
      id: rawId,
      entity: def.entity,
      label,
      ...(def.labelNe?.trim() ? { labelNe: def.labelNe.trim() } : {}),
      ...(def.placeholder?.trim() ? { placeholder: def.placeholder.trim() } : {}),
      showOnPrint: Boolean(def.showOnPrint),
    });
  }
  return cleaned;
}

export function sanitizeCustomFieldValues(
  values: Record<string, string> | undefined
): Record<string, string> | undefined {
  if (!values) return undefined;
  const out: Record<string, string> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(values)) {
    const cleanVal = (v ?? '').trim();
    if (cleanVal) {
      out[k] = cleanVal;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

export const DEFAULT_SHARE_TEMPLATES: Required<ShareTemplateConfig> = {
  invoiceEn: [
    'Tax Invoice {billNo}',
    '{company} (PAN {pan})',
    'Date: {dateBs}',
    'Customer: {party}',
    'Total: {amount}',
    '{bank}',
    'Thank you for your business.',
  ].join('\n'),
  invoiceNe: [
    'कर बीजक: {billNo}',
    '{company} (PAN {pan})',
    'मिति: {dateBs}',
    'ग्राहक: {party}',
    'कुल रकम: {amount}',
    '{bank}',
    'धन्यवाद।',
  ].join('\n'),
  udharoEn: [
    'Udharo reminder - {company}',
    'Dear {party},',
    'Outstanding balance: {amount}',
    '{bank}',
    'Kindly arrange payment at your earliest convenience.',
  ].join('\n'),
  udharoNe: [
    'उधारो स्मरण - {company}',
    'पार्टी: {party}',
    'बाँकी रकम: {amount}',
    '{bank}',
    'कृपया सकेसम्म छिटो भुक्तानी गर्नुहोस्।',
  ].join('\n'),
};

export function interpolateShareTemplate(
  template: string,
  vars: {
    party?: string;
    billNo?: string;
    amount: string;
    dateBs?: string;
    company: string;
    pan: string;
    bankLine?: string;
  }
): string {
  const replaced = template
    .replace(/\{party\}/g, vars.party ?? '')
    .replace(/\{billNo\}/g, vars.billNo ?? '')
    .replace(/\{amount\}/g, vars.amount)
    .replace(/\{dateBs\}/g, vars.dateBs ?? '')
    .replace(/\{company\}/g, vars.company)
    .replace(/\{pan\}/g, vars.pan)
    .replace(/\{bank\}/g, vars.bankLine ?? '');

  return replaced
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

export function checkCashierInvoiceGuardrails(params: {
  role: StaffRole | null | undefined;
  guardrails?: StaffGuardrailsConfig;
  activeDateAd?: string;
  invoiceDateAd: string;
  grossAmount: number;
  discountAmount: number;
}): { ok: true } | { ok: false; error: string } {
  if (params.role !== 'CASHIER' || !params.guardrails) {
    return { ok: true };
  }
  const { maxCashierDiscountPercent, blockCashierBackdate } = params.guardrails;
  if (
    blockCashierBackdate &&
    params.activeDateAd &&
    params.invoiceDateAd < params.activeDateAd
  ) {
    return {
      ok: false,
      error: `Cashier backdating is blocked by store policy. Use active business date (${params.activeDateAd}) or ask an Owner/Accountant.`,
    };
  }
  if (
    typeof maxCashierDiscountPercent === 'number' &&
    Number.isFinite(maxCashierDiscountPercent) &&
    maxCashierDiscountPercent >= 0 &&
    params.grossAmount > 0
  ) {
    const discountPct = (params.discountAmount / params.grossAmount) * 100;
    if (discountPct > maxCashierDiscountPercent + 0.01) {
      return {
        ok: false,
        error: `Cashier discount (${discountPct.toFixed(1)}%) exceeds policy limit (${maxCashierDiscountPercent}%). Ask an Owner or Accountant to approve.`,
      };
    }
  }
  return { ok: true };
}

export function shouldHideCostFromRole(
  role: StaffRole | null | undefined,
  guardrails?: StaffGuardrailsConfig
): boolean {
  return role === 'CASHIER' && Boolean(guardrails?.hideCostAndMarginFromCashier);
}
