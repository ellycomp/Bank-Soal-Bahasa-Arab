export type QuestionType = 'pilihan_ganda' | 'isian_singkat' | 'essay';

export type ArabicNumberingMode = 'angka_arab' | 'huruf_arab';

export type MultipleChoiceLayout = 'single_row' | 'two_rows';
export type StatementNumbering = 'none' | 'latin' | 'arab';

export type PaperSize = 'A4' | 'F4';

export type ExamFontSize = 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20;

export interface QuestionOption {
  key: 'أ' | 'ب' | 'ج' | 'د';
  text: string;
  html?: string;
  fontFamily?: 'Amiri Quran' | 'Times New Roman';
  fontSize?: ExamFontSize;
}

export type GradeLevel = 3 | 4 | 5 | 6;

export type ExamType = 'Harian' | 'Sumatif Tengah Semester' | 'Sumatif Akhir Semester' | 'Sumatif Akhir Tahun';

export interface ExamSchedule {
  examType: ExamType;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  examDate: string;
  supervisor: string;
  gradeLevel: GradeLevel;
}

export interface Question {
  id: string;
  type: QuestionType;
  topic: string;
  gradeLevel?: GradeLevel;
  promptArabic: string;
  promptHtml?: string;
  promptFontFamily?: 'Amiri Quran' | 'Times New Roman';
  promptFontSize?: ExamFontSize;
  /** Optional Latin prompt note if needed */
  promptNoteLatin?: string;
  statements?: string;
  statementNumbering?: StatementNumbering;
  illustrationUrl?: string;
  /** Only for pilihan_ganda (3 options أ–ج or 4 options أ–د) */
  options?: QuestionOption[];
  /** Correct option key ('أ'|'ب'|'ج'|'د') for pilihan_ganda, or Arabic text for isian_singkat & essay */
  answerKey: string;
  /** Accepted alternative answers for auto-checking isian_singkat */
  acceptedAlternatives?: string[];
  /** Indonesian translation / explanation / scoring rubric (Times New Roman 12pt) */
  explanationLatin: string;
  /** Whether this question is included in the active exam paper */
  includedInExam: boolean;
  /** Display order within its section */
  order: number;
}

export interface KopConfig {
  yayasanName: string;
  schoolName: string;
  npsn: string;
  akreditasi: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  email: string;
  whatsapp: string;
  website: string;
  leftLogoUrl: string;
  rightLogoUrl: string;
}

export interface ExamIdentity {
  examTitle: string;
  academicYear: string;
  semester: string;
  subject: string;
  className: string;
  dayDate: string;
  duration: string;
}

export interface SectionInstruction {
  label: string;
  title: string;
  instruction: string;
}

export interface ScoreConfig {
  pilihan_ganda: number;
  isian_singkat: number;
  essay: number;
}

export interface ExamData {
  kop: KopConfig;
  identity: ExamIdentity;
  examSchedule?: ExamSchedule;
  generalInstructions: string[];
  sections: Record<QuestionType, SectionInstruction>;
  scores: ScoreConfig;
  numberingMode: ArabicNumberingMode;
  mcOptionLayout: MultipleChoiceLayout;
  paperSize: PaperSize;
  questions: Question[];
}
