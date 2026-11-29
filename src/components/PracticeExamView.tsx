import React, { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { ExamData } from '../types/exam';
import {
  ARABIC_QUICK_SYMBOLS,
  formatArabicQuestionNumber,
  normalizeArabicText,
  orderOptionsForLayout,
} from '../utils/arabic';

interface PracticeExamViewProps {
  data: ExamData;
}

export const PracticeExamView: React.FC<PracticeExamViewProps> = ({ data }) => {
  const [studentName, setStudentName] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [essayScores, setEssayScores] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [activeInputId, setActiveInputId] = useState<string | null>(null);

  const activeQuestions = useMemo(
    () => data.questions.filter((q) => q.includedInExam),
    [data.questions]
  );

  const pgQuestions = useMemo(
    () =>
      activeQuestions
        .filter((q) => q.type === 'pilihan_ganda')
        .sort((a, b) => a.order - b.order),
    [activeQuestions]
  );

  const isianQuestions = useMemo(
    () =>
      activeQuestions
        .filter((q) => q.type === 'isian_singkat')
        .sort((a, b) => a.order - b.order),
    [activeQuestions]
  );

  const essayQuestions = useMemo(
    () =>
      activeQuestions
        .filter((q) => q.type === 'essay')
        .sort((a, b) => a.order - b.order),
    [activeQuestions]
  );

  const maxPoints =
    pgQuestions.length * data.scores.pilihan_ganda +
    isianQuestions.length * data.scores.isian_singkat +
    essayQuestions.length * data.scores.essay;

  const isIsianCorrect = (qId: string, answerKey: string, alternatives?: string[]) => {
    const userVal = normalizeArabicText(answers[qId] || '');
    if (!userVal) return false;
    const validAnswers = [answerKey, ...(alternatives || [])].map(normalizeArabicText);
    return validAnswers.includes(userVal);
  };

  const results = useMemo(() => {
    let pgEarned = 0;
    let isianEarned = 0;
    let essayEarned = 0;

    pgQuestions.forEach((q) => {
      if (answers[q.id] === q.answerKey) pgEarned += data.scores.pilihan_ganda;
    });

    isianQuestions.forEach((q) => {
      if (isIsianCorrect(q.id, q.answerKey, q.acceptedAlternatives)) {
        isianEarned += data.scores.isian_singkat;
      }
    });

    essayQuestions.forEach((q) => {
      essayEarned += essayScores[q.id] ?? 0;
    });

    const totalEarned = pgEarned + isianEarned + essayEarned;
    const percentage = maxPoints > 0 ? Math.round((totalEarned / maxPoints) * 100) : 0;

    return { pgEarned, isianEarned, essayEarned, totalEarned, percentage };
  }, [pgQuestions, isianQuestions, essayQuestions, answers, essayScores, data.scores, maxPoints]);

  const handleSubmit = () => {
    // Pre-score essays conservatively at 0 until teacher/student checks rubric, or full if exact match
    const initialEssayScores: Record<string, number> = {};
    essayQuestions.forEach((q) => {
      const userNorm = normalizeArabicText(answers[q.id] || '');
      const keyNorm = normalizeArabicText(q.answerKey);
      initialEssayScores[q.id] = userNorm && userNorm === keyNorm ? data.scores.essay : 0;
    });
    setEssayScores(initialEssayScores);
    setSubmitted(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReset = () => {
    setAnswers({});
    setEssayScores({});
    setSubmitted(false);
  };

  const insertSymbolToFocused = (char: string) => {
    if (!activeInputId) return;
    setAnswers((prev) => ({ ...prev, [activeInputId]: (prev[activeInputId] || '') + char }));
  };

  const answeredCount = activeQuestions.filter((q) => (answers[q.id] || '').trim().length > 0).length;

  return (
    <div className="max-w-[960px] mx-auto pb-12 space-y-6">
      {/* Top Info & Student Name */}
      <section className="bg-white border border-[#DCE4E0] rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5ECE8] pb-4 mb-4">
          <div>
            <h1 className="text-lg font-semibold text-[#14211C]">
              Simulasi Pengerjaan — {data.identity.examTitle}
            </h1>
            <p className="text-xs text-[#54685F] mt-1">
              {data.identity.subject} · Kelas {data.identity.className} · {activeQuestions.length}{' '}
              soal ({maxPoints} poin maksimal)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-ui-mono text-xs text-[#3C4F47]">
              Terjawab {answeredCount}/{activeQuestions.length}
            </span>
            {submitted && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CFDAD4] text-[#283B33] hover:bg-[#F5F8F6] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ulangi Simulasi
              </button>
            )}
          </div>
        </div>

        {/* Result Summary Banner after Submit */}
        {submitted && (
          <div className="mb-5 p-4 rounded-lg bg-[#F4FBF7] border border-[#A7DFC3]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#0E6B47]">
                  Hasil Koreksi Sementara {studentName ? `— ${studentName}` : ''}
                </p>
                <p className="text-2xl font-bold font-ui-mono text-[#14211C] mt-0.5">
                  {results.totalEarned} / {maxPoints} poin{' '}
                  <span className="text-sm font-medium text-[#42554D]">
                    (Nilai Akhir: {results.percentage})
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-5 text-xs text-[#374B42] font-ui-mono">
                <div>
                  <span className="block text-[#5E736A] font-sans">Pilihan Ganda</span>
                  <strong className="text-[#14211C]">
                    {results.pgEarned}/{pgQuestions.length * data.scores.pilihan_ganda}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#5E736A] font-sans">Isian Singkat</span>
                  <strong className="text-[#14211C]">
                    {results.isianEarned}/{isianQuestions.length * data.scores.isian_singkat}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#5E736A] font-sans">Essay (Rubrik)</span>
                  <strong className="text-[#14211C]">
                    {results.essayEarned}/{essayQuestions.length * data.scores.essay}
                  </strong>
                </div>
              </div>
            </div>
            {essayQuestions.length > 0 && (
              <p className="text-xs text-[#485E54] mt-2">
                Untuk soal Essay (Bagian C), sesuaikan skor rubrik (0–{data.scores.essay} poin)
                secara manual di bawah ini berdasarkan perbandingan dengan Kunci Jawaban.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div>
            <label
              htmlFor="practice-student-name"
              className="block text-xs font-semibold text-[#2A3D35] mb-1.5"
            >
              Nama Siswa (opsional)
            </label>
            <input
              id="practice-student-name"
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Tuliskan nama lengkap..."
              className="w-full px-3.5 py-2 text-sm border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47]"
            />
          </div>

          <div className="text-xs text-[#54685F] font-latin-exam text-[11pt]">
            <strong>Petunjuk:</strong> Kerjakan soal dari kanan ke kiri (RTL). Pilihan Ganda bernilai{' '}
            {data.scores.pilihan_ganda} poin, Isian Singkat {data.scores.isian_singkat} poin, dan
            Essay {data.scores.essay} poin.
          </div>
        </div>
      </section>

      {/* Quick Arabic Symbols Bar for Isian/Essay */}
      {!submitted && (isianQuestions.length > 0 || essayQuestions.length > 0) && (
        <div className="bg-white border border-[#DCE4E0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#42554D]">
            Bantuan Harakat Arab untuk Isian & Essay:
          </span>
          <div dir="rtl" className="flex flex-wrap gap-1">
            {ARABIC_QUICK_SYMBOLS.slice(0, 12).map((sym) => (
              <button
                key={sym.name}
                type="button"
                title={sym.name}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertSymbolToFocused(sym.char)}
                className="min-w-[30px] h-8 px-1.5 rounded bg-[#F7FAF8] border border-[#D4E0DA] hover:border-[#0E6B47] font-arabic-inline text-[16pt] leading-none cursor-pointer"
              >
                {sym.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bagian A: Pilihan Ganda */}
      {pgQuestions.length > 0 && (
        <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-5">
          <div className="font-latin-exam border-b border-[#E5ECE8] pb-3">
            <h2 className="text-[12pt] font-bold">
              {data.sections.pilihan_ganda.label} {data.sections.pilihan_ganda.title} (
              {data.scores.pilihan_ganda} poin / soal)
            </h2>
            <p className="italic text-[11.5pt] text-neutral-700">
              {data.sections.pilihan_ganda.instruction}
            </p>
          </div>

          <div dir="rtl" className="space-y-6">
            {pgQuestions.map((q, idx) => {
              const selected = answers[q.id];
              const isCorrect = selected === q.answerKey;
              const orderedOpts = q.options
                ? orderOptionsForLayout(q.options, data.mcOptionLayout)
                : [];
              const gridColsClass =
                data.mcOptionLayout === 'single_row'
                  ? orderedOpts.length === 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  : 'grid-cols-1 sm:grid-cols-2';

              return (
                <div key={q.id} className="pb-5 border-b border-[#EEF3F0] last:border-b-0 last:pb-0">
                  <div className="flex items-baseline gap-2.5 font-arabic-exam mb-3">
                    <span className="font-bold text-[#0E6B47] shrink-0">
                      {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                    </span>
                    <p className="m-0">{q.promptArabic}</p>
                  </div>

                  <div className={`grid ${gridColsClass} gap-2.5 pr-8`}>
                    {orderedOpts.map((opt) => {
                      const isPicked = selected === opt.key;
                      const isKey = opt.key === q.answerKey;

                      let btnStyle = 'bg-white border-[#D6E0DA] hover:border-[#0E6B47]';
                      if (!submitted && isPicked) {
                        btnStyle = 'bg-[#ECFDF5] border-[#0E6B47] ring-1 ring-[#0E6B47]';
                      } else if (submitted && isKey) {
                        btnStyle = 'bg-[#ECFDF5] border-[#0E6B47]';
                      } else if (submitted && isPicked && !isKey) {
                        btnStyle = 'bg-[#FEF2F2] border-[#DC2626]';
                      }

                      return (
                        <button
                          key={opt.key}
                          type="button"
                          disabled={submitted}
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: opt.key }))
                          }
                          className={`flex items-center gap-3 px-3.5 py-2 rounded-lg border text-right transition-colors font-arabic-exam ${btnStyle} ${
                            submitted ? 'cursor-default' : 'cursor-pointer'
                          }`}
                        >
                          <span className="font-bold shrink-0">{opt.key}.</span>
                          <span className="flex-1">{opt.text}</span>
                          {submitted && isKey && (
                            <CheckCircle2 className="w-4 h-4 text-[#0E6B47] shrink-0" />
                          )}
                          {submitted && isPicked && !isKey && (
                            <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {submitted && (
                    <div
                      dir="ltr"
                      className="mt-3 mr-8 px-3.5 py-2 rounded-md bg-[#FAFBF9] border border-[#E2E8E5] font-latin-exam text-[11pt] flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong className={isCorrect ? 'text-[#0E6B47]' : 'text-[#DC2626]'}>
                          {isCorrect ? 'Benar' : 'Kurang Tepat'}
                        </strong>{' '}
                        · Kunci: <strong className="font-arabic-inline text-[16pt]">{q.answerKey}</strong> —{' '}
                        {q.explanationLatin}
                      </span>
                      <span className="font-ui-mono text-xs font-semibold text-[#14211C]">
                        +{isCorrect ? data.scores.pilihan_ganda : 0} poin
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bagian B: Isian Singkat */}
      {isianQuestions.length > 0 && (
        <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-5">
          <div className="font-latin-exam border-b border-[#E5ECE8] pb-3">
            <h2 className="text-[12pt] font-bold">
              {data.sections.isian_singkat.label} {data.sections.isian_singkat.title} (
              {data.scores.isian_singkat} poin / soal)
            </h2>
            <p className="italic text-[11.5pt] text-neutral-700">
              {data.sections.isian_singkat.instruction}
            </p>
          </div>

          <div dir="rtl" className="space-y-5">
            {isianQuestions.map((q, idx) => {
              const correct = isIsianCorrect(q.id, q.answerKey, q.acceptedAlternatives);
              return (
                <div key={q.id} className="pb-5 border-b border-[#EEF3F0] last:border-b-0 last:pb-0">
                  <div className="flex items-baseline gap-2.5 font-arabic-exam mb-2">
                    <span className="font-bold text-[#0E6B47] shrink-0">
                      {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                    </span>
                    <p className="m-0">{q.promptArabic}</p>
                  </div>

                  <div className="pr-8">
                    <input
                      type="text"
                      dir="rtl"
                      disabled={submitted}
                      value={answers[q.id] || ''}
                      onFocus={() => setActiveInputId(q.id)}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="اُكْتُبِ الإِجَابَةَ هُنَا..."
                      className="w-full px-4 py-2 font-arabic-exam bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47] disabled:bg-[#F7FAF8]"
                    />
                  </div>

                  {submitted && (
                    <div
                      dir="ltr"
                      className="mt-2.5 mr-8 px-3.5 py-2 rounded-md bg-[#FAFBF9] border border-[#E2E8E5] font-latin-exam text-[11pt] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <strong className={correct ? 'text-[#0E6B47]' : 'text-[#DC2626]'}>
                          {correct ? 'Benar' : 'Periksa Kunci'}
                        </strong>{' '}
                        · Kunci:{' '}
                        <span dir="rtl" className="font-arabic-inline text-[17pt] font-bold text-[#0E6B47]">
                          {q.answerKey}
                        </span>
                        {q.explanationLatin && (
                          <span className="block text-neutral-700 mt-0.5">{q.explanationLatin}</span>
                        )}
                      </div>
                      <span className="font-ui-mono text-xs font-semibold text-[#14211C]">
                        +{correct ? data.scores.isian_singkat : 0} poin
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bagian C: Essay */}
      {essayQuestions.length > 0 && (
        <section className="bg-white border border-[#DCE4E0] rounded-lg p-6 space-y-5">
          <div className="font-latin-exam border-b border-[#E5ECE8] pb-3">
            <h2 className="text-[12pt] font-bold">
              {data.sections.essay.label} {data.sections.essay.title} ({data.scores.essay} poin /
              soal)
            </h2>
            <p className="italic text-[11.5pt] text-neutral-700">
              {data.sections.essay.instruction}
            </p>
          </div>

          <div dir="rtl" className="space-y-5">
            {essayQuestions.map((q, idx) => (
              <div key={q.id} className="pb-5 border-b border-[#EEF3F0] last:border-b-0 last:pb-0">
                <div className="flex items-baseline gap-2.5 font-arabic-exam mb-2">
                  <span className="font-bold text-[#0E6B47] shrink-0">
                    {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                  </span>
                  <p className="m-0">{q.promptArabic}</p>
                </div>

                <div className="pr-8">
                  <textarea
                    dir="rtl"
                    rows={3}
                    disabled={submitted}
                    value={answers[q.id] || ''}
                    onFocus={() => setActiveInputId(q.id)}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="اُكْتُبْ إِجَابَتَكَ بِوَضُوحٍ..."
                    className="w-full px-4 py-2 font-arabic-exam bg-white border border-[#CFDAD4] rounded-md focus:outline-none focus:border-[#0E6B47] disabled:bg-[#F7FAF8]"
                  />
                </div>

                {submitted && (
                  <div
                    dir="ltr"
                    className="mt-2.5 mr-8 p-3.5 rounded-md bg-[#FAFBF9] border border-[#E2E8E5] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-latin-exam text-[11pt] font-bold text-[#0E6B47]">
                        Kunci Jawaban Essay:
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-medium text-[#374B42]">
                          Skor Rubrik (0–{data.scores.essay}):
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={data.scores.essay}
                          value={essayScores[q.id] ?? 0}
                          onChange={(e) => {
                            const val = Math.min(
                              data.scores.essay,
                              Math.max(0, Number(e.target.value) || 0)
                            );
                            setEssayScores((prev) => ({ ...prev, [q.id]: val }));
                          }}
                          className="w-16 px-2 py-1 font-ui-mono text-xs font-semibold bg-white border border-[#CFDAD4] rounded focus:outline-none focus:border-[#0E6B47]"
                        />
                      </div>
                    </div>
                    <div dir="rtl" className="font-arabic-exam text-[#0A4D33]">
                      {q.answerKey}
                    </div>
                    {q.explanationLatin && (
                      <p className="font-latin-exam text-[11pt] text-neutral-700 m-0">
                        <strong>Pedoman:</strong> {q.explanationLatin}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Submit Bar */}
      {!submitted && activeQuestions.length > 0 && (
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="px-4 py-2.5 text-xs font-medium rounded-md border border-[#CFDAD4] bg-white text-[#283B33] hover:bg-[#F5F8F6] cursor-pointer"
          >
            Kosongkan Jawaban
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-6 py-2.5 text-sm font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors cursor-pointer"
          >
            Koreksi & Lihat Kunci Jawaban
          </button>
        </div>
      )}
    </div>
  );
};
