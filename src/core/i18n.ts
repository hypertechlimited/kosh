import { Language } from './types';

export interface KoshStrings {
  brand: string;
  nav: {
    overview: string;
    invoices: string;
    gates: string;
    operations: string;
    pos: string;
    udharo: string;
    purchases: string;
    reports: string;
    compliance: string;
    advisor: string;
    settings: string;
    help: string;
    architecture: string;
  };
  actions: {
    newInvoice: string;
    quickPos: string;
    syncCbms: string;
    cbmsSynced: string;
    materializedView: string;
    viewAllInvoices: string;
    openKhata: string;
    billVat: string;
    udharo: string;
    logTds: string;
    shortcuts: string;
    backToEncyclopedia: string;
    openGuide: string;
    businessSetup: string;
  };
  kpi: {
    netSales: string;
    netVat: string;
    udharoReceivable: string;
    pendingTds: string;
    gross: string;
    returns: string;
    output: string;
    input: string;
    cashBank: string;
    pendingDeposits: string;
    ssfDue: string;
  };
  status: {
    offlineBanner: string;
    offlineSub: string;
    integrityTitle: string;
    trialBalance: string;
    balanced: string;
    unbalanced: string;
    auditChain: string;
    verified: string;
    cbmsQueue: string;
    pendingSync: string;
    synced: string;
    reversedCn: string;
    storageWarning: string;
  };
  sections: {
    recentInvoices: string;
    immutableSalesDesc: string;
    udharoDue: string;
    activeReceivables: string;
  };
}

