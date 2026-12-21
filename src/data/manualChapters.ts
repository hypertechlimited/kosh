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
    actionTitleEn: 'How to Set Up Your Shop & Daily Routine',
    actionTitleNe: 'पसल सेटअप र दैनिक काम कसरी सुरु गर्ने',
    shortTitleEn: 'Setup & Routine',
    shortTitleNe: 'सेटअप र दैनिकी',
    roleEn: 'Owner / Admin',
    roleNe: 'सञ्चालक / एडमिन',
    timeEn: '5 min',
    timeNe: '५ मिनेट',
    glFocus: '1010 · 1020 · 3010',
    summaryEn:
      'Kosh runs completely offline inside your browser—nothing stops if the internet drops. Enter your business PAN/VAT, pick your Nepali fiscal year, and follow a clean daily rhythm: sell, collect Udharo, log bills, and download a backup.',
    summaryNe:
      'कोष तपाईंको ब्राउजरमै पूर्ण रूपमा अफलाइन चल्छ—इन्टरनेट नहुँदा पनि काम रोकिँदैन। पहिले पसलको PAN/VAT र आर्थिक वर्ष राख्नुहोस्, अनि दैनिक बिक्री, उधारो, खरिद र ब्याकअपको बानी बसाल्नुहोस्।',
    whyItMattersEn:
      'Every entry automatically writes both Debit and Credit sides so personal cash and shop credit never mix.',
    whyItMattersNe:
      'प्रत्येक प्रविष्टिले स्वतः डेबिट र क्रेडिट दुवै पक्ष लेख्छ, जसले व्यक्तिगत नगद र पसलको हिसाब कहिल्यै मिसिँदैन।',
    steps: [
      {
        titleEn: 'Enter your legal business name, 9-digit PAN & starting Cash/Bank',
        titleNe: 'व्यवसायको नाम, ९-अंकको PAN र सुरुवाती नगद/बैंक राख्नुहोस्',
        detailEn:
          'Open Business Profile to edit company details—or clear sample demo data and post your real opening Cash & Bank balance.',
        detailNe:
          'व्यवसाय विवरण सच्याउनुहोस् वा डेमो डाटा हटाएर वास्तविक नगद/बैंक मौज्दातबाट नयाँ खाता सुरु गर्नुहोस्।',
        shortLink: 'setup-company',
      },
      {
        titleEn: 'Check your Morning Snapshot on Overview',
        titleNe: 'बिहानको अवस्था ड्यासबोर्डमा जाँच गर्नुहोस्',
        detailEn:
          'Review yesterday’s net sales, net 13% VAT position, pending Udharo receivables, and upcoming 25th-of-month tax deadlines.',
        detailNe:
          'अघिल्लो दिनको बिक्री, तिर्नुपर्ने भ्याट, उठ्न बाँकी उधारो र २५ गतेको कर म्याद एकै ठाउँमा हेर्नुहोस्।',
        shortLink: 'overview',
      },
      {
        titleEn: 'Save an offline JSON backup when closing the shop',
        titleNe: 'पसल बन्द गर्दा अफलाइन JSON ब्याकअप डाउनलोड गर्नुहोस्',
        detailEn:
          'Bills issued offline wait safely in your CBMS queue. Download a portable backup at closing so device swaps never lose books.',
        detailNe:
          'अफलाइन बिलहरू CBMS लाममा सुरक्षित बस्छन्। दिनको अन्त्यमा ब्याकअप फाइल सुरक्षित राख्नुहोस्।',
        shortLink: 'backup-restore',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Set your exact Bikram Sambat Fiscal Year (Shrawan 1–Ashadh End) before issuing real bills.',
        doNe: 'वास्तविक बिल काट्नु अघि सही आर्थिक वर्ष (साउन १–असार मसान्त) छान्नुहोस्।',
        dontEn: 'Don’t mix sample demo transactions with real customer invoices.',
        dontNe: 'डेमो कारोबार र वास्तविक ग्राहक बिलहरू एउटै कार्यस्थानमा नमिसाउनुहोस्।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1010/1020', accountNameEn: 'Cash / Bank', accountNameNe: 'नगद / बैंक', noteEn: 'Opening liquidity brought into shop', noteNe: 'सुरुवाती नगद वा बैंक मौज्दात' },
      { side: 'CR', accountCode: '3010', accountNameEn: 'Owner Capital', accountNameNe: 'सञ्चालक पूँजी', noteEn: 'Balances starting Assets = Equity', noteNe: 'सुरुवाती सम्पत्ति र पूँजी सन्तुलन' },
    ],
    rules: [
      {
        labelEn: 'Keyboard Speed',
        labelNe: 'छिटो सर्टकट',
        explainEn: 'Press N for New Tax Invoice, P for Quick POS Counter, / to search, and ? for shortcuts.',
        explainNe: 'नयाँ बिलको लागि N, POS को लागि P, खोज्न / र मद्दतको लागि ? थिच्नुहोस्।',
      },
      {
        labelEn: 'Nepali Fiscal Year',
        labelNe: 'नेपाली आर्थिक वर्ष',
        explainEn: 'Nepal’s fiscal year runs Shrawan 1 to Ashadh End. Every BS date automatically assigns the right Fiscal Year.',
        explainNe: 'नेपालको आर्थिक वर्ष साउन १ देखि असार मसान्तसम्म चल्छ। मिति राख्दा आर्थिक वर्ष स्वतः छानिन्छ।',
      },
    ],
    edgeCasesEn: [
      'Switching devices requires restoring your latest JSON backup; Kosh keeps zero copies on external servers.',
      'Opening balances must satisfy Total Debits = Total Credits before posting.',
    ],
    edgeCasesNe: [
      'उपकरण फेर्दा पछिल्लो JSON ब्याकअप रिस्टोर गर्नुपर्छ; कोषले बाहिरी सर्भरमा डाटा राख्दैन।',
      'सुरुवाती मौज्दात पोस्ट गर्दा कुल डेबिट र क्रेडिट बराबर हुनैपर्छ।',
    ],
    primaryLinks: ['setup-company', 'overview', 'pos-sale'],
  },
  {
    id: 'sales',
    order: 2,
    icon: FileText,
    actionTitleEn: 'How to Issue VAT Bills, POS Receipts & Credit Notes',
    actionTitleNe: 'भ्याट बिल, POS रसिद र क्रेडिट नोट कसरी काट्ने',
    shortTitleEn: 'Sales & VAT Billing',
    shortTitleNe: 'बिक्री र भ्याट बिल',
    roleEn: 'Cashier / Accountant',
    roleNe: 'क्यासियर / लेखापाल',
    timeEn: '2 min',
    timeNe: '२ मिनेट',
    glFocus: '1010/1100 · 4010 · 2100',
    summaryEn:
      'Use Quick POS for walk-in retail counters and Tax Invoices for multi-line B2B bills. Once issued under Nepal IRD e-billing rules, a bill is locked forever—fix mistakes with a linked Credit Note.',
    summaryNe:
      'खुद्रा बिक्रीको लागि POS र B2B भ्याट बिलको लागि कर बीजक प्रयोग गर्नुहोस्। IRD नियम अनुसार जारी बिल सच्याउन वा मेटाउन मिल्दैन—गल्ती भए क्रेडिट नोट जारी गर्नुहोस्।',
    whyItMattersEn:
      'Protects an unbroken bill sequence (INV-2083/84-0001, 0002…) and stamps ORIGINAL vs COPY OF ORIGINAL automatically.',
    whyItMattersNe:
      'बिल नम्बरको क्रम टुट्दैन र पहिलो प्रिन्ट ORIGINAL तथा पुनः प्रिन्ट COPY OF ORIGINAL - 1 स्वतः छापिन्छ।',
    steps: [
      {
        titleEn: 'Ring up walk-in sales in Quick POS (Cash, QR, or Udharo)',
        titleNe: 'छिटो POS बाट नगद, क्यूआर वा उधारो बिक्री गर्नुहोस्',
        detailEn:
          'Tap items, pick Cash / Bank QR / Udharo, and print an A4 VAT Tax Invoice or compact 80mm thermal slip.',
        detailNe:
          'सामान छान्नुहोस्, भुक्तानी माध्यम तोक्नुहोस् र A4 वा ८० मिमि थर्मल रसिद छाप्नुहोस्।',
        shortLink: 'pos-sale',
      },
      {
        titleEn: 'Build multi-line B2B VAT invoices with discounts & units',
        titleNe: 'छुट र एकाइ रूपान्तरण सहित B2B कर बीजक बनाउनुहोस्',
        detailEn:
          'Combine VAT-exempt and 13% taxable goods, enter buyer 9-digit PAN for B2B claims, and convert bulk cartons to pieces.',
        detailNe:
          'छुट हुने र १३% भ्याट लाग्ने सामान मिसाएर खरिदकर्ताको PAN सहित बीजक तयार गर्नुहोस्।',
        shortLink: 'new-invoice',
      },
      {
        titleEn: 'Reverse returns or mistakes with a linked Credit Note',
        titleNe: 'फिर्ता वा गल्तीमा क्रेडिट नोट जारी गर्नुहोस्',
        detailEn:
          'Open the issued invoice, enter returned quantities and a mandatory IRD reason—stock, Output VAT, and Udharo reverse automatically.',
        detailNe:
          'जारी बिल छानेर फिर्ता संख्या र कारण लेख्नुहोस्—स्टक, भ्याट र उधारो स्वतः घट्छ।',
        shortLink: 'tax-invoice',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Record the buyer’s 9-digit PAN on B2B invoices so their Annex 13 claim matches cleanly.',
        doNe: 'B2B बिलमा ग्राहकको ९-अंकको PAN राख्नुहोस् ताकि अनुसूची १३ मिलान सहज होस्।',
        dontEn: 'Don’t try to delete or overwrite an issued VAT bill—always issue a Credit Note instead.',
        dontNe: 'जारी भइसकेको भ्याट बिल नहटाउनुहोस्; सधैं क्रेडिट नोट जारी गर्नुहोस्।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1010/1100', accountNameEn: 'Cash / Bank / Udharo', accountNameNe: 'नगद / बैंक / उधारो', noteEn: 'Gross total incl. 13% VAT', noteNe: '१३% भ्याट सहित कुल रकम' },
      { side: 'CR', accountCode: '4010', accountNameEn: 'Sales Revenue', accountNameNe: 'बिक्री आम्दानी', noteEn: 'Net pre-VAT sales value', noteNe: 'भ्याट बाहेकको बिक्री रकम' },
      { side: 'CR', accountCode: '2100', accountNameEn: 'Output VAT Payable', accountNameNe: 'तिर्नुपर्ने भ्याट', noteEn: '13% VAT held for IRD', noteNe: 'IRD लाई बुझाउने १३% भ्याट' },
    ],
    rules: [
      {
        labelEn: '13% VAT Calculation',
        labelNe: '१३% भ्याट गणना',
        explainEn: 'Tax-exempt items stay 0% VAT; taxable items are summed after line discounts and taxed at exactly 13%.',
        explainNe: 'भ्याट छुट सामानमा ०% र बाँकी करयोग्य रकममा ठीक १३% भ्याट गणना हुन्छ।',
      },
      {
        labelEn: 'Print Watermark Audit',
        labelNe: 'प्रिन्ट प्रतिलिपि नियम',
        explainEn: 'First print reads ORIGINAL TAX INVOICE. Every reprint logs operator/time and stamps COPY OF ORIGINAL - 1, 2…',
        explainNe: 'पहिलो प्रिन्ट ORIGINAL र त्यसपछिका हरेक प्रिन्ट COPY OF ORIGINAL - १, २ अंकित हुन्छन्।',
      },
    ],
    edgeCasesEn: [
      'Partial credit notes reverse Output VAT and COGS strictly in proportion to the returned line quantities.',
      'Reprinting never changes invoice numbers or journal entries; it only increments the IRD print log counter.',
    ],
    edgeCasesNe: [
      'आंशिक क्रेडिट नोटले फिर्ता परिमाणको अनुपातमा मात्र भ्याट र लागत उल्ट्याउँछ।',
      'पुनः प्रिन्ट गर्दा बिल नम्बर वा लेजर बदलँदैन; प्रिन्ट लग गणना मात्र बढ्छ।',
    ],
    primaryLinks: ['pos-sale', 'new-invoice', 'tax-invoice'],
  },
  {
    id: 'inventory',
    order: 3,
    icon: Package,
    actionTitleEn: 'How to Track Stock Batches, WAC Cost & Expiry',
    actionTitleNe: 'स्टक ब्याच, औसत लागत (WAC) र म्याद कसरी राख्ने',
    shortTitleEn: 'Inventory & FEFO',
    shortTitleNe: 'मौज्दात र FEFO',
    roleEn: 'Storekeeper / Owner',
    roleNe: 'स्टोरकिपर / सञ्चालक',
    timeEn: '3 min',
    timeNe: '३ मिनेट',
    glFocus: '1300 · 5010 · 5060',
    summaryEn:
      'Every purchase and sale updates both your physical shelf count and Inventory Asset (GL 1300) together using Weighted Average Cost (NAS 02) and FEFO expiry ordering.',
    summaryNe:
      'सामान खरिद वा बिक्री गर्दा भौतिक स्टक र लेखा खाता (GL 1300) दुवै औसत लागत (WAC) र FEFO म्याद क्रममा एकैसाथ अद्यावधिक हुन्छन्।',
    whyItMattersEn:
      'Protects real profit margins, blocks accidental sale of expired batches, and keeps shelf quantities tied to the balance sheet.',
    whyItMattersNe:
      'वास्तविक नाफा सुरक्षित राख्छ र म्याद गुज्रिएको सामान बिक्री हुनबाट रोक्छ।',
    steps: [
      {
        titleEn: 'Add products with base/bulk units and reorder thresholds',
        titleNe: 'नयाँ सामान, एकाइ र न्युनतम स्टक सीमा थप्नुहोस्',
        detailEn:
          'Configure a base unit (Piece/Sack) and optional bulk conversion (e.g., 1 Carton = 10 Boxes) for smooth buying and selling.',
        detailNe:
          'साना र थोक एकाइ (जस्तै १ कार्टुन = १० बट्टा) सेट गरेर खरिद-बिक्री सजिलो बनाउनुहोस्।',
        shortLink: 'stock-adjust',
      },
      {
        titleEn: 'Receive new stock with batch numbers & expiry dates',
        titleNe: 'ब्याच नम्बर र म्याद मिति सहित नयाँ स्टक भित्र्याउनुहोस्',
        detailEn:
          'Freight and customs entered on purchases fold into Weighted Average Cost automatically.',
        detailNe:
          'खरिदमा लागेको ढुवानी खर्च स्वतः सामानको औसत लागत मूल्यमा जोडिन्छ।',
        shortLink: 'bill-tds',
      },
      {
        titleEn: 'Write off damaged or expired stock cleanly',
        titleNe: 'म्याद सकिएको वा बिग्रिएको सामान घटाउनुहोस्',
        detailEn:
          'Use Stock Adjustment Out—Kosh debits Shrinkage Expense (GL 5060) and lowers Inventory Asset (GL 1300).',
        detailNe:
          'स्टक समायोजन घटाउँदा नोक्सानी खर्च (GL 5060) र स्टक खाता (GL 1300) स्वतः मिलान हुन्छ।',
        shortLink: 'stock-adjust',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Always enter expiry dates on food, medicine, and FMCG lots so FEFO picks the oldest first.',
        doNe: 'खाद्य तथा औषधि लटमा म्याद मिति राख्नुहोस् ताकि छिटो सकिने लट पहिला बिकोस्।',
        dontEn: 'Don’t override stock quantities without a write-off reason—GL 1300 and shelf counts would diverge.',
        dontNe: 'कारण बिना स्टक नघटाउनुहोस्; यसले भौतिक स्टक र लेखा खाता नमिल्ने हुन्छ।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '5010', accountNameEn: 'Cost of Goods Sold', accountNameNe: 'बिक्री लागत', noteEn: 'WAC cost recognized on sale', noteNe: 'बिक्री हुँदा औसत लागत खर्च' },
      { side: 'CR', accountCode: '1300', accountNameEn: 'Inventory Asset', accountNameNe: 'मौज्दात सम्पत्ति', noteEn: 'Reduces shelf asset balance', noteNe: 'स्टक सम्पत्ति रकम घट्छ' },
    ],
    rules: [
      {
        labelEn: 'FEFO (First-Expired, First-Out)',
        labelNe: 'FEFO म्याद प्राथमिकता',
        explainEn: 'Batches closest to expiry are dispatched first. Expired batches are blocked from checkout until written off.',
        explainNe: 'छिटो म्याद सकिने लट पहिला बिक्री हुन्छ। म्याद गुज्रिएको लट बिक्रीमा रोकिन्छ।',
      },
      {
        labelEn: 'Landed Cost Blending',
        labelNe: 'ढुवानी खर्च समायोजन',
        explainEn: 'Purchase freight and customs blend into unit WAC rather than expensing separately.',
        explainNe: 'खरिद ढुवानी खर्च स्वतः सामानको प्रति-एकाइ लागतमा मिसिन्छ।',
      },
    ],
    edgeCasesEn: [
      'Selling from a multi-godown warehouse transfers stock atomically without changing total GL 1300 value.',
      'Negative stock sales are flagged so Weighted Average Cost stays accurate.',
    ],
    edgeCasesNe: [
      'एउटा गोदामबाट अर्कोमा सार्दा कुल स्टक मूल्य (GL 1300) बदलिँदैन।',
      'ऋणात्मक स्टक बिक्री रोकिएकाले औसत लागत सधैं शुद्ध रहन्छ।',
    ],
    primaryLinks: ['stock-adjust', 'bill-tds', 'pos-sale'],
  },
  {
    id: 'udharo',
    order: 4,
    icon: Users,
    actionTitleEn: 'How to Manage Udharo Khata, Aging & Bank/QR Matching',
    actionTitleNe: 'उधारो खाता, बक्यौता अवधि र बैंक/क्यूआर मिलान कसरी गर्ने',
    shortTitleEn: 'Udharo & Bank Recon',
    shortTitleNe: 'उधारो र बैंक मिलान',
    roleEn: 'Owner / Accountant',
    roleNe: 'सञ्चालक / लेखापाल',
    timeEn: '3 min',
    timeNe: '३ मिनेट',
    glFocus: '1100 · 2010 · 1020',
    summaryEn:
      'Replace paper Udharo notebooks with live party balances, 30/60/90-day aging alerts, credit-limit warnings, printable statements, and Fonepay/eSewa/bank reconciliation.',
    summaryNe:
      'कागजी उधारो कापीको सट्टा पार्टी अनुसार बाँकी रकम, ३०/६०/९० दिनको बक्यौता, उधारो सीमा र बैंक/क्यूआर मिलान एकै ठाउँबाट गर्नुहोस्।',
    whyItMattersEn:
      'Catches overdue credit early before bad debt piles up and ensures every QR payment reaches your bank minus gateway MDR fees.',
    whyItMattersNe:
      'समयमै उधारो उठाउन मद्दत गर्छ र क्यूआर भुक्तानी बैंकमा ठीकसँग जम्मा भएको पक्का गर्छ।',
    steps: [
      {
        titleEn: 'Record customer receipts or supplier payments',
        titleNe: 'ग्राहकबाट असुली वा साहुलाई भुक्तानी दर्ता गर्नुहोस्',
        detailEn:
          'Log Cash, Bank/QR, or Cheque settlements—Kosh issues a sequential receipt (UDH-…) and updates balances immediately.',
        detailNe:
          'नगद, क्यूआर वा चेक भुक्तानी राख्दा क्रमिक रसिद (UDH-…) र खाता तुरुन्त अद्यावधिक हुन्छ।',
        shortLink: 'udharo-settle',
      },
      {
        titleEn: 'Set credit limits & print Party Statements',
        titleNe: 'उधारो सीमा तोक्नुहोस् र स्टेटमेन्ट प्रिन्ट गर्नुहोस्',
        detailEn:
          'Store each party’s 9-digit PAN/VAT and credit ceiling, then share their itemized chronological Statement of Account.',
        detailNe:
          'हरेक पार्टीको PAN र उधारो सीमा राखी आवश्यक पर्दा पूरा हिसाब विवरण दिनुहोस्।',
        shortLink: 'party-master',
      },
      {
        titleEn: 'Match QR/bank CSV statements & book MDR fees',
        titleNe: 'बैंक/क्यूआर स्टेटमेन्ट मिलान र MDR शुल्क लेख्नुहोस्',
        detailEn:
          'Reconcile Fonepay/eSewa/ConnectIPS payouts against invoices and post gateway fees automatically.',
        detailNe:
          'फोनपे/ईसेवाबाट बैंकमा आएको रकम र काटिएको सेवा शुल्क बिलसँग मिलाउनुहोस्।',
        shortLink: 'bank-recon',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Set realistic credit limits on frequent B2B buyers to trigger cashier warnings early.',
        doNe: 'नियमित ग्राहकमा उधारो सीमा तोक्नुहोस् ताकि समयमै सचेतना मिलोस्।',
        dontEn: 'Don’t treat unverified QR screenshots as settled until matched against bank CSV payouts.',
        dontNe: 'बैंक स्टेटमेन्टसँग नमिलाई क्यूआर स्क्रिनसट मात्र हेरेर हिसाब बन्द नगर्नुहोस्।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1010/1020', accountNameEn: 'Cash / Bank', accountNameNe: 'नगद / बैंक', noteEn: 'Customer settlement received', noteNe: 'ग्राहकबाट प्राप्त भुक्तानी' },
      { side: 'CR', accountCode: '1100', accountNameEn: 'Udharo Receivable', accountNameNe: 'उधारो लिनुपर्ने', noteEn: 'Reduces customer balance', noteNe: 'ग्राहकको बाँकी रकम घट्छ' },
    ],
    rules: [
      {
        labelEn: 'Credit Limit Guardrail',
        labelNe: 'उधारो सीमा सुरक्षा',
        explainEn: 'Invoices pushing a party past their credit limit pause for explicit operator confirmation before posting.',
        explainNe: 'उधारो सीमा नाघ्ने बिल पोस्ट गर्नु अघि प्रणालीले स्पष्ट पुष्टि माग्छ।',
      },
    ],
    edgeCasesEn: [
      'Net gateway payouts (e.g., NPR 49,750 on a NPR 50,000 sale) split the NPR 250 MDR difference into Bank Charges.',
      'Reconciling an already matched bank row is blocked to prevent duplicate deposits.',
    ],
    edgeCasesNe: [
      'गेटवे शुल्क कट्टी भएको भुक्तानी (जस्तै रू ५०,००० मा रू २५० शुल्क) स्वतः बैंक शुल्कमा लेखिन्छ।',
      'मिलान भइसकेको बैंक प्रविष्टि दोहोर्‍याएर जम्मा हुनबाट रोकिन्छ।',
    ],
    primaryLinks: ['udharo-settle', 'party-master', 'bank-recon'],
  },
  {
    id: 'purchases',
    order: 5,
    icon: Receipt,
    actionTitleEn: 'How to Log Purchases, Withhold TDS & Clear Challans',
    actionTitleNe: 'खरिद बिल, TDS कटौती र बैंक दाखिला कसरी गर्ने',
    shortTitleEn: 'Purchases & TDS',
    shortTitleNe: 'खरिद र TDS',
    roleEn: 'Accountant',
    roleNe: 'लेखापाल',
    timeEn: '4 min',
    timeNe: '४ मिनेट',
    glFocus: '1200 · 2010 · 2200',
    summaryEn:
      'Enter supplier bills, rent, freight, and consultancy fees. Kosh tracks 13% Input VAT credit and calculates Nepal statutory TDS strictly on the pre-VAT base—reminding you before the 25th of the next BS month.',
    summaryNe:
      'साहुको बिल, पसल भाडा वा सेवा खर्च राख्दा भ्याट बाहेकको मूल रकममा स्वतः TDS गणना हुन्छ र अर्को महिनाको २५ गतेको दाखिला म्याद देखिन्छ।',
    whyItMattersEn:
      'Avoids IRD late-deposit fines and ensures Purchase Debit Notes proportionally reverse undeposited TDS.',
    whyItMattersNe:
      'TDS जरिवानाबाट जोगाउँछ र खरिद फिर्ता गर्दा नबुझाएको TDS पनि स्वतः समायोजन हुन्छ।',
    steps: [
      {
        titleEn: 'Enter supplier bill, VAT flag & TDS category',
        titleNe: 'साहुको बिल, भ्याट र TDS नियम चयन गर्नुहोस्',
        detailEn:
          'Pick Vendor, toggle 13% VAT if applicable, choose TDS (10% Rent, 1.5% VAT Service/Contract, 15% PAN Service), and restock inventory.',
        detailNe:
          'साहु छान्नुहोस्, भ्याट बिल भए टिक लगाउनुहोस् र उचित TDS दर (१०%, १.५%, १५%) लागू गर्नुहोस्।',
        shortLink: 'bill-tds',
      },
      {
        titleEn: 'Deposit pending TDS & SSF challans by the 25th',
        titleNe: '२५ गतेभित्र बाँकी TDS र SSF दाखिला गर्नुहोस्',
        detailEn:
          'Clear Vendor TDS, Salary TDS (Heading 11112), and SSF liabilities together with your bank voucher/challan number.',
        detailNe:
          'साहु TDS, तलब TDS (११११२) र SSF दायित्व बैंक भौचर नम्बर सहित एकै ठाउँबाट बुझाउनुहोस्।',
        shortLink: 'tds-challan',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Always verify whether the vendor is VAT-registered (1.5% service TDS) or PAN-only (15% service TDS).',
        doNe: 'सेवा प्रदायक भ्याट दर्ता (१.५%) वा प्यान मात्र (१५%) हो भनेर पहिले जाँच गर्नुहोस्।',
        dontEn: 'Don’t calculate TDS on the VAT-inclusive total—it applies strictly on the pre-VAT taxable base.',
        dontNe: 'भ्याट सहितको कुल रकममा TDS नकाट्नुहोस्; सधैं भ्याट बाहेकको रकममा मात्र लागू हुन्छ।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '1300/50xx', accountNameEn: 'Stock / Expense', accountNameNe: 'स्टक / खर्च', noteEn: 'Pre-VAT bill amount', noteNe: 'भ्याट बाहेकको खरिद/खर्च' },
      { side: 'DR', accountCode: '1200', accountNameEn: 'Input VAT Credit', accountNameNe: 'खरिद भ्याट समायोजन', noteEn: '13% claimable VAT', noteNe: '१३% दाबी गर्न मिल्ने भ्याट' },
      { side: 'CR', accountCode: '2200', accountNameEn: 'TDS Payable', accountNameNe: 'तिर्नुपर्ने TDS', noteEn: 'Withheld for IRD (25th)', noteNe: '२५ गते बुझाउने TDS' },
      { side: 'CR', accountCode: '2010', accountNameEn: 'Supplier Payable', accountNameNe: 'साहुलाई तिर्नुपर्ने', noteEn: 'Gross minus TDS withheld', noteNe: 'TDS घटाएर तिर्ने खुद रकम' },
    ],
    rules: [
      {
        labelEn: 'Pre-VAT TDS Example',
        labelNe: 'TDS उदाहरण',
        explainEn: 'On NPR 1,00,000 + NPR 13,000 VAT service at 1.5%: TDS = NPR 1,500; net payable to vendor = NPR 1,11,500.',
        explainNe: 'रू १,००,००० + भ्याट बिलमा १.५% TDS रू १,५०० हुन्छ; साहुलाई रू १,११,५०० तिर्नुपर्छ।',
      },
      {
        labelEn: 'Debit Note TDS Reversal',
        labelNe: 'खरिद फिर्तामा TDS मिलान',
        explainEn: 'Returning items before TDS deposit reverses GL 2200 automatically; after deposit it is flagged as tax credit.',
        explainNe: 'TDS बुझाउनु अघि सामान फिर्ता गर्दा TDS दायित्व स्वतः घट्छ।',
      },
    ],
    edgeCasesEn: [
      'Missing vendor PAN on bills over NPR 20,000 is flagged for Annex 7 compliance review.',
      'Reversing a bill after challan deposit keeps the historical challan sealed and documents credit carry-forward.',
    ],
    edgeCasesNe: [
      'ठूला खरिद बिलमा साहुको PAN खाली भए अनुसूची ७ जाँचको लागि चेतावनी देखिन्छ।',
      'भौचर जम्मा गरिसकेपछि खरिद फिर्ता भए पुरानो भौचर नछोई कर समायोजन नोट राखिन्छ।',
    ],
    primaryLinks: ['bill-tds', 'tds-challan'],
  },
  {
    id: 'payroll_assets',
    order: 6,
    icon: Wallet,
    actionTitleEn: 'How to Run SSF Payroll & Schedule 2 Depreciation',
    actionTitleNe: 'SSF तलब र अनुसूची २ ह्रासकट्टी कसरी चलाउने',
    shortTitleEn: 'Payroll & Assets',
    shortTitleNe: 'तलब र सम्पत्ति',
    roleEn: 'HR / Accountant',
    roleNe: 'एचआर / लेखापाल',
    timeEn: '4 min',
    timeNe: '४ मिनेट',
    glFocus: '5050 · 2300 · 1500',
    summaryEn:
      'Calculate monthly employee payroll with Nepal tax slabs, SSF 11%/20% split, 1% SST waivers, and Female 10% rebates—and depreciate Fixed Assets across Schedule 2 Pools A–E.',
    summaryNe:
      'कर्मचारीको मासिक तलब, SSF (११%/२०%), कर छुट र महिला १०% छुट गणना गर्नुहोस्; साथै अनुसूची २ अनुसार स्थिर सम्पत्तिको ह्रासकट्टी चलाउनुहोस्।',
    whyItMattersEn:
      'Replaces fragile Excel sheets for 1/3rd retirement caps, once-per-FY depreciation, and disposal gain/loss math.',
    whyItMattersNe:
      'जटिल एक्सेल फर्मुला बिना नै अवकाश कोष सीमा र वार्षिक ह्रासकट्टी शुद्ध रूपमा पोस्ट हुन्छ।',
    steps: [
      {
        titleEn: 'Compute & post monthly payroll and payslips',
        titleNe: 'मासिक तलब हिसाब र स्लिप पोस्ट गर्नुहोस्',
        detailEn:
          'Enter annual salary, SSF/EPF, and insurance—Kosh splits employer/employee SSF, calculates TDS, and books GL 5050/2200/2300.',
        detailNe:
          'वार्षिक तलब, SSF र बीमा राखेपछि मासिक तलब TDS र खुद भुक्तानी स्वतः तयार हुन्छ।',
        shortLink: 'payroll-run',
      },
      {
        titleEn: 'Remit Salary TDS (11112) & SSF contributions',
        titleNe: 'तलब TDS (११११२) र SSF कोष बुझाउनुहोस्',
        detailEn:
          'Settle withheld payroll taxes and SSF obligations right alongside vendor TDS challans.',
        detailNe:
          'कर्मचारीबाट काटिएको TDS र SSF रकम बैंक भौचर सहित दाखिला गर्नुहोस्।',
        shortLink: 'tds-challan',
      },
      {
        titleEn: 'Add fixed assets & run Schedule 2 depreciation',
        titleNe: 'स्थिर सम्पत्ति थप्नुहोस् र ह्रासकट्टी चलाउनुहोस्',
        detailEn:
          'Assign Pool A (5%), B (25%), C (20%), D (15%), or E with automatic Shrawan/Magh/Baisakh absorption factors.',
        detailNe:
          'खरिद महिना अनुसार समूह A–E मा ह्रासकट्टी र बिक्री नाफा/नोक्सान स्वतः गणना हुन्छ।',
        shortLink: 'asset-pool',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Confirm the active tax-slab year before locking monthly payroll runs.',
        doNe: 'मासिक तलब पोस्ट गर्नु अघि लागू कर स्ल्याब वर्ष ठीक छ भनी जाँच गर्नुहोस्।',
        dontEn: 'Don’t run Schedule 2 depreciation twice in the same fiscal year—Kosh guards against duplicates.',
        dontNe: 'एउटै आर्थिक वर्षमा दोहोर्‍याएर ह्रासकट्टी नचलाउनुहोस्।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '5050', accountNameEn: 'Salary & SSF Expense', accountNameNe: 'तलब तथा SSF खर्च', noteEn: 'Gross salary + employer SSF', noteNe: 'कुल तलब र रोजगारदाता SSF' },
      { side: 'CR', accountCode: '2200/2300', accountNameEn: 'TDS / SSF Payable', accountNameNe: 'TDS / SSF दायित्व', noteEn: 'Statutory withholdings', noteNe: 'कानुनी कोष/कर कट्टी' },
      { side: 'CR', accountCode: '1020', accountNameEn: 'Net Salary Payable/Bank', accountNameNe: 'खुद तलब भुक्तानी', noteEn: 'Take-home employee pay', noteNe: 'कर्मचारीको हातमा पर्ने तलब' },
    ],
    rules: [
      {
        labelEn: 'Schedule 2 Absorption & < NPR 2,000 Rule',
        labelNe: 'ह्रासकट्टी आधार र रू २,००० नियम',
        explainEn: 'Shrawan–Poush purchases get 100% base; Magh–Chaitra 2/3; Baisakh–Ashadh 1/3. Ending pool under NPR 2,000 writes off fully.',
        explainNe: 'साउन–पुस १००%, माघ–चैत २/३ र बैशाख–असार १/३ आधार लागू हुन्छ।',
      },
    ],
    edgeCasesEn: [
      'Asset disposals offset proceeds against the pool WDV and surface any balancing charge or terminal allowance.',
    ],
    edgeCasesNe: [
      'सम्पत्ति बिक्री गर्दा प्राप्त रकमलाई समूहको बाँकी मूल्यबाट घटाई नाफा/नोक्सान निकालिन्छ।',
    ],
    primaryLinks: ['payroll-run', 'tds-challan', 'asset-pool'],
  },
  {
    id: 'reports',
    order: 7,
    icon: Layers,
    actionTitleEn: 'How to File VAT Maskebari, Annex 13 & Audit Khata',
    actionTitleNe: 'भ्याट मास्केबारी, अनुसूची १३ र खाता बही कसरी हेर्ने',
    shortTitleEn: 'Reports & Maskebari',
    shortTitleNe: 'रिपोर्ट र मास्केबारी',
    roleEn: 'Accountant / Auditor',
    roleNe: 'लेखापाल / अडिटर्स',
    timeEn: '3 min',
    timeNe: '३ मिनेट',
    glFocus: 'Trial Balance · P&L · BS',
    summaryEn:
      'Generate live Monthly BS VAT Maskebari, Annex 13 counterparties (≥ NPR 1 Lakh), clickable Account Khata ledgers, Trial Balance, P&L, and Balance Sheet straight from posted vouchers.',
    summaryNe:
      'मासिक भ्याट मास्केबारी, १ लाख माथिको अनुसूची १३, कुनै पनि खाताको बही, सन्तुलन परीक्षण, नाफा-नोक्सान र वासलात तुरुन्त तयार हुन्छ।',
    whyItMattersEn:
      'Replaces days of manual spreadsheet copying before the 25th of every Nepali month with instant verified exports.',
    whyItMattersNe:
      'महिनाको २५ गते अघिको दिनभरको मिलान केही सेकेन्डमै त्रुटिरहित हुन्छ।',
    steps: [
      {
        titleEn: 'Filter Monthly VAT Maskebari & check Annex 13',
        titleNe: 'नेपाली महिना अनुसार भ्याट मास्केबारी र अनुसूची १३ हेर्नुहोस्',
        detailEn:
          'Compare 13% Output VAT vs Input VAT credit and verify every counterparty >= NPR 1,00,000.',
        detailNe:
          'बिक्री भ्याट र खरिद भ्याट तुलना गरी १ लाख माथिका पार्टीहरूको विवरण जाँच गर्नुहोस्।',
        shortLink: 'maskebari',
      },
      {
        titleEn: 'Drill into any GL Account Khata or export CSV/XLSX',
        titleNe: 'कुनै पनि खाताको बही (Khata) हेर्नुहोस् वा निर्यात गर्नुहोस्',
        detailEn:
          'Click Cash (1010), Bank (1020), or Rent (5020) in Trial Balance to open a live running-balance drawer.',
        detailNe:
          'सन्तुलन परीक्षणमा कुनै खाता थिचेर चलनचल्ती बाँकी सहित पूरा लेजर हेर्नुहोस्।',
        shortLink: 'khata-reports',
      },
      {
        titleEn: 'Check Nepal statutory compliance summaries',
        titleNe: 'नेपाल कर अनुपालन सारांश जाँच गर्नुहोस्',
        detailEn:
          'Open the Tax Advisor screen to inspect built-in Nepal tax rules grounded against your live ledger figures.',
        detailNe:
          'कर सल्लाहकार पेजमा तपाईंको वास्तविक हिसाबमा आधारित नेपाल कर नियमहरू हेर्नुहोस्।',
        shortLink: 'ask-advisor',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Confirm Trial Balance difference equals 0.00 before exporting statements to your auditor.',
        doNe: 'लेखापरीक्षकलाई पठाउनु अघि सन्तुलन परीक्षणको फरक ०.०० भएको पक्का गर्नुहोस्।',
        dontEn: 'Don’t forget to check pending Credit Notes inside the selected BS month before filing Maskebari.',
        dontNe: 'मास्केबारी पेश गर्नु अघि सो महिनाको क्रेडिट नोट समावेश छ/छैन नबिर्सनुहोस्।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '2100', accountNameEn: 'Output VAT Payable', accountNameNe: 'बिक्री भ्याट', noteEn: 'Offset at month end', noteNe: 'महिना अन्त्यमा मिलान' },
      { side: 'CR', accountCode: '1200', accountNameEn: 'Input VAT Credit', accountNameNe: 'खरिद भ्याट', noteEn: 'Net due paid to IRD', noteNe: 'बाँकी खुद भ्याट भुक्तानी' },
    ],
    rules: [
      {
        labelEn: 'Integer-Paisa Balance Guard',
        labelNe: 'पैसा सन्तुलन सुरक्षा',
        explainEn: 'All postings run in integer paisa so Assets = Liabilities + Equity never drifts by even NPR 0.01.',
        explainNe: 'सबै हिसाब पैसामा गरिने भएकाले वासलात कहिल्यै ०.०१ ले पनि बिग्रँदैन।',
      },
    ],
    edgeCasesEn: [
      'VAT returns are due by the 25th of the following BS month; CSV/XLSX exports include UTF-8 BOM for Nepali text in Excel.',
    ],
    edgeCasesNe: [
      'भ्याट विवरण अर्को महिनाको २५ गते भित्र बुझाउनुपर्छ; CSV/XLSX निर्यातले नेपाली फन्ट एक्सेलमा सही देखाउँछ।',
    ],
    primaryLinks: ['maskebari', 'khata-reports', 'ask-advisor'],
  },
  {
    id: 'safety',
    order: 8,
    icon: ShieldCheck,
    actionTitleEn: 'How to Back Up Books, Lock Periods & Close Ashadh 31',
    actionTitleNe: 'ब्याकअप सुरक्षित, अवधि लक र असार मसान्त कसरी बन्द गर्ने',
    shortTitleEn: 'Safety & Year-End',
    shortTitleNe: 'सुरक्षा र वर्षान्त',
    roleEn: 'Owner / Admin',
    roleNe: 'सञ्चालक / एडमिन',
    timeEn: '3 min',
    timeNe: '३ मिनेट',
    glFocus: '3020 · SHA-256 Chain',
    summaryEn:
      'Every audit record links via a SHA-256 hash chain so tampering is visible immediately. Download portable backups regularly and roll cleanly from Ashadh 31 into Shrawan 1.',
    summaryNe:
      'प्रत्येक अडिट रेकर्ड SHA-256 ह्यास चेनमा सुरक्षित छ। नियमित ब्याकअप लिनुहोस् र असार मसान्तमा सुरक्षित रूपमा नयाँ आर्थिक वर्ष सुरु गर्नुहोस्।',
    whyItMattersEn:
      'Protects against device loss, accidental edits to closed months, and messy year-end carry-forwards.',
    whyItMattersNe:
      'उपकरण हराउँदा वा बन्द महिनामा गल्ती प्रविष्टि हुँदा पनि तपाईंको खाता सुरक्षित रहन्छ।',
    steps: [
      {
        titleEn: 'Download verified backup JSON or encrypted archive',
        titleNe: 'प्रमाणित JSON वा इन्क्रिप्टेड ब्याकअप डाउनलोड गर्नुहोस्',
        detailEn:
          'Before restoring any backup, Kosh verifies its SHA-256 chain, Trial Balance, and Balance Sheet automatically.',
        detailNe:
          'कुनै पनि ब्याकअप रिस्टोर गर्दा कोषले पहिले ह्यास चेन र वासलात सन्तुलन जाँच गर्छ।',
        shortLink: 'backup-restore',
      },
      {
        titleEn: 'Post closing adjustments & roll into Shrawan 1',
        titleNe: 'वर्षान्त समायोजन र साउन १ मा रोलओभर गर्नुहोस्',
        detailEn:
          'Transfer Net Profit into Retained Earnings (3020), lock the old fiscal year, and reset INV-0001 cleanly.',
        detailNe:
          'खुद नाफा संचित नाफा (3020) मा सार्नुहोस्, पुरानो वर्ष लक गर्नुहोस् र साउन १ बाट INV-0001 सुरु गर्नुहोस्।',
        shortLink: 'year-end',
      },
    ],
    dosAndDonts: [
      {
        doEn: 'Keep weekly backup copies in two separate places (e.g., laptop + USB drive).',
        doNe: 'साप्ताहिक ब्याकअप कम्तिमा दुई सुरक्षित स्थान (ल्यापटप र पेनड्राइभ) मा राख्नुहोस्।',
        dontEn: 'Don’t hand-edit exported JSON backup files—it breaks the SHA-256 tamper-evident seal.',
        dontNe: 'ब्याकअप JSON फाइल हातले नचलाउनुहोस्—यसले सुरक्षा चेन टुट्छ।',
      },
    ],
    glImpact: [
      { side: 'DR', accountCode: '40xx/50xx', accountNameEn: 'Income / Expense Close', accountNameNe: 'आम्दानी / खर्च बन्द', noteEn: 'Zeros P&L accounts for new FY', noteNe: 'नयाँ वर्षका लागि खाता शून्य' },
      { side: 'CR', accountCode: '3020', accountNameEn: 'Retained Earnings', accountNameNe: 'संचित नाफा', noteEn: 'Receives FY net profit', noteNe: 'वार्षिक खुद नाफा हस्तान्तरण' },
    ],
    rules: [
      {
        labelEn: 'Tamper-Evident Hash Chain',
        labelNe: 'ह्यास चेन सुरक्षा',
        explainEn: 'Each audit log entry seals the prior entry’s SHA-256 fingerprint—any manual edit breaks the chain visibly.',
        explainNe: 'हरेक रेकर्ड अघिल्लो रेकर्डको डिजिटल छापसँग जोडिएकाले हेरफेर तुरुन्त देखिन्छ।',
      },
    ],
    edgeCasesEn: [
      'Closing a fiscal year blocks any back-dated postings inside that closed period unless an Admin records a reversing journal in the active year.',
    ],
    edgeCasesNe: [
      'आर्थिक वर्ष बन्द भएपछि पुरानो मितिमा प्रविष्टि रोकिन्छ; समायोजन चालु वर्षमै गर्नुपर्छ।',
    ],
    primaryLinks: ['year-end', 'backup-restore', 'setup-company'],
  },
];

export function getManualChapter(id: GuideTopicId): ManualChapter {
  return MANUAL_CHAPTERS.find((c) => c.id === id) ?? MANUAL_CHAPTERS[0];
}
