import React, { useEffect, useState } from 'react';
import { ArrowRight, MousePointer2, Pause, Play, RotateCcw, CheckCircle2 } from 'lucide-react';
import { GuideTopicId, SHORT_LINK_REGISTRY, ShortLinkSlug } from '../core/navigation';
import { Language } from '../core/types';

interface AnimatedFrame {
  stepLabelEn: string;
  stepLabelNe: string;
  captionEn: string;
  captionNe: string;
  screenTitleEn: string;
  screenTitleNe: string;
  cursorX: number; // percentage 0..100
  cursorY: number; // percentage 0..100
  clicking: boolean;
  shortLink: ShortLinkSlug;
  fields: Array<{ label: string; value: string; active?: boolean }>;
  ctaTextEn: string;
  ctaTextNe: string;
  ctaActive?: boolean;
  resultToastEn?: string;
  resultToastNe?: string;
}

const WALKTHROUGHS: Record<GuideTopicId, AnimatedFrame[]> = {
  start: [
    {
      stepLabelEn: '1. Open Business Profile',
      stepLabelNe: '१. व्यवसाय प्रोफाइल खोल्नुहोस्',
      captionEn: 'Open IRD Compliance → Business Setup or jump straight via #go/setup-company.',
      captionNe: 'IRD अनुपालन → व्यवसाय सेटअप खोल्नुहोस् वा #go/setup-company थिच्नुहोस्।',
      screenTitleEn: 'Company Setup & Fresh Books',
      screenTitleNe: 'व्यवसाय सेटअप र नयाँ खाता',
      cursorX: 28,
      cursorY: 36,
      clicking: false,
      shortLink: 'setup-company',
      fields: [
        { label: 'Legal Name', value: 'Himalayan Organics Pvt. Ltd.', active: true },
        { label: '9-Digit PAN', value: '609876543' },
        { label: 'Active BS Date', value: '2083-09-02 (FY 2083/84)' },
      ],
      ctaTextEn: 'Save Business Profile',
      ctaTextNe: 'विवरण सुरक्षित गर्नुहोस्',
    },
    {
      stepLabelEn: '2. Enter Opening Cash & Bank',
      stepLabelNe: '२. सुरुवाती नगद र बैंक राख्नुहोस्',
      captionEn: 'Choose "Start Fresh Business Books" to clear demo entries and enter your real Cash & Bank.',
      captionNe: 'डेमो हटाएर आफ्नो वास्तविक नगद र बैंक मौज्दातबाट सफा खाता सुरु गर्नुहोस्।',
      screenTitleEn: 'Start Clean Ledger Wizard',
      screenTitleNe: 'नयाँ सफा खाता सुरु',
      cursorX: 62,
      cursorY: 54,
      clicking: true,
      shortLink: 'setup-company',
      fields: [
        { label: 'Opening Cash (1010)', value: 'NPR 35,000.00', active: true },
        { label: 'Opening Bank (1020)', value: 'NPR 2,40,000.00', active: true },
        { label: 'Owner Capital (3010)', value: 'NPR 2,75,000.00 (Auto)' },
      ],
      ctaTextEn: 'Initialize Clean Ledger',
      ctaTextNe: 'नयाँ खाता सुरु गर्नुहोस्',
      ctaActive: true,
    },
    {
      stepLabelEn: '3. Books Ready & Balanced',
      stepLabelNe: '३. खाता सन्तुलित र तयार',
      captionEn: 'Kosh generates Voucher OP-2083/84-0001 and seals your SHA-256 audit chain automatically.',
      captionNe: 'कोषले सुरुवाती भौचर बनाएर SHA-256 अडिट चेन स्वतः प्रमाणित गर्छ।',
      screenTitleEn: 'Overview Dashboard',
      screenTitleNe: 'मुख्य ड्यासबोर्ड',
      cursorX: 78,
      cursorY: 78,
      clicking: false,
      shortLink: 'overview',
      fields: [
        { label: 'Trial Balance', value: 'Balanced (NPR 2,75,000.00)' },
        { label: 'Audit Chain', value: 'Verified (#1 SHA-256)' },
        { label: 'Offline Storage', value: 'IndexedDB Persistent' },
      ],
      ctaTextEn: 'Start Billing',
      ctaTextNe: 'बिलिङ सुरु गर्नुहोस्',
      resultToastEn: 'Clean business books live — 100% offline ready.',
      resultToastNe: 'नयाँ सफा व्यवसाय खाता तयार भयो।',
    },
  ],
  sales: [
    {
      stepLabelEn: '1. Tap Item on POS',
      stepLabelNe: '१. POS मा सामान ट्याप गर्नुहोस्',
      captionEn: 'In Inventory & POS, tap any product tile—Kosh fills selling rate and checks non-expired stock.',
      captionNe: 'POS काउन्टरमा सामान छान्नुहोस्—मूल्य र स्टक स्वतः जाँच हुन्छ।',
      screenTitleEn: 'Quick POS Counter',
      screenTitleNe: 'छिटो POS काउन्टर',
      cursorX: 30,
      cursorY: 42,
      clicking: true,
      shortLink: 'pos-sale',
      fields: [
        { label: 'Selected SKU', value: 'TEA-01 · Ilam Orthodox Tea × 2 Box', active: true },
        { label: 'Taxable Subtotal', value: 'NPR 4,800.00' },
        { label: '13% Output VAT', value: 'NPR 624.00' },
      ],
      ctaTextEn: 'Select Payment Mode',
      ctaTextNe: 'भुक्तानी छान्नुहोस्',
    },
    {
      stepLabelEn: '2. Pick Cash / QR / Udharo & Post',
      stepLabelNe: '२. नगद / क्यूआर / उधारो छानेर पोस्ट',
      captionEn: 'Choose Cash, Bank/QR, or Udharo and click Post POS Bill—sequential INV-2083/84-XXXX posts instantly.',
      captionNe: 'नगद, बैंक/क्यूआर वा उधारो छानेर बिल पोस्ट गर्नुहोस्—तुरुन्त कर बीजक बन्छ।',
      screenTitleEn: 'POS Checkout Cart',
      screenTitleNe: 'POS बिलिङ कार्ट',
      cursorX: 74,
      cursorY: 74,
      clicking: true,
      shortLink: 'pos-sale',
      fields: [
        { label: 'Payment Mode', value: 'BANK_QR (Fonepay / eSewa)', active: true },
        { label: 'Grand Total', value: 'NPR 5,424.00' },
        { label: 'CBMS Queue', value: 'Synced / Queued Offline' },
      ],
      ctaTextEn: 'Post POS Tax Invoice',
      ctaTextNe: 'POS कर बीजक पोस्ट गर्नुहोस्',
      ctaActive: true,
    },
    {
      stepLabelEn: '3. Print 80mm / A4 or Credit Note',
      stepLabelNe: '३. ८० मिमि / A4 प्रिन्ट वा क्रेडिट नोट',
      captionEn: 'First print stamps ORIGINAL TAX INVOICE; any return uses a linked Credit Note to reverse VAT & stock.',
      captionNe: 'पहिलो प्रिन्टमा ORIGINAL छापिन्छ; सामान फिर्ता गर्नुपरे क्रेडिट नोट जारी गर्नुहोस्।',
      screenTitleEn: 'Tax Invoices & Returns',
      screenTitleNe: 'कर बीजक र फिर्ता',
      cursorX: 72,
      cursorY: 68,
      clicking: false,
      shortLink: 'tax-invoice',
      fields: [
        { label: 'Issued Bill No', value: 'INV-2083/84-0005' },
        { label: 'Print Format', value: '80mm Thermal / A4 IRD' },
        { label: 'Ledger Sync', value: 'DR 1020 Bank · CR 4010/2100 · COGS 5010' },
      ],
      ctaTextEn: 'Print ORIGINAL',
      ctaTextNe: 'ORIGINAL प्रिन्ट',
      resultToastEn: 'Posted INV-2083/84-0005 · COGS & 13% VAT updated automatically.',
      resultToastNe: 'बिल INV-2083/84-0005 पोस्ट र भ्याट/स्टक समायोजन भयो।',
    },
  ],
  inventory: [
    {
      stepLabelEn: '1. Configure Base & Bulk Units',
      stepLabelNe: '१. ससानो र थोक एकाइ सेटअप',
      captionEn: 'Define Base Unit (Box) and Bulk Unit (1 Carton = 10 Boxes) in Stock Master.',
      captionNe: 'सामानको एकाइ (जस्तै १ कार्टुन = १० बट्टा) सेट गर्नुहोस्।',
      screenTitleEn: 'Stock Master',
      screenTitleNe: 'स्टक मास्टर',
      cursorX: 34,
      cursorY: 46,
      clicking: true,
      shortLink: 'stock-adjust',
      fields: [
        { label: 'SKU & Item', value: 'TEA-01 · Ilam Tea (Box)', active: true },
        { label: 'Bulk Conversion', value: '1 Carton = 10 Box' },
        { label: 'Current WAC', value: 'NPR 1,850.00 / Box' },
      ],
      ctaTextEn: 'Save SKU',
      ctaTextNe: 'सामान सुरक्षित',
    },
    {
      stepLabelEn: '2. Receive Stock + Freight',
      stepLabelNe: '२. खरिद र ढुवानी लागत जोड्नुहोस्',
      captionEn: 'Purchase 2 Cartons + NPR 4,000 freight—Kosh folds freight into Weighted Average Cost.',
      captionNe: 'खरिद बिलमा ढुवानी जोड्दा औसत लागत मूल्य (WAC) स्वतः समायोजन हुन्छ।',
      screenTitleEn: 'Purchase Restock + FEFO Batch',
      screenTitleNe: 'स्टक खरिद र ब्याच म्याद',
      cursorX: 66,
      cursorY: 58,
      clicking: true,
      shortLink: 'bill-tds',
      fields: [
        { label: 'Qty Received', value: '2 Carton (= 20 Box)', active: true },
        { label: 'Freight Capitalized', value: 'NPR 4,000.00' },
        { label: 'Batch & Expiry', value: 'LOT-83B · Exp 2027-08-30' },
      ],
      ctaTextEn: 'Post Restock',
      ctaTextNe: 'स्टक थप्नुहोस्',
      ctaActive: true,
    },
    {
      stepLabelEn: '3. FEFO Picks Earliest Valid Batch',
      stepLabelNe: '३. FEFO ले म्याद जाँचेर बिक्री गर्छ',
      captionEn: 'Oldest non-expired lot sells first; expired lots are blocked until written off to Shrinkage 5060.',
      captionNe: 'पहिला म्याद सकिने सही लट बिक्री हुन्छ; म्याद गुज्रिएको लट बिक्री रोकिन्छ।',
      screenTitleEn: 'Inventory Valuation & GL 1300',
      screenTitleNe: 'स्टक मूल्याङ्कन र GL 1300',
      cursorX: 78,
      cursorY: 74,
      clicking: false,
      shortLink: 'stock-adjust',
      fields: [
        { label: 'Stock Asset GL 1300', value: 'Matches Sub-ledger to the Paisa' },
        { label: 'FEFO Protection', value: 'Expired Lots Blocked Automatically' },
      ],
      ctaTextEn: 'Adjust Wastage',
      ctaTextNe: 'नोक्सानी समायोजन',
      resultToastEn: 'GL 1300 Inventory parity verified against batch valuation.',
      resultToastNe: 'स्टक र लेखा खाता GL 1300 पूर्ण मिलान भयो।',
    },
  ],
  udharo: [
    {
      stepLabelEn: '1. Inspect 30/60/90-Day Aging',
      stepLabelNe: '१. ३०/६०/९० दिन उधारो बक्यौता हेर्नुहोस्',
      captionEn: 'Open Udharo Collections and toggle Aging Analysis to spot overdue customer balances immediately.',
      captionNe: 'उधारो तालिकामा ३०/६०/९० दिन नाघेका ग्राहक तुरुन्त पहिचान गर्नुहोस्।',
      screenTitleEn: 'Udharo Aging & Collections',
      screenTitleNe: 'उधारो बक्यौता र असुली',
      cursorX: 38,
      cursorY: 38,
      clicking: true,
      shortLink: 'udharo-settle',
      fields: [
        { label: 'Customer', value: 'Sagarmatha Mart Pvt. Ltd.', active: true },
        { label: '0–30 / 31–60 Days', value: 'NPR 45,000 / NPR 38,000' },
        { label: 'Action', value: 'Copy Polite Bilingual Reminder' },
      ],
      ctaTextEn: 'Record Collection',
      ctaTextNe: 'उधारो असुली दर्ता',
    },
    {
      stepLabelEn: '2. Post Receipt & Match QR MDR',
      stepLabelNe: '२. रसिद र फोनपे/बैंक शुल्क मिलान',
      captionEn: 'Log Cash/QR receipt or reconcile Fonepay settlement—MDR fees automatically book to GL 5080.',
      captionNe: 'नगद/क्यूआर असुली र बैंक सेवा शुल्क (MDR) स्वतः खर्च खातामा पोस्ट हुन्छ।',
      screenTitleEn: 'Settlement & Bank/QR Recon',
      screenTitleNe: 'असुली र क्यूआर मिलान',
      cursorX: 74,
      cursorY: 72,
      clicking: true,
      shortLink: 'bank-recon',
      fields: [
        { label: 'Channel Ref', value: 'FONEPAY · FP-88291 (INV-0002)', active: true },
        { label: 'Gross Settlement', value: 'NPR 50,000.00' },
        { label: 'MDR Fee (GL 5080)', value: 'NPR 250.00 → Net NPR 49,750.00' },
      ],
      ctaTextEn: 'Post Settlement',
      ctaTextNe: 'मिलान पोस्ट गर्नुहोस्',
      ctaActive: true,
    },
    {
      stepLabelEn: '3. Print Itemized Party Statement',
      stepLabelNe: '३. पार्टी स्टेटमेन्ट छाप्नुहोस्',
      captionEn: 'Open Party Master anytime to view or print a running-balance statement for your customer or vendor.',
      captionNe: 'ग्राहक वा साहुको पूरा कारोबार स्टेटमेन्ट एक क्लिकमा छाप्नुहोस्।',
      screenTitleEn: 'Party Directory & Statements',
      screenTitleNe: 'पार्टी विवरण र स्टेटमेन्ट',
      cursorX: 76,
      cursorY: 66,
      clicking: false,
      shortLink: 'party-master',
      fields: [
        { label: 'Receipt Voucher', value: 'UDH-2083/84-0002' },
        { label: 'Credit Limit Guard', value: 'Warns or Blocks Over-Limit Bills' },
      ],
      ctaTextEn: 'Print Statement',
      ctaTextNe: 'स्टेटमेन्ट छाप्नुहोस्',
      resultToastEn: 'Party Khata updated & running balance reconciled.',
      resultToastNe: 'पार्टी खाता अद्यावधिक भयो।',
    },
  ],
  purchases: [
    {
      stepLabelEn: '1. Enter Supplier Bill & VAT',
      stepLabelNe: '१. साहुको बिल र भ्याट राख्नुहोस्',
      captionEn: 'Pick Vendor, enter Invoice No and base amount, and toggle 13% VAT if vendor gave a VAT invoice.',
      captionNe: 'साहु, बिल नम्बर र रकम राख्नुहोस्; भ्याट बिल भए १३% खरिद भ्याट छान्नुहोस्।',
      screenTitleEn: 'Purchases & Auto TDS',
      screenTitleNe: 'खरिद र स्वतः TDS',
      cursorX: 34,
      cursorY: 44,
      clicking: true,
      shortLink: 'bill-tds',
      fields: [
        { label: 'Vendor & Bill', value: 'Himalayan Tech · HT-409', active: true },
        { label: 'Base + 13% Input VAT', value: 'NPR 30,000 + NPR 3,900 = 33,900' },
        { label: 'TDS Rule (1.5%)', value: 'NPR 450.00 (Excludes VAT)' },
      ],
      ctaTextEn: 'Post Purchase Bill',
      ctaTextNe: 'खरिद बिल पोस्ट',
      ctaActive: true,
    },
    {
      stepLabelEn: '2. Return Stock via Debit Note',
      stepLabelNe: '२. डेबिट नोटबाट खरिद फिर्ता',
      captionEn: 'Need to return items? Debit Note lowers Vendor Payable, Input VAT, and undeposited TDS.',
      captionNe: 'सामान फिर्ता गर्दा खरिद भ्याट र नबुझाएको TDS स्वतः घट्छ।',
      screenTitleEn: 'Purchase Debit Note',
      screenTitleNe: 'खरिद डेबिट नोट',
      cursorX: 66,
      cursorY: 54,
      clicking: false,
      shortLink: 'bill-tds',
      fields: [
        { label: 'Return Base + VAT', value: 'NPR 10,000 + NPR 1,300' },
        { label: 'TDS Reversed (GL 2200)', value: 'NPR 150.00 Adjusted Automatically' },
      ],
      ctaTextEn: 'Issue Debit Note',
      ctaTextNe: 'डेबिट नोट जारी',
    },
    {
      stepLabelEn: '3. Deposit Challan Before 25th',
      stepLabelNe: '३. २५ गते अघि TDS दाखिला',
      captionEn: 'Open TDS & SSF Challan tab to deposit exact remaining TDS (due 25th of next BS month).',
      captionNe: 'अर्को महिनाको २५ गते भित्र बाँकी TDS र SSF बैंक दाखिला दर्ता गर्नुहोस्।',
      screenTitleEn: 'TDS & SSF Deposit Challan',
      screenTitleNe: 'TDS र SSF दाखिला',
      cursorX: 74,
      cursorY: 74,
      clicking: true,
      shortLink: 'tds-challan',
      fields: [
        { label: 'Remaining TDS GL 2200', value: 'NPR 300.00 (Net after Debit Note)' },
        { label: 'IRD Due Date', value: '25th of Next BS Month' },
      ],
      ctaTextEn: 'Mark TDS Deposited',
      ctaTextNe: 'TDS दाखिला भयो',
      ctaActive: true,
      resultToastEn: 'GL 2200 cleared cleanly · IRD challan logged.',
      resultToastNe: 'TDS दायित्व साफ भयो।',
    },
  ],
  payroll_assets: [
    {
      stepLabelEn: '1. Select Slabs & Run Payroll',
      stepLabelNe: '१. कर स्ल्याब छानेर तलब पोस्ट',
      captionEn: 'Choose FY 2083/84 Unified or 2082/83 Classic slabs—SSF waiver & 10% female rebate apply automatically.',
      captionNe: 'आर्थिक वर्ष अनुसार तलब कर स्ल्याब छान्नुहोस्—SSF र महिला छुट स्वतः गणना हुन्छ।',
      screenTitleEn: 'Nepal Payroll Engine',
      screenTitleNe: 'मासिक तलब र आयकर',
      cursorX: 36,
      cursorY: 48,
      clicking: true,
      shortLink: 'payroll-run',
      fields: [
        { label: 'Tax Slab Scheme', value: 'FY 2083/84 Unified Slabs', active: true },
        { label: 'SSF Split', value: '20% Employer + 11% Employee' },
        { label: 'GL Booking', value: 'DR 5050 · CR 2200 TDS & 2300 SSF' },
      ],
      ctaTextEn: 'Post Monthly Payroll',
      ctaTextNe: 'मासिक तलब पोस्ट',
      ctaActive: true,
    },
    {
      stepLabelEn: '2. Capitalize Schedule 2 Asset',
      stepLabelNe: '२. स्थिर सम्पत्ति दर्ता (अनुसूची २)',
      captionEn: 'Add Computers (Pool B 25%), Vehicles (Pool C 20%)—Kosh checks Shrawan/Magh/Baisakh absorption.',
      captionNe: 'खरिद महिना अनुसार ३/३, २/३ वा १/३ आधार लागू गरी सम्पत्ति थप्नुहोस्।',
      screenTitleEn: 'Schedule 2 Asset Register',
      screenTitleNe: 'स्थिर सम्पत्ति खाता',
      cursorX: 68,
      cursorY: 56,
      clicking: true,
      shortLink: 'asset-pool',
      fields: [
        { label: 'Asset Pool', value: 'Pool B (25%) · Laptop Dell Latitude', active: true },
        { label: 'BS Absorption', value: '2/3 Base (Magh–Chaitra Purchase)' },
      ],
      ctaTextEn: 'Capitalize Asset',
      ctaTextNe: 'सम्पत्ति दर्ता',
    },
    {
      stepLabelEn: '3. Depreciate Once or Dispose',
      stepLabelNe: '३. ह्रासकट्टी वा सम्पत्ति बिक्री',
      captionEn: 'Post annual Schedule 2 depreciation once per FY, or sell an asset with automatic Gain/Loss.',
      captionNe: 'वार्षिक ह्रासकट्टी वर्षमा एकपटक कटाउनुहोस् वा बेच्दा नाफा/नोक्सान पोस्ट गर्नुहोस्।',
      screenTitleEn: 'Depreciation & Disposal',
      screenTitleNe: 'ह्रासकट्टी र बिक्री',
      cursorX: 74,
      cursorY: 74,
      clicking: false,
      shortLink: 'asset-pool',
      fields: [
        { label: 'FY Duplicate Lock', value: 'Once per Fiscal Year Guarded' },
        { label: 'Low Pool Rule', value: '< NPR 2,000 Written Off in Full' },
      ],
      ctaTextEn: 'Run Depreciation / Dispose',
      ctaTextNe: 'ह्रासकट्टी / बिक्री',
      resultToastEn: 'Payroll statutory & Schedule 2 assets synchronized to GL.',
      resultToastNe: 'तलब र स्थिर सम्पत्ति लेखा सन्तुलित भयो।',
    },
  ],
  reports: [
    {
      stepLabelEn: '1. Filter Monthly VAT Maskebari',
      stepLabelNe: '१. मासिक भ्याट मास्केबारी हेर्नुहोस्',
      captionEn: 'Pick any Nepali month (Shrawan–Ashadh) to see exact Output VAT, Input VAT, and Net VAT Payable.',
      captionNe: 'कुनै पनि नेपाली महिना छानेर बिक्री भ्याट, खरिद भ्याट र तिर्नुपर्ने रकम हेर्नुहोस्।',
      screenTitleEn: 'VAT Maskebari & Annex 13',
      screenTitleNe: 'भ्याट मास्केबारी र अनुसूची १३',
      cursorX: 35,
      cursorY: 38,
      clicking: true,
      shortLink: 'maskebari',
      fields: [
        { label: 'BS Month Filter', value: '2083-09 Poush (or Full FY)', active: true },
        { label: 'Annex 13 Parties', value: 'Highlighted >= NPR 1,00,000' },
      ],
      ctaTextEn: 'Download CSV',
      ctaTextNe: 'CSV डाउनलोड',
    },
    {
      stepLabelEn: '2. Click Any Account for Khata',
      stepLabelNe: '२. खाता बही (Khata) हेर्न क्लिक',
      captionEn: 'Click any row in Trial Balance or Balance Sheet to inspect its chronological running-balance Khata.',
      captionNe: 'ट्रायल ब्यालेन्स वा वासलातको कुनै खातामा क्लिक गरी हरेक भौचर हेर्नुहोस्।',
      screenTitleEn: 'GL Reports & Account Khata',
      screenTitleNe: 'लेखा बही र रिपोर्ट',
      cursorX: 66,
      cursorY: 60,
      clicking: true,
      shortLink: 'khata-reports',
      fields: [
        { label: 'Clicked Account', value: '1020 Bank & QR Settlement', active: true },
        { label: 'Custom GL Accounts', value: 'Add 4-Digit Codes Anytime' },
      ],
      ctaTextEn: 'Open Account Khata',
      ctaTextNe: 'खाता बही खोल्नुहोस्',
      ctaActive: true,
    },
    {
      stepLabelEn: '3. Ask Tax & IRD Advisor',
      stepLabelNe: '३. कर र IRD सल्लाहकार सोध्नुहोस्',
      captionEn: 'Evaluate offline tax checks anytime or ask online CA reasoning with anonymized ledger metrics.',
      captionNe: 'अफलाइन कर नियम जाँच वा अनलाइन सल्लाह तुरुन्त लिनुहोस्।',
      screenTitleEn: 'Hybrid Tax & IRD Advisor',
      screenTitleNe: 'हाइब्रिड कर सल्लाहकार',
      cursorX: 74,
      cursorY: 74,
      clicking: false,
      shortLink: 'ask-advisor',
      fields: [
        { label: 'Privacy Guarantee', value: 'Zero Customer Names Sent Online' },
        { label: '6-Point Audit', value: 'TB · Audit Chain · CBMS · VAT · TDS · Stock' },
      ],
      ctaTextEn: 'Ask Advisor',
      ctaTextNe: 'सल्लाह लिनुहोस्',
      resultToastEn: 'All IRD filing totals and Khata drilldowns ready.',
      resultToastNe: 'सबै IRD विवरण र खाता बही तयार छ।',
    },
  ],
  safety: [
    {
      stepLabelEn: '1. Export Portable Offline Backup',
      stepLabelNe: '१. अफलाइन JSON ब्याकअप राख्नुहोस्',
      captionEn: 'Download a complete JSON snapshot to a USB drive or folder at the end of every week.',
      captionNe: 'हप्ताको अन्त्यमा पूरा खाताको JSON ब्याकअप फाइल सुरक्षित राख्नुहोस्।',
      screenTitleEn: 'Backup & Verified Restore',
      screenTitleNe: 'ब्याकअप र प्रमाणित रिस्टोर',
      cursorX: 34,
      cursorY: 42,
      clicking: true,
      shortLink: 'backup-restore',
      fields: [
        { label: 'Storage Engine', value: 'IndexedDB Persistent + JSON File', active: true },
        { label: 'Integrity Seal', value: 'SHA-256 Chronological Audit Chain' },
      ],
      ctaTextEn: 'Download Backup JSON',
      ctaTextNe: 'ब्याकअप डाउनलोड',
    },
    {
      stepLabelEn: '2. Verify Before Restoring',
      stepLabelNe: '२. रिस्टोर अघि सुरक्षा जाँच',
      captionEn: 'When uploading a backup, Kosh verifies SHA-256 hashes and Trial Balance before replacing data.',
      captionNe: 'फाइल अपलोड गर्दा कोषले SHA-256 र सन्तुलन प्रमाणित नगरी डाटा बदल्दैन।',
      screenTitleEn: 'Tamper-Proof Restore Preview',
      screenTitleNe: 'प्रमाणित रिस्टोर जाँच',
      cursorX: 68,
      cursorY: 58,
      clicking: true,
      shortLink: 'backup-restore',
      fields: [
        { label: 'SHA-256 Check', value: 'Passed · 0 Tampered Entries', active: true },
        { label: 'TB & Balance Sheet', value: 'Balanced (Dr = Cr)' },
      ],
      ctaTextEn: 'Apply Verified Restore',
      ctaTextNe: 'प्रमाणित रिस्टोर लागू',
      ctaActive: true,
    },
    {
      stepLabelEn: '3. Close Ashadh 31 Fiscal Year',
      stepLabelNe: '३. असार मसान्तमा वर्ष बन्द',
      captionEn: 'Transfer Net Profit to Retained Earnings (3020), lock old FY, and open Shrawan 1 at INV-0001.',
      captionNe: 'नाफा संचित कोषमा सारी साउन १ बाट INV-0001 सुरु गर्नुहोस्।',
      screenTitleEn: 'Ashadh 31 Fiscal Closing',
      screenTitleNe: 'आर्थिक वर्ष बन्द',
      cursorX: 74,
      cursorY: 74,
      clicking: false,
      shortLink: 'year-end',
      fields: [
        { label: 'Net Profit Transfer', value: 'Closed to GL 3020 Retained Earnings' },
        { label: 'Old FY Lock', value: 'Backdated Edits Permanently Blocked' },
      ],
      ctaTextEn: 'Close Fiscal Year',
      ctaTextNe: 'आर्थिक वर्ष बन्द',
      resultToastEn: 'Rolled cleanly into Shrawan 1 with locked prior year audit trail.',
      resultToastNe: 'अघिल्लो वर्ष सुरक्षित बन्द भई नयाँ आर्थिक वर्ष सुरु भयो।',
    },
  ],
};