export const KOSH_I18N: Record<Language, KoshStrings> = {
  en: {
    brand: 'Kosh',
    nav: {
      overview: 'Overview',
      invoices: 'Tax Invoices',
      gates: 'Gates & Dispatch',
      operations: 'Plugins & Ops',
      pos: 'Inventory & POS',
      udharo: 'Udharo & Parties',
      purchases: 'Purchases & TDS',
      reports: 'Reports & Annex 13',
      compliance: 'IRD Compliance',
      advisor: 'Automation Hub',
      settings: 'Account & Settings',
      help: 'Help & Guide',
      architecture: 'Architecture & Guide',
    },
    actions: {
      newInvoice: 'New Tax Invoice',
      quickPos: 'POS Quick-Bill',
      syncCbms: 'Sync CBMS Queue',
      cbmsSynced: 'CBMS Synced',
      materializedView: 'Materialized View',
      viewAllInvoices: 'View all invoices',
      openKhata: 'Open Khata',
      billVat: 'Bill VAT',
      udharo: 'Udharo',
      logTds: 'Log TDS',
      shortcuts: 'Shortcuts',
      backToEncyclopedia: 'Back to Encyclopedia',
      openGuide: 'Open Encyclopedia',
      businessSetup: 'Business Setup',
    },
    kpi: {
      netSales: 'Net Sales',
      netVat: 'Net VAT Payable (13%)',
      udharoReceivable: 'Udharo Receivable',
      pendingTds: 'Pending TDS & SSF',
      gross: 'Gross',
      returns: 'Returns',
      output: 'Output',
      input: 'Input',
      cashBank: 'Cash & Bank',
      pendingDeposits: 'pending deposit(s) due 25th',
      ssfDue: 'SSF/PF',
    },
    status: {
      offlineBanner: 'Offline Mode — All invoices, POS bills, Udharo entries, and ledgers save locally and queue for CBMS sync.',
      offlineSub: 'Offline-First Local Ledger',
      integrityTitle: 'IRD Ledger Integrity & CBMS Queue',
      trialBalance: 'Trial Balance',
      balanced: 'Balanced',
      unbalanced: 'Unbalanced',
      auditChain: 'Audit Chain',
      verified: 'Verified',
      cbmsQueue: 'CBMS Queue',
      pendingSync: 'Pending Sync',
      synced: 'Synced',
      reversedCn: 'Reversed (CN)',
      storageWarning: 'Browser storage save warning — export an offline JSON backup to protect your ledger.',
    },
    sections: {
      recentInvoices: 'Recent Tax Invoices',
      immutableSalesDesc: 'Immutable sales register',
      udharoDue: 'Udharo Collections Due',
      activeReceivables: 'Active party receivables',
    },
  },
  ne: {
    brand: 'कोष',
    nav: {
      overview: 'मुख्य विवरण',
      invoices: 'कर बीजक (VAT)',
      gates: 'गेट र चलानी',
      operations: 'प्लगइन र अपरेसन',
      pos: 'स्टक र POS बिलिङ',
      udharo: 'उधारो र असामी',
      purchases: 'खरिद र TDS',
      reports: 'रिपोर्ट र अनुसूची १३',
      compliance: 'IRD अनुपालन',
      advisor: 'स्वचालन केन्द्र',
      settings: 'खाता र सेटिङ',
      help: 'सहायता र गाइड',
      architecture: 'संरचना र गाइड',
    },
    actions: {
      newInvoice: 'नयाँ कर बीजक',
      quickPos: 'छिटो POS बिल',
      syncCbms: 'CBMS सिंक गर्नुहोस्',
      cbmsSynced: 'CBMS सिंक भयो',
      materializedView: 'मटेरियलाइज्ड भ्यू',
      viewAllInvoices: 'सबै बीजक हेर्नुहोस्',
      openKhata: 'खाता खोल्नुहोस्',
      billVat: 'भ्याट बिल',
      udharo: 'उधारो',
      logTds: 'TDS दर्ता',
      shortcuts: 'सर्टकट',
      backToEncyclopedia: 'विश्वकोशमा फर्कनुहोस्',
      openGuide: 'गाइड र विश्वकोश',
      businessSetup: 'व्यवसाय सेटअप',
    },
    kpi: {
      netSales: 'खुद बिक्री',
      netVat: 'तिर्नुपर्ने भ्याट (१३%)',
      udharoReceivable: 'उधारो उठ्नुपर्ने',
      pendingTds: 'बाँकी TDS र SSF',
      gross: 'कुल बिक्री',
      returns: 'फिर्ता',
      output: 'बिक्री भ्याट',
      input: 'खरिद भ्याट',
      cashBank: 'नगद र बैंक',
      pendingDeposits: 'दाखिला बाँकी (२५ गते भित्र)',
      ssfDue: 'SSF/PF',
    },
    status: {
      offlineBanner: 'अफलाइन मोड — सबै बीजक, POS बिल र उधारो खाता स्थानीय रूपमा सुरक्षित भई CBMS लाममा बस्यो।',
      offlineSub: 'अफलाइन-फर्स्ट स्थानीय खाता',
      integrityTitle: 'IRD खाता शुद्धता र CBMS अवस्था',
      trialBalance: 'सन्तुलन परीक्षण',
      balanced: 'सन्तुलित',
      unbalanced: 'असन्तुलित',
      auditChain: 'अडिट चेन',
      verified: 'प्रमाणित',
      cbmsQueue: 'CBMS लाम',
      pendingSync: 'सिंक बाँकी',
      synced: 'सिंक भयो',
      reversedCn: 'क्रेडिट नोट रद्द',
      storageWarning: 'ब्राउजरमा सुरक्षित गर्न समस्या देखियो — कृपया अफलाइन JSON ब्याकअप डाउनलोड गर्नुहोस्।',
    },
    sections: {
      recentInvoices: 'पछिल्ला कर बीजकहरू',
      immutableSalesDesc: 'अपरिवर्तनीय बिक्री खाता',
      udharoDue: 'उधारो उठ्नुपर्ने विवरण',
      activeReceivables: 'सक्रिय ग्राहक बाँकी',
    },
  },
};

export function tx(language: Language, en: string, ne: string): string {
  return language === 'ne' ? ne : en;
}

