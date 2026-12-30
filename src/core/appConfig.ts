import {
  Banknote,
  FileText,
  Landmark,
  Package,
  Puzzle,
  Receipt,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react';
import type { QuickAction } from '../components/QuickActions';
import type { NavSection } from './navigation';

export const CREATE_ACTIONS: (QuickAction & { section: NavSection })[] = [
  { slug: 'new-invoice', icon: FileText, en: 'New Tax Invoice', ne: 'नयाँ कर बीजक', section: 'invoices' },
  { slug: 'pos-sale', icon: ShoppingBag, en: 'POS Sale', ne: 'पोस बिक्री', section: 'pos' },
  { slug: 'stock-adjust', icon: Package, en: 'Stock & SKUs', ne: 'स्टक र सामान', section: 'pos' },
  { slug: 'party-master', icon: Users, en: 'Add Party', ne: 'पार्टी थप्नुहोस्', section: 'udharo' },
  { slug: 'bill-tds', icon: Receipt, en: 'Record Purchase', ne: 'खरिद राख्नुहोस्', section: 'purchases' },
  { slug: 'payroll-run', icon: Banknote, en: 'Run Payroll', ne: 'तलब चलाउनुहोस्', section: 'purchases' },
  { slug: 'bank-recon', icon: Landmark, en: 'Bank Recon', ne: 'बैंक मिलान', section: 'udharo' },
  { slug: 'vehicle-log', icon: Truck, en: 'Vehicle & Gates', ne: 'सवारी र गेट', section: 'gates' },
  { slug: 'operations', icon: Puzzle, en: 'Plugins & Ops', ne: 'प्लगइन र अपरेसन', section: 'operations' },
];

export type ShortcutCategory = 'navigation' | 'actions' | 'system';

export interface KeyboardShortcutDefinition {
  key: string;
  category: ShortcutCategory;
  en: string;
  ne: string;
  keywords?: string;
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcutDefinition[] = [
  // Navigation — chorded (G then key) & direct Alt+number
  { key: 'G O', category: 'navigation', en: 'Go to Overview dashboard', ne: 'अवलोकन ड्यासबोर्डमा जानुहोस्', keywords: 'home summary kpi alt+1' },
  { key: 'G P', category: 'navigation', en: 'Go to Inventory & POS quick-bill', ne: 'स्टक र POS बिलिङमा जानुहोस्', keywords: 'stock sku items alt+2' },
  { key: 'G I', category: 'navigation', en: 'Go to Tax Invoices & Credit Notes', ne: 'कर बीजक र क्रेडिट नोटमा जानुहोस्', keywords: 'sales vat bill alt+3' },
  { key: 'G T', category: 'navigation', en: 'Go to Gates, Challans & Dispatch', ne: 'गेट, चलानी र डिस्प्याचमा जानुहोस्', keywords: 'vehicle vcts gatepass alt+4' },
  { key: 'G U', category: 'navigation', en: 'Go to Udharo, Parties & PDCs', ne: 'उधारो, पार्टी र PDC मा जानुहोस्', keywords: 'khata customer bank recon alt+5' },
  { key: 'G B', category: 'navigation', en: 'Go to Purchases, TDS & Payroll', ne: 'खरिद, TDS र तलबमा जानुहोस्', keywords: 'vendor bill ssf alt+6' },
  { key: 'G R', category: 'navigation', en: 'Go to Financial Reports & Ledgers', ne: 'वित्तीय रिपोर्ट र लेजरमा जानुहोस्', keywords: 'trial balance pnl gl vat book alt+7' },
  { key: 'G C', category: 'navigation', en: 'Go to IRD Compliance & CBMS Queue', ne: 'IRD अनुपालन र CBMS मा जानुहोस्', keywords: 'annex 13 maskebari audit alt+8' },
  { key: 'G A', category: 'navigation', en: 'Go to Automation & Tax Advisor Hub', ne: 'स्वचालन र कर केन्द्रमा जानुहोस्', keywords: 'recurring close checklist alt+9' },
  { key: 'G S', category: 'navigation', en: 'Go to Account & Settings (Owner)', ne: 'खाता र सेटिङमा जानुहोस् (मालिक)', keywords: 'security pin roles backup print' },
  { key: 'Alt+1…9', category: 'navigation', en: 'Jump directly to accounting tab 1–9', ne: 'सीधै लेखा ट्याब १–९ मा जानुहोस्', keywords: 'number tab quick switch' },

  // Actions
  { key: 'N', category: 'actions', en: 'Open New Tax Invoice modal', ne: 'नयाँ कर बीजक फारम खोल्नुहोस्', keywords: 'create bill sale vat' },
  { key: 'P', category: 'actions', en: 'Switch to POS Quick-Bill screen', ne: 'POS तुरुन्त बिलिङमा जानुहोस्', keywords: 'counter sale barcode' },
  { key: 'D', category: 'actions', en: 'Open Daily Sales Summary thermal print', ne: 'दैनिक बिक्री सारांश थर्मल प्रिन्ट खोल्नुहोस्', keywords: '58mm 80mm receipt z-report' },

  // Search & System
  { key: 'Ctrl+K', category: 'system', en: 'Open global search & command palette', ne: 'विश्वव्यापी खोज र कमान्ड प्यालेट खोल्नुहोस्', keywords: 'cmd jump find' },
  { key: '/', category: 'system', en: 'Focus quick lookup / search input', ne: 'छिटो खोज बाकस सक्रिय गर्नुहोस्', keywords: 'filter account sku invoice' },
  { key: '?', category: 'system', en: 'Toggle Keyboard Shortcuts reference', ne: 'किबोर्ड सर्टकट सूची खोल्नुहोस्/बन्द गर्नुहोस्', keywords: 'help hotkeys cheatsheet' },
  { key: 'Esc', category: 'system', en: 'Close open modal, drawer, or chord', ne: 'खुलेको विन्डो वा सर्टकट रद्द गर्नुहोस्', keywords: 'cancel dismiss' },
];