interface AnimatedWalkthroughPlayerProps {
  topic: GuideTopicId;
  language: Language;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

export const AnimatedWalkthroughPlayer: React.FC<AnimatedWalkthroughPlayerProps> = ({
  topic,
  language,
  onFollowShortLink,
}) => {
  const frames = WALKTHROUGHS[topic] ?? WALKTHROUGHS.start;
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });
  const [slowMode, setSlowMode] = useState(false);

  useEffect(() => {
    setFrameIndex(0);
  }, [topic]);

  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = slowMode ? 3800 : 2500;
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % frames.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [frames.length, isPlaying, slowMode, topic]);

  const frame = frames[frameIndex] ?? frames[0];
  const isNe = language === 'ne';
  const targetInfo = SHORT_LINK_REGISTRY[frame.shortLink];

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-900 flex flex-col">
      {/* Top Player Toolbar */}
      <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-teal-800 dark:text-teal-300 uppercase tracking-wider whitespace-nowrap">
            {isNe ? 'अन्तरक्रियात्मक गाइड' : 'Animated Guide'}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
            {isNe ? frame.stepLabelNe : frame.stepLabelEn}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause walkthrough animation' : 'Play walkthrough animation'}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors whitespace-nowrap"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3 h-3" aria-hidden="true" />
                <span>{isNe ? 'रोक्नुहोस्' : 'Pause'}</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>{isNe ? 'चलाउनुहोस्' : 'Play'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSlowMode((s) => !s)}
            className="px-2 py-1 text-xs font-mono text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            title={isNe ? 'गति बदल्नुहोस्' : 'Toggle playback speed'}
          >
            {slowMode ? '0.6x' : '1x'}
          </button>
          <button
            type="button"
            onClick={() => setFrameIndex(0)}
            aria-label="Restart walkthrough"
            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Animated Simulated App Stage */}
      <div className="relative p-4 sm:p-5 bg-slate-100/80 dark:bg-slate-950/60 min-h-[248px] flex flex-col justify-between overflow-hidden">
        {/* Miniature Kosh Window */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shadow-xs overflow-hidden">
          <div className="px-3 py-2 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-2 text-xs">
            <span className="font-medium truncate">
              {isNe ? frame.screenTitleNe : frame.screenTitleEn}
            </span>
            <span className="font-mono text-teal-300 shrink-0">{targetInfo.code}</span>
          </div>

          <div className="p-3.5 space-y-2.5">
            {frame.fields.map((field) => (
              <div
                key={field.label}
                className={`px-3 py-2 rounded border text-xs flex items-center justify-between gap-3 transition-colors duration-300 ${
                  field.active
                    ? 'border-teal-600 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/50'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60'
                }`}
              >
                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">{field.label}</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate tabular-nums">
                  {field.value}
                </span>
              </div>
            ))}

            {frame.resultToastEn ? (
              <div className="px-3 py-2 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{isNe ? frame.resultToastNe : frame.resultToastEn}</span>
              </div>
            ) : (
              <div className="flex justify-end pt-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-transform duration-300 ${
                    frame.ctaActive
                      ? 'bg-teal-700 text-white scale-[1.03]'
                      : 'bg-slate-800 dark:bg-slate-700 text-white'
                  }`}
                >
                  {isNe ? frame.ctaTextNe : frame.ctaTextEn}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Animated Cursor & Click Ripple */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute transition-all duration-700 ease-out"
          style={{
            left: `${frame.cursorX}%`,
            top: `${frame.cursorY}%`,
            transform: 'translate(-20%, -20%)',
          }}
        >
          {frame.clicking && (
            <span className="absolute -inset-2 rounded-full border-2 border-teal-600/80 dark:border-teal-400/80 scale-110 transition-transform duration-200" />
          )}
          <div className="w-6 h-6 rounded-full bg-white/95 dark:bg-slate-800/95 border border-slate-300 dark:border-slate-600 shadow-sm flex items-center justify-center">
            <MousePointer2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 fill-teal-700/20 dark:fill-teal-400/20" />
          </div>
        </div>
      </div>

      {/* Caption & Interactive Step Scrubber */}
      <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {isNe ? frame.captionNe : frame.captionEn}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Walkthrough steps">
            {frames.map((item, idx) => (
              <button
                key={item.stepLabelEn}
                type="button"
                role="tab"
                aria-selected={idx === frameIndex}
                onClick={() => {
                  setFrameIndex(idx);
                  setIsPlaying(false);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                  idx === frameIndex
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {idx + 1} / {frames.length}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onFollowShortLink(frame.shortLink)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 whitespace-nowrap transition-colors"
          >
            <span>{isNe ? 'सिधै प्रयोग गर्नुहोस्' : 'Execute This Live'}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
