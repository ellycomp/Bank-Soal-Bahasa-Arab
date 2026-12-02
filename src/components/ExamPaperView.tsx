import React, { useState } from 'react';
import { CloudUpload, Eye, EyeOff, FileDown, Printer } from 'lucide-react';
import { ExamData, GradeLevel, MultipleChoiceLayout, PaperSize, Question } from '../types/exam';
import { formatArabicQuestionNumber, orderOptionsForLayout } from '../utils/arabic';
import { ExamHeaderKop } from './ExamHeaderKop';


/** Split mixed Arabic/Latin text so Latin characters get an explicit font in PDF output. */
const renderMixedScriptText = (value: string): React.ReactNode => {
  // Latin-only content must remain one uninterrupted text run. Splitting it
  // into bidi spans can reverse word order in html2canvas/PDF rendering.
  const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(value);
  if (!hasArabic) return value;

  return value.split(/([A-Za-z0-9]+(?:[ \t]+[A-Za-z0-9]+)*)/g).map((part, index) =>
    /^[A-Za-z0-9]/.test(part)
      ? (
        <span
          key={index}
          dir="ltr"
          style={{
            fontFamily: "'Times New Roman', Times, serif",
            fontSize: "11pt",
            lineHeight: 1.4,
            direction: "ltr",
            unicodeBidi: "isolate",
            display: "inline",
            fontWeight: "normal",
          }}
        >
          {part}
        </span>
      )
      : part
  );
};

/** Choose paragraph flow from the actual script; mixed text follows RTL question numbering. */
const getPromptDirection = (text: string): 'rtl' | 'ltr' => {
  const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
  return hasArabic ? 'rtl' : 'ltr';
};

/** Add explicit bidi isolation to stored mixed-font HTML without changing its text. */
const normalizePromptHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.body.querySelectorAll<HTMLElement>('span').forEach((span) => {
    const family = span.style.fontFamily;
    if (family.includes('Times New Roman')) {
      span.dir = 'ltr';
      span.style.direction = 'ltr';
      span.style.unicodeBidi = 'isolate';
      span.style.display = 'inline';
    } else if (family.includes('Amiri Quran')) {
      span.dir = 'rtl';
      span.style.direction = 'rtl';
      span.style.unicodeBidi = 'isolate';
    }
  });
  return doc.body.innerHTML;
};

