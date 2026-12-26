import {
  Compass,
  FileText,
  Layers,
  Package,
  Receipt,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { GuideTopicId, ShortLinkSlug } from '../core/navigation';

export interface ManualStep {
  titleEn: string;
  titleNe: string;
  detailEn: string;
  detailNe: string;
  shortLink: ShortLinkSlug;
}

export interface ManualRule {
  labelEn: string;
  labelNe: string;
  explainEn: string;
  explainNe: string;
}

export interface ManualDoDont {
  doEn: string;
  doNe: string;
  dontEn: string;
  dontNe: string;
}

export interface ManualGlLine {
  side: 'DR' | 'CR';
  accountCode: string;
  accountNameEn: string;
  accountNameNe: string;
  noteEn: string;
  noteNe: string;
}

export interface ManualChapter {
  id: GuideTopicId;
  order: number;
  icon: typeof Compass;
  actionTitleEn: string;
  actionTitleNe: string;
  shortTitleEn: string;
  shortTitleNe: string;
  roleEn: string;
  roleNe: string;
  timeEn: string;
  timeNe: string;
  glFocus: string;
  summaryEn: string;
  summaryNe: string;
  whyItMattersEn: string;
  whyItMattersNe: string;
  steps: ManualStep[];
  dosAndDonts: ManualDoDont[];
  glImpact: ManualGlLine[];
  rules: ManualRule[];
  edgeCasesEn: string[];
  edgeCasesNe: string[];
  primaryLinks: ShortLinkSlug[];
}

export const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: 'start',
    order: 1,
    icon: Compass,
    actionTitleEn: 'Set Up Your Shop & Daily Routine',
    actionTitleNe: 'पसल सेटअप र दैनिक काम',
    shortTitleEn: 'Setup & Routine',
    shortTitleNe: 'सेटअप र दैनिकी',
    roleEn: 'Owner',
    roleNe: 'मालिक',
    timeEn: '5m',
    timeNe: '५ मि.',
    glFocus: '1010 · 1020 · 3010',
    summaryEn: 'Offline-first Nepal accounting. Register your PAN/VAT, set Fiscal Year, and run daily billing, Udharo, and backups.',
    summaryNe: 'अफलाइन नेपाल लेखा। PAN/VAT र आर्थिक वर्ष राखेर दैनिक बिलिङ, उधारो र ब्याकअप चलाउनुहोस्।',
    whyItMattersEn: 'Every entry posts balanced Debit/Credit lines so personal cash and shop books never mix.',
    whyItMattersNe: 'हरेक प्रविष्टिले डेबिट र क्रेडिट दुवै लेख्छ, त्यसैले हिसाब कहिल्यै मिसिँदैन।',
    steps: [
      { titleEn: 'Register PAN & opening Cash/Bank', titleNe: 'PAN र सुरु मौज्दात', detailEn: 'Enter legal name, 9-digit PAN/VAT, and opening balances.', detailNe: 'नाम, ९-अंक PAN र सुरुवाती नगद/बैंक राख्नुहोस्।', shortLink: 'setup-company' },
      { titleEn: 'Check Overview daily', titleNe: 'ड्यासबोर्ड जाँच', detailEn: 'Track sales, 13% VAT, Udharo due, and 25th-of-month deadlines.', detailNe: 'बिक्री, भ्याट, उधारो र २५ गतेको म्याद हेर्नुहोस्।', shortLink: 'overview' },
      { titleEn: 'Export backup at closing', titleNe: 'दैनिक ब्याकअप', detailEn: 'Save portable JSON/encrypted backups before swapping devices.', detailNe: 'दिनको अन्त्यमा सुरक्षित ब्याकअप डाउनलोड गर्नुहोस्।', shortLink: 'backup-restore' },
    ],
    dosAndDonts: [
      { doEn: 'Confirm active BS Fiscal Year before issuing real bills.', doNe: 'वास्तविक बिलअघि सही आर्थिक वर्ष जाँच्नुहोस्।', dontEn: 'Do not leave default/empty company details.', dontNe: 'कम्पनी विवरण खाली नछोड्नुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1010/1020', accountNameEn: 'Cash / Bank', accountNameNe: 'नगद / बैंक', noteEn: 'Opening liquidity', noteNe: 'सुरुवाती मौज्दात' },
      { side: 'CR', accountCode: '3010', accountNameEn: 'Owner Capital', accountNameNe: 'सञ्चालक पूँजी', noteEn: 'Assets = Equity', noteNe: 'सम्पत्ति र पूँजी सन्तुलन' },
    ],
    rules: [
      { labelEn: 'Shortcuts', labelNe: 'सर्टकट', explainEn: 'N new invoice · P POS · Ctrl+K search · ? help.', explainNe: 'N नयाँ बिल · P POS · Ctrl+K खोज · ? मद्दत।' },
      { labelEn: 'Nepal FY', labelNe: 'आर्थिक वर्ष', explainEn: 'Shrawan 1 to Ashadh End, auto-assigned from BS date.', explainNe: 'साउन १–असार मसान्त, मितिबाट स्वतः छानिन्छ।' },
    ],
    edgeCasesEn: ['Restore latest JSON backup when moving to another device.'],
    edgeCasesNe: ['अर्को उपकरणमा सार्दा पछिल्लो JSON ब्याकअप रिस्टोर गर्नुहोस्।'],
    primaryLinks: ['setup-company', 'overview', 'pos-sale'],
  },
  {
    id: 'sales',
    order: 2,
    icon: FileText,
    actionTitleEn: 'VAT Bills, POS & Credit Notes',
    actionTitleNe: 'भ्याट बिल, POS र क्रेडिट नोट',
    shortTitleEn: 'Sales & VAT',
    shortTitleNe: 'बिक्री र भ्याट',
    roleEn: 'Cashier / Accountant',
    roleNe: 'क्यासियर / लेखापाल',
    timeEn: '2m',
    timeNe: '२ मि.',
    glFocus: '1010/1100 · 4010 · 2100',
    summaryEn: 'Issue sequential POS slips and B2B 13% VAT invoices. Issued bills are locked—reverse mistakes with a Credit Note.',
    summaryNe: 'क्रमिक POS रसिद र भ्याट बिल काट्नुहोस्। जारी बिल सच्याउन क्रेडिट नोट प्रयोग गर्नुहोस्।',
    whyItMattersEn: 'Keeps unbroken IRD sequences and stamps ORIGINAL vs COPY OF ORIGINAL automatically.',
    whyItMattersNe: 'बिल क्रम टुट्दैन र ORIGINAL / COPY OF ORIGINAL स्वतः छापिन्छ।',
    steps: [
      { titleEn: 'Bill walk-ins in POS', titleNe: 'POS खुद्रा बिल', detailEn: 'Pick Cash, QR, or Udharo and print 80mm/A4 receipts.', detailNe: 'नगद/QR/उधारो छानेर थर्मल वा A4 रसिद छाप्नुहोस्।', shortLink: 'pos-sale' },
      { titleEn: 'Issue B2B VAT invoices', titleNe: 'B2B कर बीजक', detailEn: 'Mix exempt/taxable lines and record buyer 9-digit PAN.', detailNe: 'भ्याट छुट र १३% सामान तथा ग्राहक PAN राख्नुहोस्।', shortLink: 'new-invoice' },
      { titleEn: 'Fix returns with Credit Note', titleNe: 'क्रेडिट नोट जारी', detailEn: 'Stock, Output VAT, and Udharo reverse proportionally.', detailNe: 'स्टक, भ्याट र उधारो अनुपातमा स्वतः घट्छ।', shortLink: 'tax-invoice' },
    ],
    dosAndDonts: [
      { doEn: 'Enter buyer PAN on B2B bills for Annex 13.', doNe: 'B2B बिलमा अनुसूची १३ को लागि ग्राहक PAN राख्नुहोस्।', dontEn: 'Never delete issued VAT invoices.', dontNe: 'जारी भ्याट बिल नहटाउनुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1010/1100', accountNameEn: 'Cash / Udharo', accountNameNe: 'नगद / उधारो', noteEn: 'Gross incl. VAT', noteNe: 'भ्याट सहित कुल' },
      { side: 'CR', accountCode: '4010', accountNameEn: 'Sales Revenue', accountNameNe: 'बिक्री आम्दानी', noteEn: 'Pre-VAT sales', noteNe: 'भ्याट बाहेक बिक्री' },
      { side: 'CR', accountCode: '2100', accountNameEn: 'Output VAT', accountNameNe: 'बिक्री भ्याट', noteEn: '13% VAT payable', noteNe: 'तिर्नुपर्ने १३% भ्याट' },
    ],
    rules: [
      { labelEn: '13% VAT', labelNe: '१३% भ्याट', explainEn: 'Taxable lines post 13% VAT after line discounts; exempt stays 0%.', explainNe: 'छुटपछि करयोग्यमा १३% र छुटमा ०% लाग्छ।' },
      { labelEn: 'Copy Tracking', labelNe: 'प्रतिलिपि लग', explainEn: 'Reprints log operator/time and stamp COPY OF ORIGINAL - 1, 2…', explainNe: 'पुनः प्रिन्टमा समय लग र प्रतिलिपि नम्बर छापिन्छ।' },
    ],
    edgeCasesEn: ['Partial credit notes reverse VAT and COGS proportionally.'],
    edgeCasesNe: ['आंशिक क्रेडिट नोटले अनुपातमा मात्र भ्याट र लागत घटाउँछ।'],
    primaryLinks: ['pos-sale', 'new-invoice', 'tax-invoice'],
  },
  {
    id: 'inventory',
    order: 3,
    icon: Package,
    actionTitleEn: 'Stock Batches, WAC & Expiry',
    actionTitleNe: 'स्टक ब्याच, WAC र म्याद',
    shortTitleEn: 'Inventory & FEFO',
    shortTitleNe: 'मौज्दात र FEFO',
    roleEn: 'Store / Owner',
    roleNe: 'स्टोर / मालिक',
    timeEn: '3m',
    timeNe: '३ मि.',
    glFocus: '1300 · 5010 · 5060',
    summaryEn: 'Physical stock and Inventory Asset (GL 1300) update together using Weighted Average Cost and FEFO expiry ordering.',
    summaryNe: 'भौतिक स्टक र GL 1300 औसत लागत (WAC) र FEFO क्रममा एकैसाथ अद्यावधिक हुन्छन्।',
    whyItMattersEn: 'Protects margins, blocks expired batch sales, and keeps shelves tied to the Balance Sheet.',
    whyItMattersNe: 'नाफा जोगाउँछ र म्याद गुज्रिएको बिक्री रोक्छ।',
    steps: [
      { titleEn: 'Add SKUs & reorder limits', titleNe: 'सामान र सीमा थप्नुहोस्', detailEn: 'Set base unit and optional carton conversion factor.', detailNe: 'साना र थोक एकाइ तथा न्यूनतम सीमा राख्नुहोस्।', shortLink: 'stock-adjust' },
      { titleEn: 'Receive batches with expiry', titleNe: 'ब्याच र म्याद दर्ता', detailEn: 'Freight blends into unit WAC automatically.', detailNe: 'ढुवानी खर्च स्वतः औसत लागतमा जोडिन्छ।', shortLink: 'bill-tds' },
      { titleEn: 'Write off damaged stock', titleNe: 'क्षति/म्याद घटाउने', detailEn: 'Debits Shrinkage (5060) and credits Inventory (1300).', detailNe: 'नोक्सानी (5060) र स्टक (1300) मिलान हुन्छ।', shortLink: 'stock-adjust' },
    ],
    dosAndDonts: [
      { doEn: 'Track expiry dates on food/medicine lots.', doNe: 'खाद्य/औषधिमा म्याद मिति अनिवार्य राख्नुहोस्।', dontEn: 'Do not adjust qty without a reason.', dontNe: 'कारण बिना स्टक नबदल्नुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '5010', accountNameEn: 'COGS', accountNameNe: 'बिक्री लागत', noteEn: 'WAC cost', noteNe: 'औसत लागत' },
      { side: 'CR', accountCode: '1300', accountNameEn: 'Inventory Asset', accountNameNe: 'मौज्दात सम्पत्ति', noteEn: 'Stock reduction', noteNe: 'स्टक घटाउ' },
    ],
    rules: [
      { labelEn: 'FEFO', labelNe: 'FEFO', explainEn: 'Earliest-expiry batches sell first; expired lots are blocked.', explainNe: 'छिटो म्याद सकिने लट पहिले बिक्री हुन्छ।' },
    ],
    edgeCasesEn: ['Godown transfers keep total GL 1300 value unchanged.'],
    edgeCasesNe: ['गोदाम सार्दा कुल GL 1300 मूल्य बदलिँदैन।'],
    primaryLinks: ['stock-adjust', 'bill-tds', 'pos-sale'],
  },
  {
    id: 'udharo',
    order: 4,
    icon: Users,
    actionTitleEn: 'Udharo Khata, Aging & Bank/QR',
    actionTitleNe: 'उधारो खाता, बक्यौता र बैंक/QR',
    shortTitleEn: 'Udharo & Recon',
    shortTitleNe: 'उधारो र मिलान',
    roleEn: 'Owner / Accountant',
    roleNe: 'मालिक / लेखापाल',
    timeEn: '3m',
    timeNe: '३ मि.',
    glFocus: '1100 · 2010 · 1020',
    summaryEn: 'Live party balances, 30/60/90-day aging, credit limits, printable statements, and Fonepay/eSewa/bank CSV matching.',
    summaryNe: 'पार्टी बाँकी रकम, ३०/६०/९० दिनको बक्यौता, उधारो सीमा र बैंक/QR मिलान।',
    whyItMattersEn: 'Spots overdue balances early and books gateway MDR fee splits cleanly.',
    whyItMattersNe: 'समयमै उधारो उठाउँछ र गेटवे शुल्क सही लेख्छ।',
    steps: [
      { titleEn: 'Log receipts & payments', titleNe: 'असुली/भुक्तानी दर्ता', detailEn: 'Cash, QR, or Cheque updates party balances immediately.', detailNe: 'नगद, QR वा चेक भुक्तानी तुरुन्त अद्यावधिक हुन्छ।', shortLink: 'udharo-settle' },
      { titleEn: 'Manage limits & statements', titleNe: 'सीमा र स्टेटमेन्ट', detailEn: 'Store 9-digit PAN and print itemized Party Statements.', detailNe: 'पार्टी PAN राखेर पूरा स्टेटमेन्ट छाप्नुहोस्।', shortLink: 'party-master' },
      { titleEn: 'Reconcile bank/QR CSV', titleNe: 'बैंक/QR मिलान', detailEn: 'Match net payouts and split MDR gateway charges.', detailNe: 'खुद जम्मा र MDR शुल्क बिलसँग मिलाउनुहोस्।', shortLink: 'bank-recon' },
    ],
    dosAndDonts: [
      { doEn: 'Set credit limits on repeat buyers.', doNe: 'नियमित ग्राहकमा उधारो सीमा तोक्नुहोस्।', dontEn: 'Do not rely on QR screenshots alone.', dontNe: 'स्क्रिनसट मात्र हेरेर हिसाब बन्द नगर्नुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1010/1020', accountNameEn: 'Cash / Bank', accountNameNe: 'नगद / बैंक', noteEn: 'Receipt collected', noteNe: 'प्राप्त भुक्तानी' },
      { side: 'CR', accountCode: '1100', accountNameEn: 'Receivable', accountNameNe: 'उधारो लिनुपर्ने', noteEn: 'Lowers due', noteNe: 'बाँकी घट्छ' },
    ],
    rules: [
      { labelEn: 'Credit Guard', labelNe: 'सीमा सुरक्षा', explainEn: 'Over-limit invoices ask for confirmation before posting.', explainNe: 'सीमा नाघ्दा पोस्टअघि पुष्टि माग्छ।' },
    ],
    edgeCasesEn: ['Duplicate bank rows are blocked during CSV reconciliation.'],
    edgeCasesNe: ['दोहोरिएको बैंक प्रविष्टि मिलानमा रोकिन्छ।'],
    primaryLinks: ['udharo-settle', 'party-master', 'bank-recon'],
  },
  {
    id: 'purchases',
    order: 5,
    icon: Receipt,
    actionTitleEn: 'Purchases, TDS & Challans',
    actionTitleNe: 'खरिद, TDS र दाखिला',
    shortTitleEn: 'Purchases & TDS',
    shortTitleNe: 'खरिद र TDS',
    roleEn: 'Accountant',
    roleNe: 'लेखापाल',
    timeEn: '4m',
    timeNe: '४ मि.',
    glFocus: '1200 · 2010 · 2200',
    summaryEn: 'Log vendor bills with 13% Input VAT and pre-VAT TDS (1.5% VAT service, 10% rent, 15% PAN service).',
    summaryNe: '१३% खरिद भ्याट र भ्याट बाहेक रकममा TDS (१.५%, १०%, १५%) दर्ता गर्नुहोस्।',
    whyItMattersEn: 'Prevents late-deposit penalties before the 25th of the next BS month.',
    whyItMattersNe: 'अर्को महिनाको २५ गतेभित्र दाखिला गरी जरिवाना जोगाउँछ।',
    steps: [
      { titleEn: 'Enter vendor bill & TDS', titleNe: 'बिल र TDS नियम', detailEn: 'Pick supplier, VAT flag, TDS rate, and restock items.', detailNe: 'साहु, भ्याट टिक र TDS दर छान्नुहोस्।', shortLink: 'bill-tds' },
      { titleEn: 'Deposit TDS & SSF challans', titleNe: 'भौचर दाखिला', detailEn: 'Record bank challan numbers for vendor, salary TDS, and SSF.', detailNe: 'बैंक भौचर नम्बर सहित TDS र SSF बुझाउनुहोस्।', shortLink: 'tds-challan' },
    ],
    dosAndDonts: [
      { doEn: 'Check VAT vs PAN status before selecting TDS.', doNe: 'TDS छान्नुअघि भ्याट/प्यान दर्ता जाँच्नुहोस्।', dontEn: 'Never apply TDS on the VAT amount.', dontNe: 'भ्याट सहितको रकममा TDS नकाट्नुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1300/50xx', accountNameEn: 'Stock / Expense', accountNameNe: 'स्टक / खर्च', noteEn: 'Pre-VAT base', noteNe: 'भ्याट बाहेक रकम' },
      { side: 'DR', accountCode: '1200', accountNameEn: 'Input VAT', accountNameNe: 'खरिद भ्याट', noteEn: '13% credit', noteNe: '१३% दाबी' },
      { side: 'CR', accountCode: '2200', accountNameEn: 'TDS Payable', accountNameNe: 'तिर्नुपर्ने TDS', noteEn: 'Due 25th', noteNe: '२५ गते दाखिला' },
      { side: 'CR', accountCode: '2010', accountNameEn: 'Payable', accountNameNe: 'साहुलाई तिर्ने', noteEn: 'Net of TDS', noteNe: 'TDS घटाएर बाँकी' },
    ],
    rules: [
      { labelEn: 'Pre-VAT TDS', labelNe: 'मूल रकम TDS', explainEn: 'NPR 100k + VAT at 1.5% TDS = NPR 1,500 withheld.', explainNe: '१ लाख + भ्याटमा १.५% TDS = रू १,५०० हुन्छ।' },
    ],
    edgeCasesEn: ['Missing vendor PAN on bills over NPR 20,000 triggers a warning.'],
    edgeCasesNe: ['रू २०,००० माथि साहु PAN खाली भए चेतावनी देखिन्छ।'],
    primaryLinks: ['bill-tds', 'tds-challan'],
  },
  {
    id: 'payroll_assets',
    order: 6,
    icon: Wallet,
    actionTitleEn: 'SSF Payroll & Sch. 2 Assets',
    actionTitleNe: 'SSF तलब र अनुसूची २ सम्पत्ति',
    shortTitleEn: 'Payroll & Assets',
    shortTitleNe: 'तलब र सम्पत्ति',
    roleEn: 'HR / Accountant',
    roleNe: 'एचआर / लेखापाल',
    timeEn: '4m',
    timeNe: '४ मि.',
    glFocus: '5050 · 2300 · 1500',
    summaryEn: 'Compute monthly salary TDS, SSF 11%/20%, rebates, and Income Tax Schedule 2 pool depreciation (A–E).',
    summaryNe: 'मासिक तलब TDS, SSF (११%/२०%), छुट र अनुसूची २ ह्रासकट्टी (A–E) गणना।',
    whyItMattersEn: 'Replaces fragile Excel sheets for statutory caps and annual pool WDV.',
    whyItMattersNe: 'जटिल एक्सेल फर्मुला बिना शुद्ध हिसाब राख्छ।',
    steps: [
      { titleEn: 'Post monthly payroll', titleNe: 'मासिक तलब पोस्ट', detailEn: 'Splits SSF, computes TDS, and generates payslips.', detailNe: 'SSF, TDS र पेस्लिप स्वतः तयार हुन्छ।', shortLink: 'payroll-run' },
      { titleEn: 'Remit TDS & SSF', titleNe: 'TDS/SSF दाखिला', detailEn: 'Clear heading 11112 and SSF challans.', detailNe: '११११२ शीर्षक र SSF भौचर बुझाउनुहोस्।', shortLink: 'tds-challan' },
      { titleEn: 'Run Sch. 2 depreciation', titleNe: 'ह्रासकट्टी चलाउनुहोस्', detailEn: 'Pools A–E with Shrawan/Magh/Baisakh absorption.', detailNe: 'खरिद महिना अनुसार समूह A–E ह्रासकट्टी।', shortLink: 'asset-pool' },
    ],
    dosAndDonts: [
      { doEn: 'Check tax-slab year before posting payroll.', doNe: 'तलब पोस्टअघि कर स्ल्याब वर्ष जाँच्नुहोस्।', dontEn: 'Do not run depreciation twice per FY.', dontNe: 'एउटै वर्षमा दोहोर्‍याएर ह्रासकट्टी नगर्नुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '5050', accountNameEn: 'Salary & SSF', accountNameNe: 'तलब/SSF खर्च', noteEn: 'Gross + employer SSF', noteNe: 'कुल तलब र SSF' },
      { side: 'CR', accountCode: '2200/2300', accountNameEn: 'TDS / SSF', accountNameNe: 'TDS / SSF दायित्व', noteEn: 'Withholdings', noteNe: 'कट्टी रकम' },
      { side: 'CR', accountCode: '1020', accountNameEn: 'Net Salary', accountNameNe: 'खुद तलब', noteEn: 'Take-home pay', noteNe: 'हातमा पर्ने तलब' },
    ],
    rules: [
      { labelEn: 'Sch. 2 Rule', labelNe: 'ह्रासकट्टी नियम', explainEn: '100% Shrawan–Poush, 2/3 Magh–Chaitra, 1/3 Baisakh–Ashadh.', explainNe: 'साउन–पुस १००%, माघ–चैत २/३, बैशाख–असार १/३।' },
    ],
    edgeCasesEn: ['Ending pools under NPR 2,000 write off fully.'],
    edgeCasesNe: ['रू २,००० भन्दा कम बाँकी समूह पूरै खर्च हुन्छ।'],
    primaryLinks: ['payroll-run', 'tds-challan', 'asset-pool'],
  },
  {
    id: 'reports',
    order: 7,
    icon: Layers,
    actionTitleEn: 'Maskebari, Annex 13 & Khata',
    actionTitleNe: 'मास्केबारी, अनुसूची १३ र बही',
    shortTitleEn: 'Reports & VAT',
    shortTitleNe: 'रिपोर्ट र भ्याट',
    roleEn: 'Accountant / Auditor',
    roleNe: 'लेखापाल / अडिटर',
    timeEn: '3m',
    timeNe: '३ मि.',
    glFocus: 'TB · P&L · BS',
    summaryEn: 'Monthly VAT Maskebari, Annex 13 (1L+ counterparties), clickable Account Khata, Trial Balance, P&L, and Balance Sheet.',
    summaryNe: 'मासिक मास्केबारी, अनुसूची १३ (१ लाख+), खाता बही, सन्तुलन परीक्षण, नाफा-नोक्सान र वासलात।',
    whyItMattersEn: 'Eliminates manual spreadsheet copying before monthly 25th filings.',
    whyItMattersNe: '२५ गतेअघिको मिलान सेकेन्डमै त्रुटिरहित हुन्छ।',
    steps: [
      { titleEn: 'Review Maskebari & Annex 13', titleNe: 'मास्केबारी/अनुसूची १३', detailEn: 'Compare Output vs Input VAT and 1L+ parties.', detailNe: 'बिक्री/खरिद भ्याट र १ लाख+ पार्टी जाँच्नुहोस्।', shortLink: 'maskebari' },
      { titleEn: 'Inspect GL Khata & exports', titleNe: 'खाता बही/निर्यात', detailEn: 'Click any account in Trial Balance for running ledger.', detailNe: 'कुनै खाता थिचेर पूरा बही हेर्नुहोस्।', shortLink: 'khata-reports' },
      { titleEn: 'Check Tax Advisor summaries', titleNe: 'कर सारांश जाँच', detailEn: 'Review statutory rules grounded in live ledger totals.', detailNe: 'वास्तविक हिसाबमा आधारित कर नियम हेर्नुहोस्।', shortLink: 'ask-advisor' },
    ],
    dosAndDonts: [
      { doEn: 'Ensure Trial Balance diff is 0.00 before audit export.', doNe: 'निर्यातअघि सन्तुलन फरक ०.०० जाँच्नुहोस्।', dontEn: 'Do not forget Credit Notes in Maskebari.', dontNe: 'मास्केबारीमा क्रेडिट नोट नछुटाउनुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '2100', accountNameEn: 'Output VAT', accountNameNe: 'बिक्री भ्याट', noteEn: 'Offset', noteNe: 'मिलान' },
      { side: 'CR', accountCode: '1200', accountNameEn: 'Input VAT', accountNameNe: 'खरिद भ्याट', noteEn: 'Net due', noteNe: 'खुद तिर्ने' },
    ],
    rules: [
      { labelEn: 'Integer Paisa', labelNe: 'पैसा गणित', explainEn: 'Integer-paisa math prevents even NPR 0.01 rounding drift.', explainNe: 'पैसामा गणना हुने भएकाले ०.०१ पनि बिग्रँदैन।' },
    ],
    edgeCasesEn: ['CSV/XLS exports use UTF-8 BOM for Nepali Excel compatibility.'],
    edgeCasesNe: ['CSV/XLS निर्यातमा नेपाली फन्ट एक्सेलमा सही देखिन्छ।'],
    primaryLinks: ['maskebari', 'khata-reports', 'ask-advisor'],
  },
  {
    id: 'safety',
    order: 8,
    icon: ShieldCheck,
    actionTitleEn: 'Backups, PINs & Year-End Close',
    actionTitleNe: 'ब्याकअप, पिन र वर्षान्त बन्द',
    shortTitleEn: 'Safety & Close',
    shortTitleNe: 'सुरक्षा र वर्षान्त',
    roleEn: 'Owner',
    roleNe: 'मालिक',
    timeEn: '3m',
    timeNe: '३ मि.',
    glFocus: '3020 · SHA-256 · Ed25519',
    summaryEn: 'SHA-256 audit chain, Ed25519 signed checkpoints, salted PBKDF2 PINs, Recovery Key, safe wipe, and Ashadh 31 rollover.',
    summaryNe: 'SHA-256 अडिट चेन, Ed25519 चेकपोइन्ट, पिन, रिकभरी की, सुरक्षित वाइप र असार मसान्त बन्द।',
    whyItMattersEn: 'Protects against device loss, unauthorized edits, and messy year-end carry-forwards.',
    whyItMattersNe: 'यन्त्र हराउँदा वा अनधिकृत परिवर्तनबाट खाता जोगाउँछ।',
    steps: [
      { titleEn: 'Export verified backups', titleNe: 'प्रमाणित ब्याकअप', detailEn: 'Save encrypted .kosh.enc.json or Ed25519 checkpoints.', detailNe: 'इन्क्रिप्टेड ब्याकअप वा चेकपोइन्ट सुरक्षित राख्नुहोस्।', shortLink: 'backup-restore' },
      { titleEn: 'Close Ashadh 31 cleanly', titleNe: 'असार मसान्त बन्द', detailEn: 'Roll Net Profit to Retained Earnings (3020) and reset INV-0001.', detailNe: 'नाफा 3020 मा सारी INV-0001 बाट सुरु गर्नुहोस्।', shortLink: 'year-end' },
    ],
    dosAndDonts: [
      { doEn: 'Store weekly backups + Recovery Key offline.', doNe: 'ब्याकअप र रिकभरी की अफलाइन सुरक्षित राख्नुहोस्।', dontEn: 'Do not hand-edit exported JSON backups.', dontNe: 'ब्याकअप JSON हातले नबदल्नुहोस्।' },
    ],
    glImpact: [
      { side: 'DR', accountCode: '40xx/50xx', accountNameEn: 'P&L Close', accountNameNe: 'आम्दानी/खर्च बन्द', noteEn: 'Zero for new FY', noteNe: 'नयाँ वर्षमा शून्य' },
      { side: 'CR', accountCode: '3020', accountNameEn: 'Retained Earnings', accountNameNe: 'संचित नाफा', noteEn: 'Net profit', noteNe: 'खुद नाफा' },
    ],
    rules: [
      { labelEn: 'Hash Chain', labelNe: 'ह्यास चेन', explainEn: 'Every audit record seals the previous entry SHA-256 hash.', explainNe: 'हरेक रेकर्ड अघिल्लो ह्याससँग जोडिएकाले हेरफेर देखिन्छ।' },
    ],
    edgeCasesEn: ['Closed fiscal years block back-dated postings.'],
    edgeCasesNe: ['बन्द आर्थिक वर्षमा पुरानो मिति प्रविष्टि रोकिन्छ।'],
    primaryLinks: ['year-end', 'backup-restore', 'setup-company'],
  },
];

export function getManualChapter(id: GuideTopicId): ManualChapter {
  return MANUAL_CHAPTERS.find((c) => c.id === id) ?? MANUAL_CHAPTERS[0];
}
