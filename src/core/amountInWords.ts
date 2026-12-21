/**
 * Deterministic NPR Amount-in-Words formatter using Nepal's South-Asian
 * Lakh / Crore grouping in both English and Nepali (Devanagari).
 * Zero dependencies, pure, safe for printouts and Node tests.
 */

const EN_ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const EN_TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

const NE_NUMBERS_0_99: readonly string[] = [
  'शून्य', 'एक', 'दुई', 'तीन', 'चार', 'पाँच', 'छ', 'सात', 'आठ', 'नौ',
  'दस', 'एघार', 'बाह्र', 'तेह्र', 'चौध', 'पन्ध्र', 'सोह्र', 'सत्र', 'अठार', 'उन्नाइस',
  'बीस', 'एक्काइस', 'बाइस', 'तेइस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताइस', 'अठ्ठाइस', 'उनान्तीस',
  'तीस', 'एकतीस', 'बत्तीस', 'तेत्तीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अठतीस', 'उनान्चालीस',
  'चालीस', 'एकचालीस', 'बयालीस', 'त्रिचालीस', 'चवालीस', 'पैंतालीस', 'छयालीस', 'सतचालीस', 'अठचालीस', 'उनान्चास',
  'पचास', 'एकाउन्न', 'बाउन्न', 'त्रिपन्न', 'चौवन्न', 'पचपन्न', 'छपन्न', 'सन्ताउन्न', 'अन्ठाउन्न', 'उनान्साठी',
  'साठी', 'एकसट्ठी', 'बयसट्ठी', 'त्रिसट्ठी', 'चौंसट्ठी', 'पैंसट्ठी', 'छयसट्ठी', 'सतसट्ठी', 'अठसट्ठी', 'उनान्सत्तरी',
  'सत्तरी', 'एकहत्तर', 'बहत्तर', 'त्रिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छयहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'असी', 'एकासी', 'बयासी', 'त्रियासी', 'चौरासी', 'पचासी', 'छयासी', 'सतासी', 'अठासी', 'उनान्नब्बे',
  'नब्बे', 'एकानब्बे', 'बयानब्बे', 'त्रियानब्बे', 'चौरानब्बे', 'पन्चानब्बे', 'छयानब्बे', 'सन्तानब्बे', 'अन्ठानब्बे', 'उनान्सय',
];

function enTwoDigits(n: number): string {
  if (n < 20) return EN_ONES[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return ones ? `${EN_TENS[tens]} ${EN_ONES[ones]}` : EN_TENS[tens];
}

function enThreeDigits(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (!hundreds) return enTwoDigits(rest);
  return rest ? `${EN_ONES[hundreds]} Hundred ${enTwoDigits(rest)}` : `${EN_ONES[hundreds]} Hundred`;
}

function integerToWordsEn(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  let rem = n;
  const crore = Math.floor(rem / 10_000_000);
  if (crore > 0) {
    parts.push(`${integerToWordsEn(crore)} Crore`);
    rem %= 10_000_000;
  }
  const lakh = Math.floor(rem / 100_000);
  if (lakh > 0) {
    parts.push(`${enTwoDigits(lakh)} Lakh`);
    rem %= 100_000;
  }
  const thousand = Math.floor(rem / 1000);
  if (thousand > 0) {
    parts.push(`${enTwoDigits(thousand)} Thousand`);
    rem %= 1000;
  }
  if (rem > 0) {
    parts.push(enThreeDigits(rem));
  }
  return parts.join(' ');
}

function neThreeDigits(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (!hundreds) return rest > 0 ? NE_NUMBERS_0_99[rest] : '';
  return rest
    ? `${NE_NUMBERS_0_99[hundreds]} सय ${NE_NUMBERS_0_99[rest]}`
    : `${NE_NUMBERS_0_99[hundreds]} सय`;
}

function integerToWordsNe(n: number): string {
  if (n === 0) return NE_NUMBERS_0_99[0];
  const parts: string[] = [];
  let rem = n;
  const crore = Math.floor(rem / 10_000_000);
  if (crore > 0) {
    parts.push(`${integerToWordsNe(crore)} करोड`);
    rem %= 10_000_000;
  }
  const lakh = Math.floor(rem / 100_000);
  if (lakh > 0) {
    parts.push(`${NE_NUMBERS_0_99[lakh]} लाख`);
    rem %= 100_000;
  }
  const thousand = Math.floor(rem / 1000);
  if (thousand > 0) {
    parts.push(`${NE_NUMBERS_0_99[thousand]} हजार`);
    rem %= 1000;
  }
  if (rem > 0) {
    parts.push(neThreeDigits(rem));
  }
  return parts.join(' ');
}

/**
 * Formats an NPR amount into legal invoice words in English or Nepali.
 */
export function amountToWordsNpr(amount: number, lang: 'en' | 'ne' = 'en'): string {
  if (!Number.isFinite(amount)) {
    return lang === 'ne' ? 'अक्षरेपी: शून्य रुपैयाँ मात्र' : 'NPR Zero Only';
  }
  const isNegative = amount < 0;
  const totalPaisa = Math.round(Math.abs(amount) * 100);
  const rupees = Math.floor(totalPaisa / 100);
  const paisa = totalPaisa % 100;

  if (lang === 'ne') {
    const sign = isNegative ? 'माइनस ' : '';
    const rText = integerToWordsNe(rupees);
    const pText = paisa > 0 ? ` ${NE_NUMBERS_0_99[paisa]} पैसा` : '';
    return `अक्षरेपी: ${sign}${rText} रुपैयाँ${pText} मात्र`;
  }

  const sign = isNegative ? 'Minus ' : '';
  const rText = integerToWordsEn(rupees);
  const pText = paisa > 0 ? ` and ${enTwoDigits(paisa)} Paisa` : '';
  return `${sign}NPR ${rText}${pText} Only`;
}
