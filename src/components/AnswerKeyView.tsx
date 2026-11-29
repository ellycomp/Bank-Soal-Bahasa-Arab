import React from 'react';
import { FileDown, Printer } from 'lucide-react';
import { ExamData, PaperSize } from '../types/exam';
import { formatArabicQuestionNumber } from '../utils/arabic';
import { ExamHeaderKop } from './ExamHeaderKop';

interface AnswerKeyViewProps {
  data: ExamData;
  onChangePaperSize: (size: PaperSize) => void;
  onDownloadWord: () => void;
  onPrint: () => void;
}

export const AnswerKeyView: React.FC<AnswerKeyViewProps> = ({
  data,
  onChangePaperSize,
  onDownloadWord,
  onPrint,
}) => {
  const activeQuestions = data.questions.filter((q) => q.includedInExam);
  const pgQuestions = activeQuestions
    .filter((q) => q.type === 'pilihan_ganda')
    .sort((a, b) => a.order - b.order);
  const isianQuestions = activeQuestions
    .filter((q) => q.type === 'isian_singkat')
    .sort((a, b) => a.order - b.order);
  const essayQuestions = activeQuestions
    .filter((q) => q.type === 'essay')
    .sort((a, b) => a.order - b.order);

  const pgSubtotal = pgQuestions.length * data.scores.pilihan_ganda;
  const isianSubtotal = isianQuestions.length * data.scores.isian_singkat;
  const essaySubtotal = essayQuestions.length * data.scores.essay;
  const totalQuestions = activeQuestions.length;
  const totalPoints = pgSubtotal + isianSubtotal + essaySubtotal;

  return (
    <div className="w-full">
      {/* Sub-Toolbar (Hidden on Print) */}
      <div className="no-print max-w-[1160px] mx-auto mb-6 bg-white border border-[#DCE4E0] rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm text-[#42554D]">
          <span className="font-semibold text-[#14211C]">
            Kunci Jawaban & Pedoman Penskoran ({data.paperSize})
          </span>
          <span aria-hidden="true" className="text-[#C2CEC8]">·</span>
          <span>
            PG {data.scores.pilihan_ganda} · Isian {data.scores.isian_singkat} · Essay{' '}
            {data.scores.essay} poin
          </span>
          <span aria-hidden="true" className="text-[#C2CEC8]">·</span>
          <span className="font-ui-mono text-xs text-[#14211C] font-medium">
            Maks. {totalPoints} poin
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className="flex items-center gap-1 p-0.5 bg-[#EEF2F0] border border-[#DCE4E0] rounded-md"
            role="group"
            aria-label="Pilih ukuran kertas"
          >
            {(['A4', 'F4'] as PaperSize[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onChangePaperSize(size)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  data.paperSize === size
                    ? 'bg-white text-[#0E6B47] shadow-xs'
                    : 'text-[#4F635B] hover:text-[#14211C]'
                }`}
              >
                {size}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onDownloadWord}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D0DCD6] bg-white text-[#283B33] hover:bg-[#F5F8F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Unduh Word (.doc)
          </button>

          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Unduh PDF / Cetak ({data.paperSize})
          </button>
        </div>
      </div>

      {/* Printable A4 / F4 Answer Key Sheet */}
      <div className="print-only-container flex justify-center overflow-x-auto pb-10">
        <article
          className={`exam-paper-sheet ${
            data.paperSize === 'F4' ? 'paper-f4' : 'paper-a4'
          }`}
        >
          <ExamHeaderKop
            kop={data.kop}
            identity={data.identity}
            totalQuestions={totalQuestions}
            totalPoints={totalPoints}
            documentSubtitle="Kunci Jawaban & Pedoman Penskoran"
            showInstructions={false}
          />

          {/* Rekapitulasi Bobot Skor */}
          <section className="mb-6 font-latin-exam">
            <h2 className="text-[12pt] font-bold mb-2">Rekapitulasi Pembagian Soal dan Skor</h2>
            <table className="w-full border-collapse border border-neutral-400 text-[11.5pt]">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-neutral-400 px-3 py-1.5 text-left">Jenis Soal</th>
                  <th className="border border-neutral-400 px-3 py-1.5 text-center">Jumlah Soal</th>
                  <th className="border border-neutral-400 px-3 py-1.5 text-center">Skor / Soal</th>
                  <th className="border border-neutral-400 px-3 py-1.5 text-center">Total Poin</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-neutral-400 px-3 py-1.5">
                    {data.sections.pilihan_ganda.label} {data.sections.pilihan_ganda.title}
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {pgQuestions.length}
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {data.scores.pilihan_ganda} poin
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center font-bold">
                    {pgSubtotal} poin
                  </td>
                </tr>
                <tr>
                  <td className="border border-neutral-400 px-3 py-1.5">
                    {data.sections.isian_singkat.label} {data.sections.isian_singkat.title}
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {isianQuestions.length}
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {data.scores.isian_singkat} poin
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center font-bold">
                    {isianSubtotal} poin
                  </td>
                </tr>
                <tr>
                  <td className="border border-neutral-400 px-3 py-1.5">
                    {data.sections.essay.label} {data.sections.essay.title}
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {essayQuestions.length}
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {data.scores.essay} poin
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center font-bold">
                    {essaySubtotal} poin
                  </td>
                </tr>
                <tr className="bg-neutral-50 font-bold">
                  <td className="border border-neutral-400 px-3 py-1.5">Jumlah Keseluruhan</td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {totalQuestions} soal
                  </td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">—</td>
                  <td className="border border-neutral-400 px-3 py-1.5 text-center">
                    {totalPoints} poin
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="text-[11pt] italic text-neutral-700 mt-1.5">
              Rumus Nilai Akhir = (Skor Perolehan ÷ {totalPoints || 100}) × 100
            </p>
          </section>

          {/* A. Kunci Pilihan Ganda */}
          {pgQuestions.length > 0 && (
            <section className="mb-6">
              <h2 className="font-latin-exam text-[12pt] font-bold mb-2">
                {data.sections.pilihan_ganda.label} Kunci Jawaban {data.sections.pilihan_ganda.title}{' '}
                ({data.scores.pilihan_ganda} poin / soal)
              </h2>
              <table className="w-full border-collapse border border-neutral-400">
                <thead>
                  <tr className="bg-neutral-100 font-latin-exam text-[11.5pt]">
                    <th className="border border-neutral-400 px-2.5 py-1.5 w-[10%] text-center">No</th>
                    <th className="border border-neutral-400 px-2.5 py-1.5 w-[10%] text-center">Kunci</th>
                    <th className="border border-neutral-400 px-3 py-1.5 w-[35%] text-right">
                      Jawaban (Arab)
                    </th>
                    <th className="border border-neutral-400 px-3 py-1.5 text-left">Keterangan</th>
                    <th className="border border-neutral-400 px-2 py-1.5 w-[10%] text-center">Skor</th>
                  </tr>
                </thead>
                <tbody>
                  {pgQuestions.map((q, idx) => {
                    const matchedOption = q.options?.find((o) => o.key === q.answerKey);
                    return (
                      <tr key={q.id} className="exam-question-item">
                        <td className="border border-neutral-400 px-2 py-1 text-center font-arabic-exam">
                          {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                        </td>
                        <td className="border border-neutral-400 px-2 py-1 text-center font-arabic-exam font-bold text-[#0E6B47]">
                          {q.answerKey}
                        </td>
                        <td
                          dir="rtl"
                          className="border border-neutral-400 px-3 py-1 text-right font-arabic-exam"
                        >
                          {matchedOption?.text || q.answerKey}
                        </td>
                        <td className="border border-neutral-400 px-3 py-1.5 font-latin-exam text-[11pt]">
                          {q.explanationLatin}
                        </td>
                        <td className="border border-neutral-400 px-2 py-1.5 text-center font-latin-exam text-[11pt]">
                          {data.scores.pilihan_ganda}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* B. Kunci Isian Singkat */}
          {isianQuestions.length > 0 && (
            <section className="mb-6">
              <h2 className="font-latin-exam text-[12pt] font-bold mb-2">
                {data.sections.isian_singkat.label} Kunci Jawaban {data.sections.isian_singkat.title}{' '}
                ({data.scores.isian_singkat} poin / soal)
              </h2>
              <table className="w-full border-collapse border border-neutral-400">
                <thead>
                  <tr className="bg-neutral-100 font-latin-exam text-[11.5pt]">
                    <th className="border border-neutral-400 px-2.5 py-1.5 w-[10%] text-center">No</th>
                    <th className="border border-neutral-400 px-3 py-1.5 w-[42%] text-right">
                      Jawaban Tepat (Arab)
                    </th>
                    <th className="border border-neutral-400 px-3 py-1.5 text-left">Catatan / Alternatif</th>
                    <th className="border border-neutral-400 px-2 py-1.5 w-[10%] text-center">Skor</th>
                  </tr>
                </thead>
                <tbody>
                  {isianQuestions.map((q, idx) => (
                    <tr key={q.id} className="exam-question-item">
                      <td className="border border-neutral-400 px-2 py-1 text-center font-arabic-exam">
                        {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                      </td>
                      <td
                        dir="rtl"
                        className="border border-neutral-400 px-3 py-1 text-right font-arabic-exam font-bold text-[#0A4D33]"
                      >
                        {q.answerKey}
                      </td>
                      <td className="border border-neutral-400 px-3 py-1.5 font-latin-exam text-[11pt]">
                        <p className="m-0">{q.explanationLatin}</p>
                        {q.acceptedAlternatives && q.acceptedAlternatives.length > 0 && (
                          <p className="m-0 mt-1 text-neutral-700">
                            Alternatif diterima:{' '}
                            <span dir="rtl" className="font-arabic-inline text-[17pt]">
                              {q.acceptedAlternatives.join(' ، ')}
                            </span>
                          </p>
                        )}
                      </td>
                      <td className="border border-neutral-400 px-2 py-1.5 text-center font-latin-exam text-[11pt]">
                        {data.scores.isian_singkat}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* C. Kunci Essay */}
          {essayQuestions.length > 0 && (
            <section className="mb-4">
              <h2 className="font-latin-exam text-[12pt] font-bold mb-2">
                {data.sections.essay.label} Kunci Jawaban {data.sections.essay.title} (
                {data.scores.essay} poin / soal)
              </h2>
              <div className="space-y-3">
                {essayQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="exam-question-item border border-neutral-400 rounded-sm p-3"
                  >
                    <div className="flex items-baseline justify-between gap-4 border-b border-neutral-200 pb-1.5 mb-2">
                      <div dir="rtl" className="flex items-baseline gap-2 font-arabic-exam flex-1">
                        <span className="font-bold shrink-0">
                          {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                        </span>
                        <span>{q.promptArabic}</span>
                      </div>
                      <span className="font-latin-exam text-[10.5pt] font-bold whitespace-nowrap">
                        Maks. {data.scores.essay} poin
                      </span>
                    </div>

                    <div dir="rtl" className="font-arabic-exam text-[#0A4D33] bg-[#F4FBF7] px-3 py-1.5 rounded">
                      {q.answerKey}
                    </div>
                    {q.explanationLatin && (
                      <p className="font-latin-exam text-[11pt] text-neutral-800 mt-2 m-0">
                        <span className="font-bold">Pedoman Penskoran: </span>
                        {q.explanationLatin}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </article>
      </div>
    </div>
  );
};
