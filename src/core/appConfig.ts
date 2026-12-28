import {
  Banknote,
  FileText,
  Landmark,
  Package,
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
];

export const KEYBOARD_SHORTCUTS: { key: string; en: string; ne: string }[] = [
  { key: 'Ctrl+K', en: 'Open global search & command palette', ne: 'विश्वव्यापी खोज र कमान्ड प्यालेट खोल्नुहोस्' },
  { key: 'N', en: 'Open New Tax Invoice modal', ne: 'नयाँ कर बीजक फारम खोल्नुहोस्' },
  { key: 'P', en: 'Switch to Inventory & POS Quick-Bill', ne: 'स्टक र POS बिलिङमा जानुहोस्' },
  { key: '/', en: 'Focus search input (invoices or SKUs)', ne: 'खोज बाकस (बीजक वा सामान) सक्रिय गर्नुहोस्' },
  { key: '?', en: 'Toggle this Keyboard Shortcuts dialog', ne: 'किबोर्ड सर्टकट सूची खोल्नुहोस्/बन्द गर्नुहोस्' },
  { key: 'Esc', en: 'Close open modal or mobile drawer', ne: 'खुलेको विन्डो वा मेनु बन्द गर्नुहोस्' },
];
