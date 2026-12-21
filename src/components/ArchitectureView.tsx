import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Copy,
  FileText,
  Layers,
  Lock,
  Package,
  Receipt,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { formatNpr } from '../core/bikramSambat';
import { FinancialSummary } from '../core/doubleEntry';
import {
  GuideTopicId,
  SHORT_LINK_REGISTRY,
  ShortLinkSlug,
  ShortLinkTarget,
  getShortLinkLabel,
} from '../core/navigation';
import { KoshLedgerState, Language } from '../core/types';
import { AnimatedWalkthroughPlayer } from './AnimatedWalkthroughPlayer';
import { DataTable } from './ui';
import startShopPhoto from '../assets/images/guide_start_shop.webp';
import posBillingPhoto from '../assets/images/guide_pos_billing.webp';
import inventoryStockPhoto from '../assets/images/guide_inventory_stock.webp';
import udharoKhataPhoto from '../assets/images/guide_udharo_khata.webp';
import taxPurchasesPhoto from '../assets/images/guide_tax_purchases.webp';
import reportsSafetyPhoto from '../assets/images/guide_reports_safety.webp';

interface ChapterMediaMeta {
  imageSrc?: string;
  altEn: string;
  altNe: string;
  captionEn: string;
  captionNe: string;
  svgKind?: 'payroll' | 'safety';
}

const CHAPTER_MEDIA: Record<GuideTopicId, ChapterMediaMeta> = {
  start: {
    imageSrc: startShopPhoto,
    altEn: 'Bright Nepali retail shop counter with laptop open to Kosh accounting ledger',
    altNe: 'कोष लेखा सफ्टवेयर खुलेको उज्यालो नेपाली पसल काउन्टर',
    captionEn: 'Daily shop workspace running completely offline inside your browser.',
    captionNe: 'इन्टरनेट बिना नै ब्राउजरमा चल्ने दैनिक पसल कार्यस्थान।',
  },
  sales: {
    imageSrc: posBillingPhoto,
    altEn: 'Point of sale checkout counter printing 80mm thermal VAT receipt next to QR payment stand',
    altNe: '८० मिमि थर्मल रसिद र क्यूआर पेमेन्ट स्ट्यान्ड भएको बिक्री काउन्टर',
    captionEn: 'Print A4 IRD Tax Invoices or compact 80mm thermal POS receipts in one click.',
    captionNe: 'एक क्लिकमा A4 कर बीजक वा ८० मिमि थर्मल POS रसिद छाप्नुहोस्।',
  },
  inventory: {
    imageSrc: inventoryStockPhoto,
    altEn: 'Organized retail and wholesale stock shelves with tea cartons and grain sacks',
    altNe: 'चिया कार्टुन र अन्नका बोरा मिलाएर राखिएको व्यवस्थित गोदाम',
    captionEn: 'Physical stock counts, FEFO expiry batches, and GL 1300 stay synchronized.',
    captionNe: 'गोदामको स्टक, म्याद लट (FEFO) र लेखा खाता सधैं मिलान हुन्छ।',
  },
  udharo: {
    imageSrc: udharoKhataPhoto,
    altEn: 'Business owner and supplier reviewing party Udharo khata and mobile QR settlement',
    altNe: 'साहु र व्यापारीले उधारो खाता र मोबाइल क्यूआर भुक्तानी मिलाउँदै',
    captionEn: 'Every credit bill updates customer Udharo, 30/60/90 aging, and QR bank matching.',
    captionNe: 'हरेक उधारो बिलले ग्राहक बाँकी, बक्यौता अवधि र क्यूआर मिलान अद्यावधिक गर्छ।',
  },
  purchases: {
    imageSrc: taxPurchasesPhoto,
    altEn: 'Printed supplier tax invoice, accounting payment voucher pad, pen, and calculator',
    altNe: 'साहुको कर बीजक, भुक्तानी भौचर र हिसाब गर्ने क्यालकुलेटर',
    captionEn: '13% Input VAT credit and withholding TDS calculated strictly on pre-VAT base.',
    captionNe: '१३% खरिद भ्याट र TDS कटौती जहिले पनि भ्याट बाहेकको रकममा गणना हुन्छ।',
  },
  payroll_assets: {
    svgKind: 'payroll',
    altEn: 'Nepal Salary Tax Slabs, SSF 31% split, and Schedule 2 Asset Pools A-E diagram',
    altNe: 'नेपाल तलब कर स्ल्याब, SSF ३१% र अनुसूची २ सम्पत्ति ह्रासकट्टी चित्र',
    captionEn: 'Automated FY 2083/84 salary tax slabs, SSF remittance, and Schedule 2 Pools A–E.',
    captionNe: 'आव २०८३/८४ तलब कर, SSF दाखिला र अनुसूची २ स्थिर सम्पत्ति ह्रासकट्टी।',
  },
  reports: {
    imageSrc: reportsSafetyPhoto,
    altEn: 'Clean desk with printed financial statements, balance sheet binder, laptop, and backup drive',
    altNe: 'प्रिन्ट गरिएको वासलात रिपोर्ट, ल्यापटप र ब्याकअप ड्राइभ भएको डेस्क',
    captionEn: 'Instant monthly VAT Maskebari, Annex 13 (>= NPR 1 Lakh), and clickable Khata.',
    captionNe: 'मासिक भ्याट मास्केबारी, अनुसूची १३ र खाता बही तुरुन्त तयार हुन्छ।',
  },
  safety: {
    svgKind: 'safety',
    altEn: 'SHA-256 tamper-evident audit chain, portable JSON restore verification, and Ashadh 31 closing',
    altNe: 'SHA-256 सुरक्षा चेन, JSON ब्याकअप र असार मसान्त वर्ष बन्द प्रक्रिया',
    captionEn: 'Cryptographic SHA-256 audit sealing, verified JSON restore, and Ashadh 31 lock.',
    captionNe: 'SHA-256 सुरक्षा चेन, प्रमाणित रिस्टोर र असार मसान्त वर्ष बन्द सुरक्षा।',
  },
};

