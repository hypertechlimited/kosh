export interface GlossaryEntry {
  term: string;
  en: string;
  ne: string;
}

export const GLOSSARY_TERMS: readonly GlossaryEntry[] = [
  { term: 'Maskebari', en: 'Monthly IRD VAT return filed by the 25th.', ne: 'मासिक भ्याट विवरण (२५ गतेभित्र बुझाउने)।' },
  { term: 'Annex 13', en: 'Annual party sales/purchase listing (NPR 1L+ FY total).', ne: 'वार्षिक १ लाख+ कारोबारको अनुसूची १३।' },
  { term: 'CBMS', en: 'IRD Central Billing Monitoring System queue.', ne: 'केन्द्रीय बीजक अनुगमन प्रणाली सिङ्क।' },
  { term: 'FEFO', en: 'First-Expired, First-Out batch stock deduction.', ne: 'पहिले म्याद सकिने ब्याच पहिले बिक्री।' },
  { term: 'Weighted Avg Cost', en: 'Running average unit cost updated per purchase.', ne: 'प्रत्येक खरिदमा अद्यावधिक हुने औसत लागत।' },
  { term: 'TDS', en: 'Tax Deducted at Source (deposit by 25th next BS month).', ne: 'स्रोतमा कर कट्टी (अर्को महिना २५ गते दाखिला)।' },
  { term: 'WDV (Sch. 2)', en: 'Income Tax Schedule 2 pool depreciation (Pools A–E).', ne: 'अनुसूची २ समूह A–E ह्रासकट्टी विधि।' },
  { term: 'Credit Note', en: 'Sales return note reducing output VAT.', ne: 'बिक्री फिर्ता नोट (भ्याट घटाउने)।' },
  { term: 'Debit Note', en: 'Purchase return note reducing input VAT.', ne: 'खरिद फिर्ता नोट (भ्याट समायोजन)।' },
  { term: 'Udharo Aging', en: '30/60/90-day overdue receivable and payable buckets.', ne: '३०/६०/९० दिनको उधारो बक्यौता वर्गीकरण।' },
  { term: 'PAN vs VAT', en: '13% VAT applies above statutory turnover threshold.', ne: 'तोकिएको सीमा नाघेपछि १३% भ्याट दर्ता अनिवार्य।' },
  { term: 'SSF', en: 'Social Security Fund monthly employer/staff contribution.', ne: 'सामाजिक सुरक्षा कोषको मासिक योगदान।' },
  { term: 'MDR Fee', en: 'QR/bank settlement fee auto-expensed during recon.', ne: 'क्यूआर/बैंक मिलानमा खर्च लेखिने सेवा शुल्क।' },
  { term: 'PDC Cheque', en: 'Post-Dated Cheque tracked until cleared or bounced.', ne: 'भविष्यको मितिको चेक (क्लियर/बाउन्स ट्र्याक)।' },
  { term: 'BS / AD FY', en: 'Nepal Fiscal Year: Shrawan 1 to Ashadh end.', ne: 'श्रावण १ देखि आषाढ मसान्तसम्म आर्थिक वर्ष।' },
  { term: 'Daybook Close', en: 'Locks daily entries; edits need Owner override.', ne: 'दैनिक खाता बन्द; सच्याउन मालिकको अनुमति।' },
  { term: 'PBKDF2', en: 'Salted key stretching for PINs and backups.', ne: 'पिन र ब्याकअप सुरक्षित राख्ने ह्यास विधि।' },
  { term: 'Audit Chain', en: 'SHA-256 linked log detecting silent edits.', ne: 'गोप्य फेरबदल पत्ता लगाउने SHA-256 चेन।' },
  { term: 'Tax Rule Pack', en: 'Versioned FY rates checked against test vectors.', ne: 'उदाहरण परीक्षण पास गर्ने कर दर प्याक।' },
  { term: 'PIN vs Server Auth', en: 'Local PIN deters counter use; sync auth identifies staff.', ne: 'पिन काउन्टर सुरक्षा; सर्भर खाता बहु-यन्त्र पहिचान।' },
];
