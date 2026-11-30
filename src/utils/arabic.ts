import {
  ArabicNumberingMode,
  MultipleChoiceLayout,
  QuestionOption,
  QuestionType,
} from '../types/exam';

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

const ARABIC_ABJADIYAH = [
  'أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي',
  'ك', 'ل', 'م', 'ن', 'س', 'ع', 'ف', 'ص', 'ق', 'ر',
  'ش', 'ت', 'ث', 'خ', 'ذ', 'ض', 'ظ', 'غ',
];

export const OPTION_KEYS: Array<'أ' | 'ب' | 'ج' | 'د'> = ['أ', 'ب', 'ج', 'د'];
export const OPTION_KEYS_3: Array<'أ' | 'ب' | 'ج'> = ['أ', 'ب', 'ج'];

/**
 * Order options for RTL CSS Grid rendering:
 * - single_row: right-to-left [أ, ب, ج, د] (or [أ, ب, ج])
 * - two_rows: top row [أ (right), ج (left)], bottom row [ب (right), د (left)]
 */
export function orderOptionsForLayout(
  options: QuestionOption[],
  layout: MultipleChoiceLayout
): QuestionOption[] {
  if (layout === 'single_row' || options.length <= 2) {
    return options;
  }
  const byKey = new Map(options.map((o) => [o.key, o]));
  const ordered: QuestionOption[] = [];
  const alif = byKey.get('أ');
  const ba = byKey.get('ب');
  const jim = byKey.get('ج');
  const dal = byKey.get('د');

  if (alif) ordered.push(alif);
  if (jim) ordered.push(jim);
  if (ba) ordered.push(ba);
  if (dal) ordered.push(dal);

  return ordered.length === options.length ? ordered : options;
}

/** Convert Western integer to Eastern Arabic-Indic numerals (e.g., 12 -> ١٢) */
export function toArabicIndicNumber(num: number): string {
  return String(num)
    .split('')
    .map((ch) => {
      const digit = Number(ch);
      return Number.isNaN(digit) ? ch : ARABIC_INDIC_DIGITS[digit];
    })
    .join('');
}

/** Format question index using Arabic numerals (١، ٢، ٣) or Arabic letters (أ، ب، ج) */
export function formatArabicQuestionNumber(
  index1Based: number,
  mode: ArabicNumberingMode = 'angka_arab'
): string {
  if (mode === 'huruf_arab') {
    const letter = ARABIC_ABJADIYAH[index1Based - 1];
    return letter ? `${letter}.` : `${toArabicIndicNumber(index1Based)}.`;
  }
  return `${toArabicIndicNumber(index1Based)}.`;
}

/** Strip Arabic diacritics (harakat/tashkil) and normalize Alef/Ta Marbutah for flexible answer comparison */
export function normalizeArabicText(input: string): string {
  return input
    .trim()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.,،؛؟!«»"']/g, '')
    .replace(/\s+/g, ' ');
}

export function getQuestionTypeLabel(type: QuestionType): string {
  switch (type) {
    case 'pilihan_ganda':
      return 'Pilihan Ganda';
    case 'isian_singkat':
      return 'Isian Singkat';
    case 'essay':
      return 'Essay';
  }
}

export function getQuestionSectionCode(type: QuestionType): string {
  switch (type) {
    case 'pilihan_ganda':
      return 'A';
    case 'isian_singkat':
      return 'B';
    case 'essay':
      return 'C';
  }
}

export const ARABIC_QUICK_SYMBOLS: Array<{ label: string; char: string; name: string }> = [
  { label: 'ـَ', char: '\u064E', name: 'Fathah' },
  { label: 'ـِ', char: '\u0650', name: 'Kasrah' },
  { label: 'ـُ', char: '\u064F', name: 'Dhammah' },
  { label: 'ـْ', char: '\u0652', name: 'Sukun' },
  { label: 'ـّ', char: '\u0651', name: 'Tasydid' },
  { label: 'ـً', char: '\u064B', name: 'Fathatain' },
  { label: 'ـٍ', char: '\u064D', name: 'Kasratain' },
  { label: 'ـٌ', char: '\u064C', name: 'Dhammatain' },
  { label: 'ـٰ', char: '\u0670', name: 'Alif Khanjariyah (dibaca 2 harakat)' },
  { label: 'أ', char: 'أ', name: 'Alif Hamzah Atas' },
  { label: 'إ', char: 'إ', name: 'Alif Hamzah Bawah' },
  { label: 'ة', char: 'ة', name: 'Ta Marbutah' },
  { label: 'ى', char: 'ى', name: 'Alif Maksurah' },
  { label: '؟', char: '؟', name: 'Tanda Tanya Arab' },
  { label: '،', char: '،', name: 'Koma Arab' },
  { label: '«»', char: '«»', name: 'Tanda Kutip Arab' },
  { label: '“”', char: '“”', name: 'Tanda Kutip Ganda' },
  { label: '‘’', char: '‘’', name: 'Tanda Kutip Tunggal' },
  { label: '" "', char: '" "', name: 'Tanda Petik Lurus' },
  { label: '.......', char: '.......', name: 'Titik Isian' },
];