interface ArchitectureViewProps {
  state: KoshLedgerState;
  summary: FinancialSummary;
  language: Language;
  initialTopic?: GuideTopicId;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

interface ChapterStep {
  titleEn: string;
  titleNe: string;
  detailEn: string;
  detailNe: string;
  shortLink: ShortLinkSlug;
}

interface ChapterRule {
  labelEn: string;
  labelNe: string;
  explainEn: string;
  explainNe: string;
}

interface EncyclopediaChapter {
  id: GuideTopicId;
  icon: typeof BookOpen;
  titleEn: string;
  titleNe: string;
  plainSummaryEn: string;
  plainSummaryNe: string;
  whyItMattersEn: string;
  whyItMattersNe: string;
  steps: ChapterStep[];
  rules: ChapterRule[];
  primaryLinks: ShortLinkSlug[];
}

const CHAPTERS: EncyclopediaChapter[] = [
  {
    id: 'start',
    icon: Compass,
    titleEn: '1. Start Here: 5-Minute Setup & Daily Routine',
    titleNe: '१. यहाँबाट सुरु गर्नुहोस्: ५ मिनेट सेटअप र दैनिक काम',
    plainSummaryEn:
      'Kosh works completely offline inside your browser—nothing stops if the internet goes down. In five minutes, set your shop name and PAN/VAT, then follow a simple daily rhythm: sell, collect Udharo, log supplier bills, and download a safety backup.',
    plainSummaryNe:
      'कोष तपाईंको ब्राउजरमै पूर्ण रूपमा अफलाइन चल्छ—इन्टरनेट नहुँदा पनि काम रोकिँदैन। पहिले आफ्नो पसलको नाम र PAN/VAT राख्नुहोस्, अनि दैनिक बिक्री, उधारो, खरिद र ब्याकअप लिने सरल बानी बसाल्नुहोस्।',
    whyItMattersEn:
      'You never lose a bill or mix personal cash with shop credit. Every entry automatically writes both sides of your accounting books.',
    whyItMattersNe:
      'तपाईंको कुनै बिल हराउँदैन र पसलको हिसाब र व्यक्तिगत नगद मिसिँदैन। प्रत्येक प्रविष्टिले स्वतः दोहोरो लेखा बनाउँछ।',
    steps: [
      {
        titleEn: 'Step 1 — Enter Your Real Business Name, PAN & Starting Cash',
        titleNe: 'चरण १ — वास्तविक व्यवसायको नाम, PAN र सुरुवाती नगद राख्नुहोस्',
        detailEn:
          'Open Business Profile to edit company details—or click "Start Fresh Business Books" to clear sample demo data and enter your real opening Cash & Bank balance.',
        detailNe:
          'कम्पनीको नाम/PAN सच्याउनुहोस् वा डेमो डाटा हटाएर आफ्नो वास्तविक नगद/बैंक मौज्दातबाट नयाँ खाता सुरु गर्नुहोस्।',
        shortLink: 'setup-company',
      },
      {
        titleEn: 'Step 2 — Check Morning Numbers on Overview',
        titleNe: 'चरण २ — बिहानको अवस्था ड्यासबोर्डमा हेर्नुहोस्',
        detailEn:
          'Check yesterday’s net sales, net 13% VAT position, pending Udharo receivables, and any tax due by the 25th of the Nepali month.',
        detailNe:
          'कुल बिक्री, तिर्नुपर्ने भ्याट, उठ्न बाँकी उधारो र २५ गतेभित्र बुझाउनुपर्ने कर एकै ठाउँमा हेर्नुहोस्।',
        shortLink: 'overview',
      },
      {
        titleEn: 'Step 3 — Sync Queued Bills When Internet Returns',
        titleNe: 'चरण ३ — इन्टरनेट आउँदा अफलाइन बिल CBMS मा पठाउनुहोस्',
        detailEn:
          'Bills issued offline wait safely in your CBMS queue. When online, click Sync CBMS Queue once—or back up your ledger to a JSON file at closing.',
        detailNe:
          'अफलाइनमा काटेका बिलहरू सुरक्षित लाममा बस्छन्। नेट आएपछि एक क्लिकमा सिंक गर्नुहोस् वा दिनको अन्त्यमा ब्याकअप लिनुहोस्।',
        shortLink: 'backup-restore',
      },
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
        explainEn: 'Nepal’s fiscal year runs Shrawan 1 to Ashadh End. Every Bikram Sambat date automatically picks the right Fiscal Year.',
        explainNe: 'नेपालको आर्थिक वर्ष साउन १ देखि असार मसान्तसम्म चल्छ। मिति राख्दा आर्थिक वर्ष स्वतः छानिन्छ।',
      },
    ],
    primaryLinks: ['setup-company', 'overview', 'pos-sale'],
  },
  {
    id: 'sales',
    icon: FileText,
    titleEn: '2. Sales, POS & 13% VAT E-Billing',
    titleNe: '२. बिक्री, POS र १३% भ्याट ई-बिलिङ',
    plainSummaryEn:
      'Use Quick POS for walk-in retail counters and Tax Invoices for multi-line B2B/VAT bills. Under Nepal IRD Electronic Billing rules, once a bill is issued, it can never be edited or deleted—if a mistake happens, you issue a linked Credit Note instead.',
    plainSummaryNe:
      'दैनिक खुद्रा बिक्रीको लागि POS र व्यवसायिक भ्याट बिलको लागि कर बीजक प्रयोग गर्नुहोस्। IRD नियम अनुसार बिल काटेपछि सच्याउन वा मेटाउन मिल्दैन—गल्ती भएमा क्रेडिट नोट मार्फत मिलाइन्छ।',
    whyItMattersEn:
      'Keeps an unbroken bill number sequence (INV-2083/84-0001, 0002...) and tracks Original vs Copy-of-Original prints automatically so IRD audits pass cleanly.',
    whyItMattersNe:
      'बिल नम्बरको क्रम टुट्दैन र पहिलो पटक "ORIGINAL" तथा दोस्रो पटक "COPY OF ORIGINAL - 1" स्वतः छापिन्छ।',
    steps: [
      {
        titleEn: 'Quick POS Retail Billing (Cash, Bank/QR or Udharo)',
        titleNe: 'छिटो POS बिलिङ (नगद, क्यूआर वा उधारो)',
        detailEn:
          'Tap items, pick Cash / Bank QR / Udharo, and print either an A4 VAT Tax Invoice or an 80mm thermal POS slip.',
        detailNe:
          'सामान ट्याप गर्नुहोस्, भुक्तानी माध्यम छान्नुहोस् र A4 वा ८० मिमि थर्मल रसिद छाप्नुहोस्।',
        shortLink: 'pos-sale',
      },
      {
        titleEn: 'Full Multi-Line VAT Invoice Form',
        titleNe: 'पूर्ण कर बीजक फारम',
        detailEn:
          'Create itemized B2B invoices with per-line discounts, VAT-exempt items, and bulk unit conversion (e.g., Cartoon vs Piece).',
        detailNe:
          'छुट, भ्याट छुट हुने सामान र कार्टुन/थान रूपान्तरण सहित कर बीजक बनाउनुहोस्।',
        shortLink: 'new-invoice',
      },
      {
        titleEn: 'Full or Partial Credit Note (Sales Return)',
        titleNe: 'पूर्ण वा आंशिक क्रेडिट नोट (बिक्री फिर्ता)',
        detailEn:
          'Select an issued bill, enter returned quantities and a mandatory IRD reason—Kosh restores inventory, reverses 13% Output VAT, and reduces Udharo.',
        detailNe:
          'जारी बिल छानेर फिर्ता संख्या र कारण लेख्नुहोस्—कोषले स्टक, भ्याट र उधारो स्वतः मिलाउँछ।',
        shortLink: 'tax-invoice',
      },
    ],
    rules: [
      {
        labelEn: '13% VAT on Whole Bill Subtotal',
        labelNe: 'कुल करयोग्य रकममा १३% भ्याट',
        explainEn: 'Tax-exempt items (like Dal) stay 0% VAT; taxable items are summed after line discounts and taxed at exactly 13%.',
        explainNe: 'भ्याट छुट सामानमा ०% र बाँकी करयोग्य रकममा १३% भ्याट गणना हुन्छ।',
      },
      {
        labelEn: 'Print Watermark Protection',
        labelNe: 'प्रिन्ट प्रतिलिपि नियन्त्रण',
        explainEn: 'First print reads ORIGINAL TAX INVOICE. Every reprint logs your name/time and stamps COPY OF ORIGINAL - 1, 2, etc.',
        explainNe: 'पहिलो प्रिन्टमा ORIGINAL र पछि जति पटक प्रिन्ट गरे पनि COPY OF ORIGINAL - १, २ देखिन्छ।',
      },
    ],
    primaryLinks: ['pos-sale', 'new-invoice', 'tax-invoice'],
  },
  {
    id: 'inventory',
    icon: Package,
    titleEn: '3. Inventory, Stock Cost (WAC) & Expiry (FEFO)',
    titleNe: '३. मौज्दात, औसत लागत (WAC) र म्याद जाँच (FEFO)',
    plainSummaryEn:
      'Every time you buy or sell stock, Kosh updates both your physical shelf count and your Accounting Inventory Balance (GL 1300) at the exact same moment using Nepal Accounting Standard (NAS 02) Weighted Average Cost.',
    plainSummaryNe:
      'सामान किन्दा वा बेच्दा कोषले तपाईंको भौतिक स्टक र लेखा खाता (GL 1300) दुवै एकैसाथ अद्यावधिक गर्छ। लागत गणना औसत मूल्य (WAC) विधिबाट हुन्छ।',
    whyItMattersEn:
      'You always know your real profit margin on every sale, never accidentally sell expired medicine/food lots, and keep stock books balanced to the paisa.',
    whyItMattersNe:
      'प्रत्येक बिक्रीमा वास्तविक नाफा थाहा हुन्छ र म्याद गुज्रिएको सामान बेच्नबाट प्रणालीले आफै रोक्छ।',
    steps: [
      {
        titleEn: 'Add Products, Units & Reorder Alerts',
        titleNe: 'नयाँ सामान, एकाइ र न्युनतम स्टक सीमा थप्नुहोस्',
        detailEn:
          'Define a base unit (e.g. Sack, Jar) and an optional bulk unit (e.g. 1 Carton = 10 Boxes) so you can buy in Cartons and sell in Boxes.',
        detailNe:
          'ससानो एकाइ र थोक एकाइ (जस्तै १ कार्टुन = १० बट्टा) सेट गर्नुहोस्।',
        shortLink: 'stock-adjust',
      },
      {
        titleEn: 'Write Off Expired or Damaged Stock',
        titleNe: 'म्याद सकिएको वा बिग्रिएको सामान घटाउनुहोस्',
        detailEn:
          'Use Stock Adjustment Out to remove expired lots or wastage—Kosh automatically posts Shrinkage Expense (GL 5060) and lowers Stock Asset (GL 1300).',
        detailNe:
          'म्याद सकिएको वा टुटेफुटेको सामान घटाउँदा नोक्सानी खर्च स्वतः लेखिन्छ।',
        shortLink: 'stock-adjust',
      },
    ],
    rules: [
      {
        labelEn: 'FEFO (First-Expired, First-Out)',
        labelNe: 'FEFO म्याद प्राथमिकता',
        explainEn: 'Batches closest to expiry are picked first automatically. Completely expired batches are blocked from sale until written off.',
        explainNe: 'पहिला म्याद सकिने लट पहिला बिक्री हुन्छ। म्याद गुज्रिएको लट बिक्री गर्न पाइँदैन।',
      },
      {
        labelEn: 'Landed Cost Blending',
        labelNe: 'ढुवानी खर्च समायोजन',
        explainEn: 'Freight or customs added on a purchase bill is folded into the item’s Weighted Average Cost instead of vanishing into generic expense.',
        explainNe: 'सामान किन्दा लागेको ढुवानी खर्च स्वतः सामानको लागत मूल्यमा जोडिन्छ।',
      },
    ],
    primaryLinks: ['stock-adjust', 'bill-tds', 'pos-sale'],
  },
  {
    id: 'udharo',
    icon: Users,
    titleEn: '4. Udharo (Credit Khata), Aging & Bank/QR Matching',
    titleNe: '४. उधारो खाता, बक्यौता अवधि र बैंक/क्यूआर मिलान',
    plainSummaryEn:
      'No separate paper notebook needed. Whenever you make a credit sale or buy on credit from a supplier, Kosh updates their Udharo balance, tracks how many days overdue each bill is, warns before breaking credit limits, and lets you log Cash/QR settlements.',
    plainSummaryNe:
      'छुट्टै कागजी उधारो कापी राख्नु पर्दैन। उधारो बिक्री वा खरिद गर्दा पार्टीको बाँकी रकम, कति दिन पुरानो भयो र उधारो सीमा नाघेको छ कि छैन तुरुन्त देखिन्छ।',
    whyItMattersEn:
      'Stops bad debt early with 30/60/90-day aging and lets you hand any customer or supplier a clean, itemized Party Statement on demand.',
    whyItMattersNe:
      '३०/६०/९० दिनको बक्यौता तालिकाले समयमै उधारो उठाउन मद्दत गर्छ र ग्राहकलाई तुरुन्त स्टेटमेन्ट दिन सकिन्छ।',
    steps: [
      {
        titleEn: 'Collect Customer Dues or Pay Suppliers',
        titleNe: 'ग्राहकबाट पैसा लिनुहोस् वा साहुलाई तिर्नुहोस्',
        detailEn:
          'Log Cash, Bank/QR, or Cheque settlements—Kosh creates a sequential Udharo receipt (UDH-...) and updates receivables/payables immediately.',
        detailNe:
          'नगद, क्यूआर वा चेक भुक्तानी दर्ता गर्दा रसिद नम्बर र खाता दुवै तुरुन्त अद्यावधिक हुन्छ।',
        shortLink: 'udharo-settle',
      },
      {
        titleEn: 'Manage Party PAN/VAT, Credit Limits & Statements',
        titleNe: 'पार्टी विवरण, उधारो सीमा र स्टेटमेन्ट',
        detailEn:
          'Add or edit any party’s 9-digit PAN/VAT and Credit Limit (NPR), then open or print their chronological Statement of Account.',
        detailNe:
          'ग्राहक वा साहुको ९-अंकको PAN, उधारो सीमा र पूरा हिसाब विवरण हेर्नुहोस्।',
        shortLink: 'party-master',
      },
      {
        titleEn: 'Reconcile Fonepay / eSewa / ConnectIPS Settlements',
        titleNe: 'फोनपे / ईसेवा / बैंक सेटलमेन्ट मिलान',
        detailEn:
          'Match QR payouts against your Bank/QR invoices and record MDR gateway charges (e.g., NPR 250 fee on NPR 50,000 settlement) automatically.',
        detailNe:
          'क्यूआरबाट बैंकमा आएको रकम र काटिएको सेवा शुल्क (MDR) बिलसँग मिलाउनुहोस्।',
        shortLink: 'bank-recon',
      },
    ],
    rules: [
      {
        labelEn: 'Credit Limit Guardrail',
        labelNe: 'उधारो सीमा सुरक्षा',
        explainEn: 'If a credit sale pushes a customer past their Credit Limit, Kosh warns the cashier and asks for explicit confirmation before posting.',
        explainNe: 'उधारो सीमा नाघ्ने बिल काट्न खोज्दा कोषले पहिले नै सचेत गराएर पुष्टि माग्छ।',
      },
    ],
    primaryLinks: ['udharo-settle', 'party-master', 'bank-recon'],
  },
  {
    id: 'purchases',
    icon: Receipt,
    titleEn: '5. Purchases, Withholding TDS & Debit Notes',
    titleNe: '५. खरिद, TDS कटौती र डेबिट नोट',
    plainSummaryEn:
      'Log supplier stock bills, shop rent, freight, and consultancy fees. Kosh computes 13% Input VAT credit and deducts Nepal statutory TDS on the pre-VAT base amount—always reminding you of the 25th-of-following-BS-month IRD deposit deadline.',
    plainSummaryNe:
      'सामान खरिद, पसल भाडा वा परामर्श खर्च दर्ता गर्दा भ्याट बाहेकको मूल रकममा स्वतः TDS गणना हुन्छ र अर्को महिनाको २५ गते भित्र दाखिला गर्ने म्याद देखिन्छ।',
    whyItMattersEn:
      'Prevents costly IRD TDS penalties and ensures returning goods via a Purchase Debit Note also shrinks any undeposited TDS so you never over-pay tax or corrupt supplier balances.',
    whyItMattersNe:
      'TDS जरिवानाबाट बचाउँछ र खरिद फिर्ता (डेबिट नोट) गर्दा नबुझाएको TDS पनि स्वतः समायोजन हुन्छ।',
    steps: [
      {
        titleEn: 'Record Purchase / Expense Bill with Auto TDS',
        titleNe: 'TDS सहित खरिद वा खर्च बिल दर्ता गर्नुहोस्',
        detailEn:
          'Pick Vendor, toggle 13% VAT bill if applicable, choose TDS rule (10% Rent, 1.5% VAT Service/Contract, 15% PAN Service), and optionally restock inventory.',
        detailNe:
          'साहु र भ्याट बिल छान्नुहोस्, भाडा/सेवा अनुसार TDS नियम लगाउनुहोस् र चाहिएमा स्टक पनि थप्नुहोस्।',
        shortLink: 'bill-tds',
      },
      {
        titleEn: 'Deposit Pending Vendor, Rent & Salary TDS Challans',
        titleNe: 'बाँकी TDS र SSF बैंक दाखिला गर्नुहोस्',
        detailEn:
          'View every unpaid Vendor TDS, Salary TDS (Heading 11112), and SSF contribution due by the 25th and clear them in one click with your voucher/challan.',
        detailNe:
          '२५ गतेभित्र तिर्नुपर्ने साहु र तलब TDS तथा SSF दायित्व एकै ठाउँबाट दाखिला गर्नुहोस्।',
        shortLink: 'tds-challan',
      },
    ],
    rules: [
      {
        labelEn: 'TDS Always Excludes 13% VAT',
        labelNe: 'TDS जहिले पनि भ्याट बाहेकको रकममा',
        explainEn: 'For a NPR 1,00,000 + NPR 13,000 VAT service bill at 1.5%, TDS is NPR 1,500 (on 1,00,000), leaving NPR 1,11,500 payable to the vendor.',
        explainNe: 'रू १,००,००० + भ्याट बिलमा १.५% TDS रू १,५०० हुन्छ र साहुलाई रू १,११,५०० तिर्नुपर्छ।',
      },
      {
        labelEn: 'Smart Debit Note TDS Reversal',
        labelNe: 'खरिद फिर्तामा TDS समायोजन',
        explainEn: 'Returning goods before TDS is deposited proportionally reverses GL 2200 TDS Payable; if already deposited, Kosh notes the annual tax credit.',
        explainNe: 'TDS दाखिला अघि सामान फिर्ता गर्दा TDS दायित्व स्वतः घट्छ।',
      },
    ],
    primaryLinks: ['bill-tds', 'tds-challan'],
  },
  {
    id: 'payroll_assets',
    icon: Wallet,
    titleEn: '6. Payroll, SSF & Schedule 2 Fixed Assets',
    titleNe: '६. तलब, SSF र अनुसूची २ स्थिर सम्पत्ति',
    plainSummaryEn:
      'Run monthly employee payroll using either the Finance Act FY 2083/84 Unified Tax Slabs or the FY 2082/83 Classic Slabs, track Social Security Fund (SSF) 1% SST waivers and Female 10% rebates, and manage fixed assets across Income Tax Act Schedule 2 Pools A–E.',
    plainSummaryNe:
      'कर्मचारीको मासिक तलब, SSF कर छुट र महिला १०% कर छुट सहित हिसाब राख्नुहोस्, र पसलका कम्प्युटर/गाडी/मेसिन जस्ता स्थिर सम्पत्तिहरूको अनुसूची २ अनुसार ह्रासकट्टी र बिक्री लेख्नुहोस्।',
    whyItMattersEn:
      'Eliminates spreadsheet errors on 1/3rd retirement caps, enforces once-per-FY Schedule 2 depreciation, and handles Pool Disposals & < NPR 2,000 write-offs cleanly.',
    whyItMattersNe:
      'अवकाश कोष सीमा र ह्रासकट्टीको हिसाब म्यानुअल एक्सेल बिना नै वर्षमा एकपटक शुद्ध रूपमा हुन्छ।',
    steps: [
      {
        titleEn: 'Compute & Post Monthly Payroll',
        titleNe: 'मासिक तलब र कर हिसाब पोस्ट गर्नुहोस्',
        detailEn:
          'Enter annual salary, SSF/EPF contribution, and life/health insurance—Kosh splits employer vs employee SSF (20%/11%), computes monthly TDS, and books GL 5050/2200/2300.',
        detailNe:
          'वार्षिक तलब, SSF र बीमा राखेपछि मासिक तलब TDS र खुद भुक्तानी स्वतः तयार हुन्छ।',
        shortLink: 'payroll-run',
      },
      {
        titleEn: 'Deposit Monthly Salary TDS & SSF Remittance',
        titleNe: 'तलब TDS र SSF कोष दाखिला गर्नुहोस्',
        detailEn:
          'Clear GL 2200 Salary TDS (IRD Heading 11112) and GL 2300 SSF/PF liabilities right alongside vendor TDS.',
        detailNe:
          'कर्मचारीबाट काटिएको तलब TDS र SSF रकम बैंक भौचर सहित दाखिला गर्नुहोस्।',
        shortLink: 'tds-challan',
      },
      {
        titleEn: 'Manage Pools A–E Assets, Run Depreciation or Dispose',
        titleNe: 'स्थिर सम्पत्ति थप्नुहोस्, ह्रासकट्टी कटाउनुहोस् वा बिक्री गर्नुहोस्',
        detailEn:
          'Capitalize computers (Pool B 25%), vehicles (Pool C 20%), or machinery (Pool D 15%) with 100%/2/3/1/3 BS month absorption—or record an asset sale with gain/loss calculation.',
        detailNe:
          'खरिद महिना अनुसार ह्रासकट्टी गणना गर्नुहोस् र सम्पत्ति बेच्दा नाफा/नोक्सान स्वतः लेख्नुहोस्।',
        shortLink: 'asset-pool',
      },
    ],
    rules: [
      {
        labelEn: 'Schedule 2 Absorption & < NPR 2,000 Rule',
        labelNe: 'ह्रासकट्टी र रू २,००० मुनिको नियम',
        explainEn: 'Shrawan–Poush purchases get 100% base; Magh–Chaitra 2/3; Baisakh–Ashadh 1/3. If any pool ends under NPR 2,000, the remainder writes off in full.',
        explainNe: 'साउन–पुस १००%, माघ–चैत २/३ र बैशाख–असार १/३ आधार लागू हुन्छ।',
      },
    ],
    primaryLinks: ['payroll-run', 'tds-challan', 'asset-pool'],
  },
  {
    id: 'reports',
    icon: Layers,
    titleEn: '7. Monthly VAT Maskebari, Annex 13 & Account Khata',
    titleNe: '७. मासिक भ्याट मास्केबारी, अनुसूची १३ र खाता बही',
    plainSummaryEn:
      'Every statement your accountant or IRD portal asks for is generated live from your vouchers: Monthly BS VAT Maskebari (Bikri & Kharid Khata), Annex 13 counterparties above NPR 1 Lakh, clickable Account Khata ledgers, Trial Balance, P&L, and Balance Sheet.',
    plainSummaryNe:
      'तपाईंको लेखापरीक्षक वा IRD पोर्टललाई चाहिने मासिक भ्याट मास्केबारी, १ लाख माथिको अनुसूची १३, कुनै पनि खाताको बही, नाफा-नोक्सान र वासलात तुरुन्त तयार हुन्छ।',
    whyItMattersEn:
      'What normally takes days of manual Excel matching before the 25th of every Nepali month happens in seconds with zero copy-paste mistakes.',
    whyItMattersNe:
      'हरेक महिनाको २५ गते अघि लाग्ने दिनभरको हिसाब मिलान केही सेकेन्डमै त्रुटिरहित रूपमा तयार हुन्छ।',
    steps: [
      {
        titleEn: 'Filter VAT Maskebari by Nepali Month & Check Annex 13',
        titleNe: 'नेपाली महिना अनुसार भ्याट मास्केबारी र अनुसूची १३ हेर्नुहोस्',
        detailEn:
          'Pick Shrawan through Ashadh to inspect taxable sales, exempt sales, 13% Output VAT vs Input VAT, and parties >= NPR 1,00,000.',
        detailNe:
          'साउनदेखि असारसम्मको महिना छानेर तिर्नुपर्ने भ्याट र १ लाख माथिका पार्टीहरूको विवरण हेर्नुहोस्।',
        shortLink: 'maskebari',
      },
      {
        titleEn: 'Drill Into Any GL Account Ledger (Khata) or Create Custom Accounts',
        titleNe: 'कुनै पनि खाताको विवरण (Khata) हेर्नुहोस् वा नयाँ खाता बनाउनुहोस्',
        detailEn:
          'Click any account (Cash 1010, Bank 1020, Rent 5020) for a chronological running-balance Khata—or add custom 4-digit expense/income codes.',
        detailNe:
          'नगद, बैंक वा खर्च खातामा क्लिक गरेर चलनचल्ती बाँकी हेर्नुहोस् वा नयाँ खाता थप्नुहोस्।',
        shortLink: 'khata-reports',
      },
      {
        titleEn: 'Ask the Hybrid Tax & Compliance Advisor',
        titleNe: 'कर सल्लाहकारसँग प्रश्न सोध्नुहोस्',
        detailEn:
          'Get instant answers backed by your real ledger figures—powered by AI when online and Kosh’s built-in Nepal tax rules when offline.',
        detailNe:
          'अनलाइन हुँदा AI र अफलाइन हुँदा कोषको कर इन्जिनबाट तुरुन्त सल्लाह लिनुहोस्।',
        shortLink: 'ask-advisor',
      },
    ],
    rules: [
      {
        labelEn: 'Assets Always Equal Liabilities + Equity',
        labelNe: 'सम्पत्ति = दायित्व + पूँजी सन्तुलन',
        explainEn: 'Every transaction runs through an integer-paisa balance guard so your Balance Sheet never drifts by even NPR 0.01.',
        explainNe: 'हरेक प्रविष्टि पैसामा सन्तुलित हुने भएकाले वासलात कहिल्यै बिग्रँदैन।',
      },
    ],
    primaryLinks: ['maskebari', 'khata-reports', 'ask-advisor'],
  },
  {
    id: 'safety',
    icon: ShieldCheck,
    titleEn: '8. Year-End Closing (Ashad 31) & Data Safety',
    titleNe: '८. वर्षान्त बन्द (असार मसान्त) र डाटा सुरक्षा',
    plainSummaryEn:
      'Your ledger is chained with SHA-256 cryptographic hashes so tampered history is immediately flagged. Save JSON backups regularly—Kosh verifies the hash chain, Trial Balance, and Balance Sheet before allowing any restore. At Ashad 31, roll into Shrawan 1 in one guided step.',
    plainSummaryNe:
      'तपाईंको खाता SHA-256 सुरक्षा चेनमा सुरक्षित छ। नियमित JSON ब्याकअप राख्नुहोस्—रिस्टोर गर्दा कोषले पहिले सन्तुलन र सुरक्षा जाँच गर्छ। असार मसान्तमा एक क्लिकमै नयाँ वर्षमा सार्न सकिन्छ।',
    whyItMattersEn:
      'Zero chance of corrupting your books during a device swap or accidentally posting into a closed previous fiscal year.',
    whyItMattersNe:
      'मोबाइल/कम्प्युटर फेर्दा वा वर्ष बन्द गर्दा खाता बिग्रने र पुरानो वर्षमा गल्ती प्रविष्टि हुने जोखिम रहँदैन।',
    steps: [
      {
        titleEn: 'Post Year-End Adjustments & Roll Over Fiscal Year',
        titleNe: 'वर्षान्त समायोजन र नयाँ आर्थिक वर्ष सुरु गर्नुहोस्',
        detailEn:
          'Post manual journal entries, verify Trial Balance equality, transfer Net Profit into Retained Earnings (3020), lock the old FY, and reset INV-0001 for Shrawan 1.',
        detailNe:
          'नाफा रकम संचित नाफामा सारी पुरानो आर्थिक वर्ष लक गर्नुहोस् र साउन १ बाट INV-0001 सुरु गर्नुहोस्।',
        shortLink: 'year-end',
      },
      {
        titleEn: 'Download Backup or Verify & Restore Ledger JSON',
        titleNe: 'अफलाइन ब्याकअप डाउनलोड वा प्रमाणित रिस्टोर गर्नुहोस्',
        detailEn:
          'Export a full portable JSON snapshot anytime, or upload a backup file—Kosh validates the SHA-256 chain and Balance Sheet before committing.',
        detailNe:
          'कुनै पनि बेला पूरा ब्याकअप डाउनलोड गर्नुहोस् वा प्रमाणित जाँच पछि सुरक्षित रिस्टोर गर्नुहोस्।',
        shortLink: 'backup-restore',
      },
    ],
    rules: [
      {
        labelEn: 'Tamper-Evident Audit Chain',
        labelNe: 'अपरिवर्तनीय अडिट चेन',
        explainEn: 'Each audit entry seals the previous entry’s SHA-256 fingerprint—any manual file tampering breaks the chain visibly.',
        explainNe: 'हरेक रेकर्ड अघिल्लो रेकर्डको डिजिटल छापसँग जोडिएकाले डाटा हेरफेर तुरुन्त पत्ता लाग्छ।',
      },
    ],
    primaryLinks: ['year-end', 'backup-restore', 'setup-company'],
  },
];