const renderQuestionContext = (question: Question, questionNumber: number, numberingMode: ExamData['numberingMode'], promptContent?: React.ReactNode): React.ReactNode => {
  const lines = (question.statements || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const questionLabel = <span className="font-normal shrink-0 min-w-[28px] text-right" style={question.illustrationUrl ? { fontSize: '18pt', lineHeight: 1.5 } : undefined}>{formatArabicQuestionNumber(questionNumber, numberingMode)}</span>;
  if (!lines.length && !question.illustrationUrl) {
    return promptContent ? (
      <div className="mb-2 flex items-baseline gap-2.5 font-arabic-exam">
        {questionLabel}
        <div className="flex-1 min-w-0 text-right">{promptContent}</div>
      </div>
    ) : null;
  }
  const promptBlock = promptContent ? <div className="mt-3 pr-9 text-right">{promptContent}</div> : null;
  const statementBlock = lines.length > 0 ? (
    <div className="flex-1 min-w-0">
      <div className="flex items-start gap-2">
        {questionLabel}
        <div className="flex-1 min-w-0 space-y-1.5">
          {lines.map((line, index) => {
            const direction = getPromptDirection(line);
            return <div key={index} className="whitespace-pre-wrap" dir={direction} style={{direction, textAlign:'right', unicodeBidi:'plaintext', fontFamily: direction === 'rtl' ? "'Amiri Quran', serif" : "'Times New Roman', Times, serif", fontSize: direction === 'rtl' ? '18pt' : '11pt', lineHeight:1.7}}>{renderMixedScriptText(line)}</div>;
          })}
        </div>
      </div>
      {promptBlock}
    </div>
  ) : <div className="flex-1 min-w-0">{questionLabel}{promptBlock}</div>;
  return <div className="relative mb-2 flex flex-row-reverse items-start gap-3">
    {question.illustrationUrl && <div className="w-[32%] shrink-0 flex justify-center"><img src={question.illustrationUrl} alt="Ilustrasi soal" className="w-full max-h-[48mm] object-contain object-top" /></div>}
    {statementBlock}
  </div>;
};

interface ExamPaperViewProps {
  data: ExamData;
  selectedGrade: GradeLevel | 'semua';
  onChangeGrade: (grade: GradeLevel | 'semua') => void;
  showAnswerKey: boolean;
  onToggleAnswerKey: () => void;
  onChangeMcLayout: (layout: MultipleChoiceLayout) => void;
  onChangePaperSize: (size: PaperSize) => void;
  onRequestSaveToDrive: () => void;
  onPrint: () => void;
}

export const ExamPaperView: React.FC<ExamPaperViewProps> = ({
  data,
  selectedGrade,
  onChangeGrade,
  showAnswerKey,
  onToggleAnswerKey,
  onChangeMcLayout,
  onChangePaperSize,
  onRequestSaveToDrive,
  onPrint,
}) => {
  const [margins, setMargins] = useState({ top: 10, right: 20, bottom: 20, left: 20 });
  const [questionMode, setQuestionMode] = useState<'standar' | 'koran'>('standar');
  const updateMargin = (side: keyof typeof margins, value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    setMargins((current) => ({ ...current, [side]: Math.min(40, Math.max(0, parsed)) }));
  };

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

  const renderSectionHeader = (
    type: 'pilihan_ganda' | 'isian_singkat' | 'essay'
  ) => {
    const sec = data.sections[type];
    return (
      <div className="exam-section-heading font-latin-exam mb-[1.5em] mt-0">
        {type === 'pilihan_ganda' && (
          <div className="section-divider-rule mb-2" aria-hidden="true" />
        )}
        <h2 className="text-[11pt] font-bold text-black text-left" dir="ltr">
          {sec.label} {sec.title}
        </h2>
        <p className="italic text-[11pt] text-black mt-0.5 text-left" dir="ltr">{sec.instruction}</p>
      </div>
    );
  };

  return (
    <div className="w-full">
      {/* Workspace Sub-Toolbar (Hidden on Print) */}
      <div className="no-print max-w-[1160px] mx-auto mb-6 bg-white border border-[#DCE4E0] rounded-lg px-5 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#42554D]">
            <span className="font-semibold text-[#14211C]">
              Naskah Ujian ({data.paperSize === 'F4' ? 'F4 · 215×330mm' : 'A4 · 210×297mm'})
            </span>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#344A40]">
              Filter kelas
              <select
                value={selectedGrade}
                onChange={(event) => onChangeGrade(event.target.value === 'semua' ? 'semua' : Number(event.target.value) as GradeLevel)}
                className="px-3 py-1.5 rounded-md border border-[#CFDAD4] bg-white text-[#14211C] font-medium"
                aria-label="Filter penyusunan naskah berdasarkan kelas"
              >
                <option value="semua">Semua kelas</option>
                <option value="3">Kelas 3</option>
                <option value="4">Kelas 4</option>
                <option value="5">Kelas 5</option>
                <option value="6">Kelas 6</option>
              </select>
            </label>
            <span aria-hidden="true" className="text-[#C2CEC8]">·</span>
            <span>Margin (mm)</span>
            {([
              ['top', 'Atas'], ['right', 'Kanan'], ['bottom', 'Bawah'], ['left', 'Kiri'],
            ] as const).map(([side, label]) => (
              <label key={side} className="inline-flex items-center gap-1 text-xs text-[#344A40]">
                {label}
                <input type="number" min="0" max="40" step="1" value={margins[side]}
                  onChange={(event) => updateMargin(side, event.target.value)}
                  className="w-14 px-1.5 py-1 rounded border border-[#CFDAD4] bg-white text-[#14211C]"
                  aria-label={"Margin " + label.toLowerCase() + " dalam milimeter"} />
              </label>
            ))}
            <span aria-hidden="true" className="text-[#C2CEC8]">·</span>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#344A40]">
              Mode soal
              <select value={questionMode} onChange={(event) => setQuestionMode(event.target.value as 'standar' | 'koran')}
                className="px-2 py-1.5 rounded-md border border-[#CFDAD4] bg-white text-[#14211C]">
                <option value="standar">Standar</option>
                <option value="koran">Koran (2 kolom)</option>
              </select>
            </label>
            <span>Amiri Quran 18pt (RTL)</span>
            <span aria-hidden="true" className="text-[#C2CEC8]">·</span>
            <span>Times New Roman 12pt</span>
            <span aria-hidden="true" className="text-[#C2CEC8]">·</span>
            <span className="font-ui-mono text-xs text-[#14211C] font-medium">
              {totalQuestions} soal / {totalPoints} poin
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Paper size toggle: A4 vs F4 */}
            <div
              className="mobile-compact-toggle flex items-center gap-1 p-0.5 bg-[#EEF2F0] border border-[#DCE4E0] rounded-md"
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
                  Kertas {size}
                </button>
              ))}
            </div>

            {/* Multiple-choice layout switch */}
            <div
              className="mobile-compact-toggle flex items-center gap-1 p-0.5 bg-[#EEF2F0] border border-[#DCE4E0] rounded-md"
              role="group"
              aria-label="Tata letak opsi pilihan ganda"
            >
              <button
                type="button"
                onClick={() => onChangeMcLayout('single_row')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  data.mcOptionLayout === 'single_row'
                    ? 'bg-white text-[#14211C] shadow-xs'
                    : 'text-[#4F635B] hover:text-[#14211C]'
                }`}
              >
                1 Baris (أ–د)
              </button>
              <button
                type="button"
                onClick={() => onChangeMcLayout('two_rows')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  data.mcOptionLayout === 'two_rows'
                    ? 'bg-white text-[#14211C] shadow-xs'
                    : 'text-[#4F635B] hover:text-[#14211C]'
                }`}
              >
                Susun 2 (أ·ج / ب·د)
              </button>
            </div>
          </div>
        </div>

        {/* Action Row */}
        <div className="pt-2.5 border-t border-[#EEF3F0] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onToggleAnswerKey}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAnswerKey
                ? 'bg-[#FFF7ED] border-[#E0A46A] text-[#9A4D0D]'
                : 'bg-white border-[#D0DCD6] text-[#283B33] hover:bg-[#F5F8F6]'
            }`}
          >
            {showAnswerKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showAnswerKey ? 'Sembunyikan Kunci Jawaban' : 'Tampilkan Kunci Jawaban'}
          </button>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRequestSaveToDrive}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D0DCD6] bg-white text-[#283B33] hover:bg-[#F5F8F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              Simpan ke Drive
            </button>


            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0E6B47] text-white hover:bg-[#0A5437] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Unduh PDF ({data.paperSize})
            </button>
          </div>
        </div>
      </div>

      {/* Printable A4 / F4 Exam Sheet */}
      <div className="print-only-container flex justify-center overflow-x-auto pb-10">
        <article
          className={`exam-paper-sheet ${
            data.paperSize === 'F4' ? 'paper-f4' : 'paper-a4'
          }`}
          style={{
            padding: margins.top + 'mm ' + margins.right + 'mm ' + margins.bottom + 'mm ' + margins.left + 'mm',
            minHeight: data.paperSize === 'F4' ? '330mm' : '297mm',
            width: data.paperSize === 'F4' ? '215mm' : '210mm',
          }}
        >
          <div>
          <ExamHeaderKop
            kop={data.kop}
            identity={data.identity}
            totalQuestions={totalQuestions}
            totalPoints={totalPoints}
            generalInstructions={data.generalInstructions}
            documentSubtitle={showAnswerKey ? 'Naskah + Kunci Jawaban' : undefined}
            showInstructions={true}
          />
          </div>
          <div
            className={`exam-question-flow ${questionMode === 'koran' ? 'exam-question-flow-newspaper' : 'exam-question-flow-standard'}`}
            style={{
              paddingTop: '0mm',
              paddingBottom: '0mm',
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
              minHeight: '100%',
              boxSizing: 'border-box',
              minHeight: '100%',
              boxSizing: 'border-box',
            }}
          >
          {/* Empty state if admin unchecked all questions */}
          {totalQuestions === 0 && (
            <div className="font-latin-exam text-center py-14 border border-dashed border-neutral-300 text-neutral-600">
              Belum ada soal aktif yang dimasukkan ke dalam naskah ujian. Buka Panel Admin untuk
              mengaktifkan atau menambahkan soal.
            </div>
          )}

          {/* ================= BAGIAN A: PILIHAN GANDA ================= */}
          {pgQuestions.length > 0 && (
            <section className="mb-6">
              {renderSectionHeader('pilihan_ganda')}

              <div dir="rtl" className="exam-question-list exam-question-list-multiple-choice">
                {pgQuestions.map((q: Question, idx: number) => {
                  // Pilihan د hanya ditampilkan jika teksnya diisi.
                  const filledOptions = (q.options || []).filter(
                    (option) => Boolean((option.text || '').trim())
                  );
                  const orderedOptions = filledOptions.length
                    ? orderOptionsForLayout(filledOptions, data.mcOptionLayout)
                    : [];
                  const optionGridClass =
                    data.mcOptionLayout === 'single_row'
                      ? orderedOptions.length === 3
                        ? 'grid-cols-3 gap-x-5 gap-y-[1.5em]'
                        : 'grid-cols-4 gap-x-4 gap-y-[1.5em]'
                      : 'grid-cols-2 gap-x-8 gap-y-[1em]';

                  return (
                    <div key={q.id} className="exam-question-item exam-question-multiple-choice relative">
                      {renderQuestionContext(q, idx + 1, data.numberingMode, (
                        <div className="font-arabic-exam">
                          <p dir={getPromptDirection(q.promptArabic)} style={{ direction: getPromptDirection(q.promptArabic), unicodeBidi: getPromptDirection(q.promptArabic) === "ltr" ? "normal" : "plaintext", display: "block", textAlign: "right", margin: 0, fontFamily: q.promptFontFamily === "Times New Roman" ? "Times New Roman" : "Amiri Quran", fontSize: `${q.promptFontSize || 18}pt`, lineHeight: 1.85 }}>{q.promptHtml ? <span dangerouslySetInnerHTML={{ __html: normalizePromptHtml(q.promptHtml) }} /> : renderMixedScriptText(q.promptArabic)}</p>
                          {q.promptNoteLatin && <p dir="ltr" className="font-latin-exam text-neutral-700 text-right mt-0.5">({q.promptNoteLatin})</p>}
                        </div>
                      ))}
                      

                      {/* RTL Options Grid: Single Row (أ ب ج د) or Stacked 2 (Top: أ & ج, Bottom: ب & د) */}
                      {orderedOptions.length > 0 && (
                        <div className={`grid ${optionGridClass} pr-9 mt-[0.75em] font-arabic-exam`}>
                          {orderedOptions.map((opt, optionIndex) => {
                            const isCorrect = showAnswerKey && q.answerKey === opt.key;
                            const expandLastOption =
                              data.mcOptionLayout !== 'single_row' &&
                              orderedOptions.length === 3 &&
                              optionIndex === 2;
                            return (
                              <div
                                key={opt.key}
                                className={`flex items-baseline gap-1.5 px-1.5 py-0.5 rounded ${expandLastOption ? 'col-span-2' : ''} ${
                                  isCorrect
                                    ? 'bg-[#ECFDF5] border border-[#0E6B47]'
                                    : ''
                                }`}
                              >
                                <span className="font-normal shrink-0">{opt.key}.</span>
                                <span
                                  dir={getPromptDirection(opt.text)}
                                  style={{
                                    direction: getPromptDirection(opt.text),
                                    unicodeBidi: "isolate",
                                    display: "inline-block",
                                    textAlign: "right",
                                    whiteSpace: "pre-wrap",
                                    fontFamily: getPromptDirection(opt.text) === "rtl" ? "'Amiri Quran', 'Amiri', serif" : "'Times New Roman', Times, serif",
                                    fontSize: getPromptDirection(opt.text) === "rtl" ? "18pt" : "11pt",
                                    lineHeight: 1.85,
                                    fontKerning: "normal",
                                    fontVariantLigatures: "normal",
                                  }}
                                >{opt.html ? <span dangerouslySetInnerHTML={{ __html: normalizePromptHtml(opt.html) }} /> : renderMixedScriptText(opt.text)}</span>
                                {isCorrect && (
                                  <span
                                    dir="ltr"
                                    className="font-latin-exam text-[9pt] font-bold text-[#0E6B47] mr-auto whitespace-nowrap"
                                  >
                                    [Kunci]
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Inline Explanation when Show Answer Key is active */}
                      {showAnswerKey && q.explanationLatin && (
                        <div
                          dir="ltr"
                          className="mt-2 ml-2 mr-9 px-3 py-1.5 bg-[#FFFBF5] border border-[#E8C8A0] rounded font-latin-exam text-[11pt] text-[#3B2A18]"
                        >
                          <span className="font-bold">Pembahasan ({data.scores.pilihan_ganda} poin): </span>
                          {q.explanationLatin}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* ================= BAGIAN B: ISIAN SINGKAT ================= */}
          {isianQuestions.length > 0 && (
            <section className="mb-6">
              {renderSectionHeader('isian_singkat')}

              <div dir="rtl" className="exam-question-list">
                {isianQuestions.map((q: Question, idx: number) => (
                  <div key={q.id} className="exam-question-item relative">
                    {renderQuestionContext(q, idx + 1, data.numberingMode)}
                    <div className="flex items-baseline gap-2.5 font-arabic-exam">
                      {!(q.illustrationUrl || (q.statements || '').trim()) && (
                        <span className="font-normal shrink-0 min-w-[28px] text-right">
                          {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                        </span>
                      )}
                      
                      <div className="flex-1">
                        <p dir={getPromptDirection(q.promptArabic)} className="m-0" style={{ fontFamily: q.promptFontFamily || "Amiri Quran", fontSize: `${q.promptFontSize || 18}pt`, direction: getPromptDirection(q.promptArabic), unicodeBidi: "plaintext", textAlign: getPromptDirection(q.promptArabic) === "ltr" ? "left" : "right" }}>{q.promptHtml ? <span dangerouslySetInnerHTML={{ __html: normalizePromptHtml(q.promptHtml) }} /> : renderMixedScriptText(q.promptArabic)}</p>
                      </div>
                    </div>

                    {showAnswerKey ? (
                      <div className="pr-9 mt-1.5 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-4 bg-[#ECFDF5] border border-[#0E6B47] rounded px-3 py-1">
                          <span className="font-arabic-exam text-[#0A4D33]">
                            الجَوَابُ: {renderMixedScriptText(q.answerKey)}
                          </span>
                          <span dir="ltr" className="font-latin-exam text-[10pt] font-bold text-[#0E6B47] shrink-0">
                            Kunci · {data.scores.isian_singkat} poin
                          </span>
                        </div>
                        {q.explanationLatin && (
                          <div
                            dir="ltr"
                            className="px-3 py-1 bg-[#FFFBF5] border border-[#E8C8A0] rounded font-latin-exam text-[11pt] text-[#3B2A18]"
                          >
                            <span className="font-bold">Catatan: </span>
                            {q.explanationLatin}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="pr-9 mt-1 flex items-end gap-2">
                        <span className="font-arabic-exam text-[16pt] text-neutral-700 shrink-0">
                          الجَوَابُ:
                        </span>
                        <div className="flex-1 answer-line-dotted mb-2" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ================= BAGIAN C: ESSAY (URAIAN) ================= */}
          {essayQuestions.length > 0 && (
            <section className="mb-8">
              {renderSectionHeader('essay')}

              <div dir="rtl" className="exam-question-list">
                {essayQuestions.map((q: Question, idx: number) => (
                  <div key={q.id} className="exam-question-item relative">
                    {renderQuestionContext(q, idx + 1, data.numberingMode)}
                    <div className="flex items-baseline gap-2.5 font-arabic-exam">
                      {!(q.illustrationUrl || (q.statements || '').trim()) && (
                        <span className="font-normal shrink-0 min-w-[28px] text-right">
                          {formatArabicQuestionNumber(idx + 1, data.numberingMode)}
                        </span>
                      )}
                      
                      <div className="flex-1">
                        <p dir={getPromptDirection(q.promptArabic)} className="m-0" style={{ fontFamily: q.promptFontFamily || "Amiri Quran", fontSize: `${q.promptFontSize || 18}pt`, direction: getPromptDirection(q.promptArabic), unicodeBidi: "plaintext", textAlign: getPromptDirection(q.promptArabic) === "ltr" ? "left" : "right" }}>{q.promptHtml ? <span dangerouslySetInnerHTML={{ __html: normalizePromptHtml(q.promptHtml) }} /> : renderMixedScriptText(q.promptArabic)}</p>
                      </div>
                    </div>

                    {showAnswerKey ? (
                      <div className="pr-9 mt-2 space-y-1.5">
                        <div className="bg-[#ECFDF5] border border-[#0E6B47] rounded px-3.5 py-2">
                          <div dir="ltr" className="font-latin-exam text-[10pt] font-bold text-[#0E6B47] mb-1">
                            Kunci Jawaban Essay ({data.scores.essay} poin):
                          </div>
                          <div className="font-arabic-exam text-[#0A4D33]">{renderMixedScriptText(q.answerKey)}</div>
                        </div>
                        {q.explanationLatin && (
                          <div
                            dir="ltr"
                            className="px-3 py-1.5 bg-[#FFFBF5] border border-[#E8C8A0] rounded font-latin-exam text-[11pt] text-[#3B2A18]"
                          >
                            <span className="font-bold">Pedoman Penskoran: </span>
                            {q.explanationLatin}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="pr-9 mt-2 space-y-1">
                        <div className="answer-line-dotted" />
                        <div className="answer-line-dotted" />
                        <div className="answer-line-dotted" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Closing Arabic Greeting & Teacher Score Table */}
          {totalQuestions > 0 && (
            <footer className="exam-paper-footer pt-3 border-t border-neutral-300 flex flex-col items-stretch gap-3">
              <div className="text-center self-end w-full">
                <p dir="rtl" className="font-arabic-exam text-[18pt] m-0 leading-snug">
                  مَعَ النَّجَاحِ وَالتَّوْفِيقِ
                </p>
                <p className="font-latin-exam text-[11pt] italic text-neutral-600 mt-3 mb-0">
                  Selamat Mengerjakan
                </p>
              </div>
              <div className="font-latin-exam text-[11pt] text-neutral-700 self-stretch mt-4 flex justify-center">
                <table className="exam-score-table border-collapse text-center" style={{ border: "1px solid #333333", borderCollapse: "collapse", minWidth: "620px" }}>
                  <thead>
                    <tr className="bg-neutral-50">
                      <th className="px-3 py-1 font-bold" style={{ border: "1px solid #333333" }}>Bagian A</th>
                      <th className="px-3 py-1 font-bold" style={{ border: "1px solid #333333" }}>Bagian B</th>
                      <th className="px-3 py-1 font-bold" style={{ border: "1px solid #333333" }}>Bagian C</th>
                      <th className="px-3 py-1 font-bold" style={{ border: "1px solid #333333" }}>Total Nilai</th>
                      <th className="px-3 py-1 font-bold" style={{ border: "1px solid #333333" }}>Paraf Guru</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-3 py-3 text-neutral-400" style={{ border: "1px solid #333333" }}>
                        / {pgSubtotal}
                      </td>
                      <td className="px-3 py-3 text-neutral-400" style={{ border: "1px solid #333333" }}>
                        / {isianSubtotal}
                      </td>
                      <td className="px-3 py-3 text-neutral-400" style={{ border: "1px solid #333333" }}>
                        / {essaySubtotal}
                      </td>
                      <td className="px-3 py-3 text-neutral-400" style={{ border: "1px solid #333333" }}>
                        / {totalPoints}
                      </td>
                      <td className="px-4 py-3" style={{ border: "1px solid #333333" }} />
                    </tr>
                  </tbody>
                </table>
              </div>


            </footer>
          )}
          </div>
        </article>
      </div>
    </div>
  );
};