type DemoScenario = 'CASH_SALE' | 'UDHARO_SALE' | 'CREDIT_NOTE' | 'TDS_PURCHASE';

const DEMO_SCENARIOS: Record<
  DemoScenario,
  {
    titleEn: string;
    titleNe: string;
    exampleEn: string;
    exampleNe: string;
    movements: Array<{ account: string; effect: 'DR' | 'CR'; amount: string; whyEn: string; whyNe: string }>;
  }
> = {
  CASH_SALE: {
    titleEn: 'Cash Retail Sale (NPR 1,000 + 13% VAT)',
    titleNe: 'नगद बिक्री (रू १,००० + १३% भ्याट)',
    exampleEn: 'Customer buys 1 taxable item worth NPR 1,000 (cost NPR 720) and pays Cash.',
    exampleNe: 'ग्राहकले रू १,००० (लागत रू ७२०) को सामान नगदमा किन्छन्।',
    movements: [
      { account: '1010 Cash in Hand', effect: 'DR', amount: 'NPR 1,130.00', whyEn: 'Cash drawer increases', whyNe: 'नगद बढ्यो' },
      { account: '4010 Sales Revenue', effect: 'CR', amount: 'NPR 1,000.00', whyEn: 'Your real sales income', whyNe: 'बिक्री आम्दानी' },
      { account: '2100 Output VAT Payable', effect: 'CR', amount: 'NPR 130.00', whyEn: '13% VAT held for IRD', whyNe: 'IRD भ्याट दायित्व' },
      { account: '5010 COGS / 1300 Stock', effect: 'DR', amount: 'NPR 720.00', whyEn: 'Moves cost out of Stock into Expense', whyNe: 'स्टक घटेर लागत खर्च' },
    ],
  },
  UDHARO_SALE: {
    titleEn: 'Udharo Credit Sale (NPR 10,000 + 13% VAT)',
    titleNe: 'उधारो बिक्री (रू १०,००० + १३% भ्याट)',
    exampleEn: 'B2B customer buys on credit—no cash today, Udharo Khata rises.',
    exampleNe: 'व्यापारीले उधारोमा सामान लैजान्छन्—उधारो खाता बढ्छ।',
    movements: [
      { account: '1100 Udharo Receivable', effect: 'DR', amount: 'NPR 11,300.00', whyEn: 'Customer owes total bill', whyNe: 'ग्राहकबाट लिनुपर्ने' },
      { account: '4010 Sales Revenue', effect: 'CR', amount: 'NPR 10,000.00', whyEn: 'Recorded as FY sales', whyNe: 'बिक्री आम्दानी' },
      { account: '2100 Output VAT Payable', effect: 'CR', amount: 'NPR 1,300.00', whyEn: 'VAT due this BS month', whyNe: 'मासिक भ्याट दायित्व' },
    ],
  },
  CREDIT_NOTE: {
    titleEn: 'Credit Note Return (Full Reversal)',
    titleNe: 'क्रेडिट नोट (बिक्री फिर्ता)',
    exampleEn: 'Customer returns the Udharo bill—original stays locked, Credit Note reverses everything.',
    exampleNe: 'सामान फिर्ता आउँदा पुरानो बिल जस्ताको तस्तै रही क्रेडिट नोटले हिसाब उल्ट्याउँछ।',
    movements: [
      { account: '4020 Sales Returns', effect: 'DR', amount: 'NPR 10,000.00', whyEn: 'Offsets gross revenue', whyNe: 'बिक्री फिर्ता घट्छ' },
      { account: '2100 Output VAT Payable', effect: 'DR', amount: 'NPR 1,300.00', whyEn: 'Reduces VAT you owe IRD', whyNe: 'भ्याट दायित्व घट्छ' },
      { account: '1100 Udharo Receivable', effect: 'CR', amount: 'NPR 11,300.00', whyEn: 'Clears customer due', whyNe: 'ग्राहकको उधारो घट्छ' },
    ],
  },
  TDS_PURCHASE: {
    titleEn: 'Service Bill with 1.5% TDS (NPR 30,000 + VAT)',
    titleNe: '१.५% TDS सहित सेवा बिल (रू ३०,००० + भ्याट)',
    exampleEn: 'VAT-registered consultant charges NPR 30,000 + NPR 3,900 VAT.',
    exampleNe: 'भ्याट दर्ता परामर्शदाताको रू ३०,००० + ३,९०० भ्याट बिल।',
    movements: [
      { account: '5030 Consultancy Expense', effect: 'DR', amount: 'NPR 30,000.00', whyEn: 'Business expense booked', whyNe: 'सेवा खर्च' },
      { account: '1200 Input VAT Credit', effect: 'DR', amount: 'NPR 3,900.00', whyEn: 'Reduces VAT you owe IRD', whyNe: 'खरिद भ्याट समायोजन' },
      { account: '2200 TDS Payable (1.5%)', effect: 'CR', amount: 'NPR 450.00', whyEn: '1.5% of 30,000 due 25th', whyNe: '२५ गते बुझाउने TDS' },
      { account: '2010 / 1020 Net Vendor', effect: 'CR', amount: 'NPR 33,450.00', whyEn: 'Gross 33,900 minus 450 TDS', whyNe: 'साहुलाई तिर्ने खुद रकम' },
    ],
  },
};

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({
  state,
  summary,
  language,
  initialTopic,
  onFollowShortLink,
}) => {
  const [activeTopic, setActiveTopic] = useState<GuideTopicId>(initialTopic ?? 'start');
  const [searchQuery, setSearchQuery] = useState('');
  const [demoScenario, setDemoScenario] = useState<DemoScenario>('CASH_SALE');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialTopic) {
      setActiveTopic(initialTopic);
    }
  }, [initialTopic]);

  const isNe = language === 'ne';

  const allShortLinks = useMemo(() => Object.values(SHORT_LINK_REGISTRY), []);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allShortLinks;
    return allShortLinks.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.labelNe.toLowerCase().includes(q) ||
        item.summaryEn.toLowerCase().includes(q) ||
        item.summaryNe.toLowerCase().includes(q)
    );
  }, [allShortLinks, searchQuery]);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CHAPTERS;
    return CHAPTERS.filter(
      (ch) =>
        ch.titleEn.toLowerCase().includes(q) ||
        ch.titleNe.toLowerCase().includes(q) ||
        ch.plainSummaryEn.toLowerCase().includes(q) ||
        ch.plainSummaryNe.toLowerCase().includes(q) ||
        ch.steps.some(
          (s) =>
            s.titleEn.toLowerCase().includes(q) ||
            s.detailEn.toLowerCase().includes(q) ||
            s.titleNe.toLowerCase().includes(q)
        )
    );
  }, [searchQuery]);

  const currentChapter =
    filteredChapters.find((c) => c.id === activeTopic) ?? filteredChapters[0] ?? CHAPTERS[0];

  const handleCopyShortLink = (target: ShortLinkTarget) => {
    const url = `${window.location.origin}${window.location.pathname}${target.code}`;
    void navigator.clipboard?.writeText(url);
    setCopiedSlug(target.slug);
    window.setTimeout(() => setCopiedSlug((c) => (c === target.slug ? null : c)), 1800);
  };

  const liveTopicHighlight = (topic: GuideTopicId): string => {
    switch (topic) {
      case 'start':
        return isNe
          ? `सक्रिय व्यवसाय: ${state.company.legalName} · PAN ${state.company.panVatNo} · आव ${state.company.fiscalYear}`
          : `Live book: ${state.company.legalName} · PAN ${state.company.panVatNo} · FY ${state.company.fiscalYear}`;
      case 'sales':
        return isNe
          ? `जारी बिल: ${state.invoices.length} · क्रेडिट नोट: ${state.creditNotes.length} · कुल बिक्री: ${formatNpr(summary.netSales)}`
          : `Live register: ${state.invoices.length} invoices · ${state.creditNotes.length} credit notes · Net Sales ${formatNpr(summary.netSales)}`;
      case 'inventory':
        return isNe
          ? `सक्रिय सामान (SKUs): ${state.inventory.length} · कुल मौज्दात मूल्य: ${formatNpr(summary.inventoryGlBalance)}`
          : `Live stock: ${state.inventory.length} SKUs · Inventory Asset GL 1300 at ${formatNpr(summary.inventoryGlBalance)}`;
      case 'udharo':
        return isNe
          ? `दर्ता पार्टी: ${state.parties.length} · उठ्न बाँकी उधारो: ${formatNpr(summary.receivablesUdharo)} · तिर्न बाँकी: ${formatNpr(summary.payablesSuppliers)}`
          : `Live Khata: ${state.parties.length} parties · Receivable ${formatNpr(summary.receivablesUdharo)} · Payable ${formatNpr(summary.payablesSuppliers)}`;
      case 'purchases':
        return isNe
          ? `खरिद बिल: ${state.purchases.length} · तिर्न बाँकी TDS (GL 2200): ${formatNpr(summary.tdsPayable)}`
          : `Live bills: ${state.purchases.length} purchases · Pending TDS GL 2200 at ${formatNpr(summary.tdsPayable)}`;
      case 'payroll_assets':
        return isNe
          ? `तलब प्रविष्टि: ${(state.payrollRecords ?? []).length} · स्थिर सम्पत्ति: ${(state.fixedAssets ?? []).length} (नेट ${formatNpr(summary.fixedAssetsNet)})`
          : `Live records: ${(state.payrollRecords ?? []).length} payroll runs · ${(state.fixedAssets ?? []).length} fixed assets (Net ${formatNpr(summary.fixedAssetsNet)})`;
      case 'reports':
        return isNe
          ? `तिर्नुपर्ने खुद भ्याट: ${formatNpr(summary.netVatPayable)} · जम्मा भौचर: ${state.journalEntries.length}`
          : `Live return: Net VAT ${formatNpr(summary.netVatPayable)} · ${state.journalEntries.length} balanced journal vouchers`;
      case 'safety':
        return isNe
          ? `अडिट चेन रेकर्ड: ${state.auditLogs.length} · बन्द आर्थिक वर्ष: ${(state.closedFiscalYears ?? []).length}`
          : `Live protection: ${state.auditLogs.length} SHA-256 audit entries · ${(state.closedFiscalYears ?? []).length} closed fiscal year(s)`;
    }
  };

  const ChapterIcon = currentChapter.icon;
  const activeDemo = DEMO_SCENARIOS[demoScenario];

  return (
    <div className="space-y-8">
      {/* Header & Search */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">
              {isNe
                ? 'कोष विश्वकोश — सरल भाषामा सम्पूर्ण प्रयोग पुस्तिका'
                : 'The Kosh Encyclopedia — How Everything Works in Plain Language'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {isNe
                ? 'प्रत्येक भाग कसरी चल्छ भनेर सजिलो भाषामा बुझ्नुहोस् र सर्ट लिङ्क (#go/...) थिचेर सिधै सम्बन्धित पेज र फारममा जानुहोस्।'
                : 'Understand every feature without accounting jargon, inspect live numbers from your own books, and click any short link (#go/...) to jump straight to that exact page and form.'}
            </p>
          </div>

          <div className="relative w-full md:w-72 shrink-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              data-kosh-search="true"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isNe ? 'भ्याट, उधारो, TDS, ब्याकअप खोज्नुहोस्...' : 'Search VAT, Udharo, TDS, backup...'}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {/* Direct Short-Link Quick Strip */}
        <div className="pt-3 border-t border-slate-100">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            {isNe ? 'प्रत्यक्ष सर्ट लिङ्कहरू (सिधै पेज खोल्नुहोस्)' : 'Direct Short Links (Jump Straight to Any Feature)'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredLinks.slice(0, searchQuery.trim() ? 18 : 9).map((target) => (
              <div
                key={target.slug}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md hover:border-teal-600 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onFollowShortLink(target.slug)}
                  className="text-left min-w-0 flex-1 group"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-teal-700 group-hover:underline">
                      {target.code}
                    </span>
                    <span className="text-xs font-medium text-slate-900 truncate">
                      {getShortLinkLabel(target, language)}
                    </span>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyShortLink(target)}
                    title={isNe ? 'लिङ्क कपी गर्नुहोस्' : 'Copy short link'}
                    aria-label={`Copy ${target.code}`}
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    {copiedSlug === target.slug ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onFollowShortLink(target.slug)}
                    aria-label={`Open ${target.labelEn}`}
                    className="p-1 text-teal-700 hover:text-teal-800"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Encyclopedia Split: Chapter Sidebar + Plain-Language Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-2 space-y-1">
          {filteredChapters.map((chapter) => {
            const Icon = chapter.icon;
            const active = chapter.id === currentChapter.id;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => {
                  setActiveTopic(chapter.id);
                  window.history.replaceState(null, '', `#guide/${chapter.id}`);
                }}
                className={`w-full text-left flex items-start gap-2.5 px-3 py-2.5 rounded-md text-xs transition-colors ${
                  active
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="leading-snug">{isNe ? chapter.titleNe : chapter.titleEn}</span>
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-8 space-y-6">
          {/* Active Chapter Article */}
          <article className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div className="space-y-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold">
                <ChapterIcon className="w-4 h-4" aria-hidden="true" />
                <span>{liveTopicHighlight(currentChapter.id)}</span>
              </div>
              <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                {isNe ? currentChapter.titleNe : currentChapter.titleEn}
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                {isNe ? currentChapter.plainSummaryNe : currentChapter.plainSummaryEn}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">
                  {isNe ? 'किन महत्वपूर्ण छ: ' : 'Why it matters: '}
                </span>
                {isNe ? currentChapter.whyItMattersNe : currentChapter.whyItMattersEn}
              </p>
            </div>

            {/* Visual Photo + Auto-Playing Animated Execution Walkthrough */}
            {(() => {
              const media = CHAPTER_MEDIA[currentChapter.id];
              const showPhoto = Boolean(media.imageSrc && !failedImages[currentChapter.id]);
              return (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                  {/* Editorial Photo or Architectural SVG Plate */}
                  <figure className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-900 min-h-[248px] flex flex-col justify-end">
                    {showPhoto ? (
                      <img
                        src={media.imageSrc}
                        alt={isNe ? media.altNe : media.altEn}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [currentChapter.id]: true }))
                        }
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : media.svgKind === 'payroll' ? (
                      <div className="absolute inset-0 bg-slate-900 p-5 flex flex-col justify-center">
                        <svg viewBox="0 0 420 210" className="w-full h-auto" aria-hidden="true">
                          <rect x="8" y="10" width="190" height="86" rx="6" fill="var(--color-slate-900)" stroke="var(--color-teal-600)" strokeWidth="1.2" />
                          <text x="20" y="34" fill="var(--color-teal-200)" fontSize="11" fontWeight="600">FY 2083/84 Unified Salary Slabs</text>
                          <text x="20" y="54" fill="var(--color-slate-300)" fontSize="10">0 – 10L: 1% SST (0% if SSF)</text>
                          <text x="20" y="70" fill="var(--color-slate-300)" fontSize="10">10L–15L: 10% · 15L–25L: 20%</text>
                          <text x="20" y="86" fill="var(--color-slate-300)" fontSize="10">25L–40L: 27% · 40L+: 29%</text>

                          <rect x="218" y="10" width="194" height="86" rx="6" fill="var(--color-slate-900)" stroke="var(--color-slate-700)" strokeWidth="1.2" />
                          <text x="230" y="34" fill="var(--color-amber-200)" fontSize="11" fontWeight="600">SSF Contribution (31%)</text>
                          <text x="230" y="56" fill="var(--color-slate-300)" fontSize="10">Employer: 20% (GL 5050 Expense)</text>
                          <text x="230" y="74" fill="var(--color-slate-300)" fontSize="10">Employee: 11% (Deducted)</text>

                          <rect x="8" y="112" width="404" height="88" rx="6" fill="var(--color-slate-900)" stroke="var(--color-slate-700)" strokeWidth="1.2" />
                          <text x="20" y="134" fill="var(--color-teal-200)" fontSize="11" fontWeight="600">Income Tax Act Schedule 2 Asset Pools</text>
                          <text x="20" y="154" fill="var(--color-slate-200)" fontSize="10">Pool A Building 5% · Pool B Computers 25% · Pool C Vehicles 20%</text>
                          <text x="20" y="172" fill="var(--color-slate-200)" fontSize="10">Pool D Machinery 15% · Pool E Intangibles (Cost / Useful Life)</text>
                          <text x="20" y="189" fill="var(--color-slate-400)" fontSize="9">Absorption: Shrawan–Poush 3/3 · Magh–Chaitra 2/3 · Baisakh–Ashadh 1/3</text>
                        </svg>
                      </div>
                    ) : (
                      <div className="absolute inset-0 bg-slate-900 p-5 flex flex-col justify-center">
                        <svg viewBox="0 0 420 210" className="w-full h-auto" aria-hidden="true">
                          <rect x="12" y="18" width="120" height="72" rx="6" fill="var(--color-slate-900)" stroke="var(--color-teal-600)" strokeWidth="1.2" />
                          <text x="24" y="42" fill="var(--color-teal-200)" fontSize="11" fontWeight="600">Entry #N</text>
                          <text x="24" y="60" fill="var(--color-slate-300)" fontSize="9">SHA-256 Fingerprint</text>
                          <text x="24" y="76" fill="var(--color-slate-400)" fontSize="9">Prev Hash Linked</text>
                          <path d="M136 54 L152 54" stroke="var(--color-teal-500)" strokeWidth="2" />
                          <rect x="156" y="18" width="120" height="72" rx="6" fill="var(--color-slate-900)" stroke="var(--color-teal-600)" strokeWidth="1.2" />
                          <text x="168" y="42" fill="var(--color-teal-200)" fontSize="11" fontWeight="600">JSON Backup</text>
                          <text x="168" y="60" fill="var(--color-slate-300)" fontSize="9">Verified Restore Gate</text>
                          <text x="168" y="76" fill="var(--color-slate-400)" fontSize="9">TB & BS Equality</text>
                          <path d="M280 54 L296 54" stroke="var(--color-teal-500)" strokeWidth="2" />
                          <rect x="300" y="18" width="108" height="72" rx="6" fill="var(--color-slate-900)" stroke="var(--color-amber-500)" strokeWidth="1.2" />
                          <text x="312" y="42" fill="var(--color-amber-200)" fontSize="11" fontWeight="600">Ashadh 31</text>
                          <text x="312" y="60" fill="var(--color-slate-300)" fontSize="9">Close & Rollover</text>
                          <text x="312" y="76" fill="var(--color-slate-400)" fontSize="9">Lock Prior FY</text>

                          <rect x="12" y="112" width="396" height="76" rx="6" fill="var(--color-slate-900)" stroke="var(--color-slate-700)" strokeWidth="1.2" />
                          <text x="24" y="138" fill="var(--color-slate-200)" fontSize="10.5" fontWeight="600">Zero-Tampering Protection Guarantee</text>
                          <text x="24" y="158" fill="var(--color-slate-400)" fontSize="9.5">1. Every transaction chains to the previous SHA-256 hash.</text>
                          <text x="24" y="174" fill="var(--color-slate-400)" fontSize="9.5">2. Restoring a tampered file or unbalanced Trial Balance is rejected.</text>
                        </svg>
                      </div>
                    )}
                    <div className="relative z-10 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-4 pt-10">
                      <figcaption className="text-xs font-medium text-white leading-snug">
                        {isNe ? media.captionNe : media.captionEn}
                      </figcaption>
                    </div>
                  </figure>

                  {/* Auto-Playing Interactive Execution Guide ("GIF-mode") */}
                  <AnimatedWalkthroughPlayer
                    topic={currentChapter.id}
                    language={language}
                    onFollowShortLink={onFollowShortLink}
                  />
                </div>
              );
            })()}

            {/* Step-by-Step Workflows with Direct Action Links */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {isNe ? 'यो कसरी प्रयोग गर्ने (चरणबद्ध गाइड)' : 'How to Use This Step by Step'}
              </h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                {currentChapter.steps.map((step) => {
                  const target = SHORT_LINK_REGISTRY[step.shortLink];
                  return (
                    <div
                      key={step.titleEn}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900">
                          {isNe ? step.titleNe : step.titleEn}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {isNe ? step.detailNe : step.detailEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onFollowShortLink(step.shortLink)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <span className="font-mono text-xs">{target.code}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Plain-Language Statutory Rules */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {isNe ? 'सरल नियम र ध्यान दिनुपर्ने कुरा' : 'Key Rules to Know'}
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {currentChapter.rules.map((rule) => (
                  <div key={rule.labelEn} className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                    <p className="text-xs font-semibold text-slate-900">
                      {isNe ? rule.labelNe : rule.labelEn}
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {isNe ? rule.explainNe : rule.explainEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Continue Directly Row */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {isNe ? 'यही अध्यायबाट सिधै काम सुरु गर्नुहोस्:' : 'Continue directly to these live pages:'}
              </span>
              <div className="flex flex-wrap gap-2">
                {currentChapter.primaryLinks.map((slug) => {
                  const target = SHORT_LINK_REGISTRY[slug];
                  return (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => onFollowShortLink(slug)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap transition-colors"
                    >
                      <span>{getShortLinkLabel(target, language)}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </article>

          {/* Interactive "Under the Hood" T-Account Walkthrough */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isNe
                    ? 'भित्री हिसाब कसरी बन्छ? (अन्तरक्रियात्मक उदाहरण)'
                    : 'What Happens Behind the Scenes When You Click Post?'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isNe
                    ? 'कुनै एक उदाहरण छान्नुहोस् र कोषले स्वतः कुन खातामा Debit र Credit गर्छ हेर्नुहोस्।'
                    : 'Pick a real everyday shop action below to see how Kosh balances your books automatically.'}
                </p>
              </div>
              <Lock className="w-4 h-4 text-teal-700 hidden sm:block" aria-hidden="true" />
            </div>

            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              {(['CASH_SALE', 'UDHARO_SALE', 'CREDIT_NOTE', 'TDS_PURCHASE'] as DemoScenario[]).map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDemoScenario(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      demoScenario === key
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {isNe ? DEMO_SCENARIOS[key].titleNe : DEMO_SCENARIOS[key].titleEn}
                  </button>
                )
              )}
            </div>

            <p className="text-xs text-slate-700">
              {isNe ? activeDemo.exampleNe : activeDemo.exampleEn}
            </p>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <DataTable
                size="xs"
                caption={isNe ? 'दोहोरो लेखा उदाहरण' : 'Double-entry walkthrough example'}
                rows={activeDemo.movements}
                rowKey={(m) => m.account}
                columns={[
                  {
                    key: 'account',
                    header: isNe ? 'लेखा खाता' : 'Ledger Account',
                    primary: true,
                    cell: (m) => <span className="font-medium text-slate-900 whitespace-nowrap">{m.account}</span>,
                  },
                  {
                    key: 'side',
                    header: isNe ? 'पक्ष' : 'Side',
                    cell: (m) => (
                      <span
                        className={`font-mono font-semibold whitespace-nowrap ${
                          m.effect === 'DR' ? 'text-teal-700' : 'text-slate-700'
                        }`}
                      >
                        {m.effect === 'DR' ? 'DEBIT' : 'CREDIT'}
                      </span>
                    ),
                  },
                  {
                    key: 'amount',
                    header: isNe ? 'रकम' : 'Amount',
                    align: 'right',
                    numeric: true,
                    cell: (m) => <span className="font-semibold text-slate-900 whitespace-nowrap">{m.amount}</span>,
                  },
                  {
                    key: 'meaning',
                    header: isNe ? 'सरल अर्थ' : 'Plain-English Meaning',
                    muted: true,
                    cell: (m) => (isNe ? m.whyNe : m.whyEn),
                  },
                ]}
              />
            </div>
          </section>

          {/* Complete A-to-Z Short-Link Directory Table */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {isNe ? 'सम्पूर्ण सर्ट लिङ्क निर्देशिका' : 'Complete Quick-Jump Short-Link Directory'}
            </h3>
            <DataTable
              size="xs"
              caption={isNe ? 'सर्ट लिङ्क निर्देशिका' : 'Quick-jump short-link directory'}
              rows={filteredLinks}
              rowKey={(target) => target.slug}
              emptyTitle={isNe ? 'कुनै लिङ्क फेला परेन।' : 'No matching short links.'}
              columns={[
                {
                  key: 'code',
                  header: isNe ? 'सर्ट लिङ्क' : 'Short Link',
                  cell: (target) => (
                    <span className="font-mono font-semibold text-teal-700 whitespace-nowrap">
                      {target.code}
                    </span>
                  ),
                },
                {
                  key: 'dest',
                  header: isNe ? 'सुविधा' : 'Destination',
                  primary: true,
                  cell: (target) => (
                    <span className="font-medium text-slate-900 whitespace-nowrap">
                      {getShortLinkLabel(target, language)}
                    </span>
                  ),
                },
                {
                  key: 'summary',
                  header: isNe ? 'यो पेजमा के हुन्छ?' : 'What You Can Do There',
                  muted: true,
                  cell: (target) => (isNe ? target.summaryNe : target.summaryEn),
                },
                {
                  key: 'action',
                  header: isNe ? 'खोल्नुहोस्' : 'Open',
                  align: 'right',
                  cell: (target) => (
                    <button
                      type="button"
                      onClick={() => onFollowShortLink(target.slug)}
                      className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-800 font-medium whitespace-nowrap"
                    >
                      <span>{isNe ? 'जानुहोस्' : 'Go'}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ),
                },
              ]}
            />
          </section>
        </div>
      </div>
    </div>
  );
};
