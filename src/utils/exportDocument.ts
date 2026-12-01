import { ExamData, PaperSize } from '../types/exam';
import { formatArabicQuestionNumber, orderOptionsForLayout } from './arabic';

function getTextDirection(text: string): 'rtl' | 'ltr' {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text) ? 'rtl' : 'ltr';
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function urlToBase64DataUrl(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  try {
    const response = await fetch(url);
    if (!response.ok) return '';
    const blob = await response.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

export function getPaperDimensionsLabel(paperSize: PaperSize): string {
  return paperSize === 'F4' ? 'F4 / Folio (215 × 330 mm)' : 'A4 (210 × 297 mm)';
}

/**
 * Injects dynamic @page size rule so browser Print / Save as PDF matches A4 or F4 accurately.
 */
export function applyPrintPaperSize(paperSize: PaperSize): void {
  const styleId = 'dynamic-exam-paper-size';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  const pageRule = paperSize === 'F4' ? '215mm 330mm' : '210mm 297mm';
  styleEl.textContent = `@media print { @page { size: ${pageRule}; margin: 12mm 14mm 14mm 14mm; } }`;
}

/**
 * Generates a Word-compatible HTML document (.doc / Google Docs upload) with embedded base64 logos,
 * exact A4 or F4 dimensions, Amiri Quran 18pt RTL questions, and Times New Roman 12pt Latin.
 */
export async function buildWordDocumentHtml(
  data: ExamData,
  options: { includeAnswerKey: boolean; answerKeyOnly?: boolean }
): Promise<string> {
  const [leftLogoData, rightLogoData] = await Promise.all([
    urlToBase64DataUrl(data.kop.leftLogoUrl),
    urlToBase64DataUrl(data.kop.rightLogoUrl),
  ]);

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

  const pageSizeCss =
    data.paperSize === 'F4' ? '21.5cm 33.0cm' : '21.0cm 29.7cm';

  const subtitle = options.answerKeyOnly
    ? `Kunci Jawaban & Pedoman Penskoran — ${data.identity.examTitle}`
    : options.includeAnswerKey
    ? `Naskah + Kunci Jawaban — ${data.identity.examTitle}`
    : data.identity.examTitle;

  const kopHtml = `
    <table style="width:100%; border-collapse:collapse; margin-bottom:6pt;">
      <tr>
        <td style="width:18%; text-align:center; vertical-align:middle;">
          ${leftLogoData ? `<img src="${leftLogoData}" width="78" height="78" style="width:78px;height:78px;" />` : ''}
        </td>
        <td style="width:64%; text-align:center; vertical-align:middle; font-family:'Times New Roman', serif; color:#595959; line-height:1.22;">
          <div style="font-size:12.5pt; text-transform:uppercase;">${escapeHtml(data.kop.yayasanName)}</div>
          <div style="font-size:15.5pt; font-weight:bold; text-transform:uppercase; margin-top:1pt;">${escapeHtml(data.kop.schoolName)}</div>
          <div style="font-size:10.5pt;">NPSN: ${escapeHtml(data.kop.npsn)} &nbsp;|&nbsp; Akreditasi: ${escapeHtml(data.kop.akreditasi)}</div>
          <div style="font-size:10pt;">${escapeHtml(data.kop.addressLine1)}</div>
          <div style="font-size:10pt;">${escapeHtml(data.kop.addressLine2)}</div>
          <div style="font-size:10pt;">Kode Pos ${escapeHtml(data.kop.postalCode)} &nbsp; e-mail: ${escapeHtml(data.kop.email)} &nbsp; WA ${escapeHtml(data.kop.whatsapp)}</div>
          <div style="font-size:10pt;">Website Sekolah : ${escapeHtml(data.kop.website)}</div>
        </td>
        <td style="width:18%; text-align:center; vertical-align:middle;">
          ${rightLogoData ? `<img src="${rightLogoData}" width="66" height="80" style="width:66px;height:80px;" />` : ''}
        </td>
      </tr>
    </table>
    <div style="border-top:2.5pt solid #595959; border-bottom:1pt solid #595959; height:3pt; margin-bottom:10pt;"></div>
    <div style="text-align:center; font-family:'Times New Roman', serif; margin-bottom:10pt;">
      <div style="font-size:13.5pt; font-weight:bold; color:#000000;">${escapeHtml(subtitle)}</div>
      <div style="font-size:12pt; color:#000000;">Tahun Ajaran ${escapeHtml(data.identity.academicYear)} &middot; Semester ${escapeHtml(data.identity.semester)}</div>
    </div>
    <table style="width:100%; border-collapse:collapse; font-family:'Times New Roman', serif; font-size:12pt; margin-bottom:12pt;">
      <tr>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt; width:19%;">Mata Pelajaran</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 3pt; width:2%; text-align:center;">:</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt; width:31%;">${escapeHtml(data.identity.subject)}</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt; width:21%;">Kelas</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 3pt; width:2%; text-align:center;">:</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt; width:25%;">${escapeHtml(data.identity.className)}</td>
      </tr>
      <tr>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">Hari/Tanggal</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 3pt; text-align:center;">:</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">${escapeHtml(data.identity.dayDate)}</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">Waktu</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 3pt; text-align:center;">:</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">${escapeHtml(data.identity.duration)}</td>
      </tr>
      <tr>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">Nama</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 3pt; text-align:center;">:</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">.......................................</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">Jumlah Soal/Poin</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 3pt; text-align:center;">:</td>
        <td style="border:0.75pt solid #bfbfbf; padding:3pt 6pt;">${totalQuestions} soal / ${totalPoints} poin</td>
      </tr>
    </table>
  `;

  let bodyContent = '';

  if (options.answerKeyOnly) {
    // Dedicated Kunci Jawaban Document
    bodyContent += `
      <h3 style="font-family:'Times New Roman', serif; font-size:12pt; font-weight:bold; margin:8pt 0 4pt 0;">
        Rekapitulasi Skor (${totalQuestions} Soal / ${totalPoints} Poin)
      </h3>
      <table style="width:100%; border-collapse:collapse; font-family:'Times New Roman', serif; font-size:11.5pt; margin-bottom:14pt;">
        <tr style="background:#f3f4f6;">
          <th style="border:0.75pt solid #666; padding:4pt 6pt; text-align:left;">Jenis Soal</th>
          <th style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">Jumlah</th>
          <th style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">Bobot</th>
          <th style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">Total Poin</th>
        </tr>
        <tr>
          <td style="border:0.75pt solid #666; padding:4pt 6pt;">${escapeHtml(data.sections.pilihan_ganda.label)} ${escapeHtml(data.sections.pilihan_ganda.title)}</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">${pgQuestions.length}</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">${data.scores.pilihan_ganda} poin</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center; font-weight:bold;">${pgSubtotal} poin</td>
        </tr>
        <tr>
          <td style="border:0.75pt solid #666; padding:4pt 6pt;">${escapeHtml(data.sections.isian_singkat.label)} ${escapeHtml(data.sections.isian_singkat.title)}</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">${isianQuestions.length}</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">${data.scores.isian_singkat} poin</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center; font-weight:bold;">${isianSubtotal} poin</td>
        </tr>
        <tr>
          <td style="border:0.75pt solid #666; padding:4pt 6pt;">${escapeHtml(data.sections.essay.label)} ${escapeHtml(data.sections.essay.title)}</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">${essayQuestions.length}</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center;">${data.scores.essay} poin</td>
          <td style="border:0.75pt solid #666; padding:4pt 6pt; text-align:center; font-weight:bold;">${essaySubtotal} poin</td>
        </tr>
      </table>
    `;

    if (pgQuestions.length > 0) {
      bodyContent += `
        <h3 style="font-family:'Times New Roman', serif; font-size:12pt; font-weight:bold; margin:10pt 0 4pt 0;">
          ${escapeHtml(data.sections.pilihan_ganda.label)} Kunci Jawaban ${escapeHtml(data.sections.pilihan_ganda.title)} (${data.scores.pilihan_ganda} poin / soal)
        </h3>
        <table style="width:100%; border-collapse:collapse; margin-bottom:12pt;">
          <tr style="background:#f3f4f6; font-family:'Times New Roman', serif; font-size:11.5pt;">
            <th style="border:0.75pt solid #666; padding:4pt; width:10%;">No</th>
            <th style="border:0.75pt solid #666; padding:4pt; width:10%;">Kunci</th>
            <th style="border:0.75pt solid #666; padding:4pt; width:35%; text-align:right;">Jawaban Arab</th>
            <th style="border:0.75pt solid #666; padding:4pt; text-align:left;">Keterangan</th>
          </tr>
          ${pgQuestions
            .map((q, idx) => {
              const matched = q.options?.find((o) => o.key === q.answerKey);
              return `
                <tr>
                  <td style="border:0.75pt solid #666; padding:3pt; text-align:center; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least;">${escapeHtml(formatArabicQuestionNumber(idx + 1, data.numberingMode))}</td>
                  <td style="border:0.75pt solid #666; padding:3pt; text-align:center; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; font-weight:bold; color:#0E6B47;">${escapeHtml(q.answerKey)}</td>
                  <td dir="rtl" style="border:0.75pt solid #666; padding:3pt 6pt; text-align:right; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least;">${escapeHtml(matched?.text || q.answerKey)}</td>
                  <td style="border:0.75pt solid #666; padding:4pt 6pt; font-family:'Times New Roman', serif; font-size:11pt;">${escapeHtml(q.explanationLatin)}</td>
                </tr>
              `;
            })
            .join('')}
        </table>
      `;
    }

    if (isianQuestions.length > 0) {
      bodyContent += `
        <h3 style="font-family:'Times New Roman', serif; font-size:12pt; font-weight:bold; margin:10pt 0 4pt 0;">
          ${escapeHtml(data.sections.isian_singkat.label)} Kunci Jawaban ${escapeHtml(data.sections.isian_singkat.title)} (${data.scores.isian_singkat} poin / soal)
        </h3>
        <table style="width:100%; border-collapse:collapse; margin-bottom:12pt;">
          <tr style="background:#f3f4f6; font-family:'Times New Roman', serif; font-size:11.5pt;">
            <th style="border:0.75pt solid #666; padding:4pt; width:10%;">No</th>
            <th style="border:0.75pt solid #666; padding:4pt; width:42%; text-align:right;">Jawaban Arab</th>
            <th style="border:0.75pt solid #666; padding:4pt; text-align:left;">Catatan</th>
          </tr>
          ${isianQuestions
            .map(
              (q, idx) => `
              <tr>
                <td style="border:0.75pt solid #666; padding:3pt; text-align:center; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least;">${escapeHtml(formatArabicQuestionNumber(idx + 1, data.numberingMode))}</td>
                <td dir="rtl" style="border:0.75pt solid #666; padding:3pt 6pt; text-align:right; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; font-weight:bold; color:#0E6B47;">${escapeHtml(q.answerKey)}</td>
                <td style="border:0.75pt solid #666; padding:4pt 6pt; font-family:'Times New Roman', serif; font-size:11pt;">${escapeHtml(q.explanationLatin)}</td>
              </tr>
            `
            )
            .join('')}
        </table>
      `;
    }

    if (essayQuestions.length > 0) {
      bodyContent += `
        <h3 style="font-family:'Times New Roman', serif; font-size:12pt; font-weight:bold; margin:10pt 0 4pt 0;">
          ${escapeHtml(data.sections.essay.label)} Kunci Jawaban ${escapeHtml(data.sections.essay.title)} (${data.scores.essay} poin / soal)
        </h3>
        ${essayQuestions
          .map(
            (q, idx) => `
            <div style="border:0.75pt solid #666; padding:6pt 8pt; margin-bottom:8pt;">
              <div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; text-align:right;">
                <strong>${escapeHtml(formatArabicQuestionNumber(idx + 1, data.numberingMode))}</strong> ${q.promptHtml ? q.promptHtml : escapeHtml(q.promptArabic)}
              </div>
              <div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; color:#0E6B47; text-align:right; margin-top:4pt;">
                ${escapeHtml(q.answerKey)}
              </div>
              <div style="font-family:'Times New Roman', serif; font-size:11pt; margin-top:4pt;">
                <strong>Pedoman Penskoran (${data.scores.essay} poin):</strong> ${escapeHtml(q.explanationLatin)}
              </div>
            </div>
          `
          )
          .join('')}
      `;
    }
  } else {
    // Full Exam Sheet
    const instructionsHtml =
      data.generalInstructions.length > 0
        ? `
          <div style="border-top:2.5pt solid #595959; height:0; margin:7pt 0 8pt 0; font-size:0; line-height:0;"></div>
          <div style="font-family:'Times New Roman', serif; font-size:12pt; margin-bottom:12pt;">
            <div style="font-weight:bold; margin-bottom:3pt;">PETUNJUK:</div>
            <ol style="margin:0; padding-left:20pt;">
              ${data.generalInstructions
                .map((line) => `<li style="margin-bottom:2pt;">${escapeHtml(line)}</li>`)
                .join('')}
            </ol>
          </div>
        `
        : '';

    bodyContent += instructionsHtml;

    // A. Pilihan Ganda
    if (pgQuestions.length > 0) {
      bodyContent += `
        <div style="border-top:0.75pt solid #777777; height:0; margin:10pt 0 8pt 0; font-size:0; line-height:0;"></div>
        <div style="font-family:'Times New Roman', serif; font-size:12pt; margin-top:10pt; margin-bottom:6pt;">
          <div><strong>${escapeHtml(data.sections.pilihan_ganda.label)} ${escapeHtml(data.sections.pilihan_ganda.title)}</strong> <span style="font-size:10.5pt; color:#444;">(${pgQuestions.length} soal &times; ${data.scores.pilihan_ganda} poin = ${pgSubtotal} poin)</span></div>
          <div style="font-style:italic;">${escapeHtml(data.sections.pilihan_ganda.instruction)}</div>
        </div>
      `;

      pgQuestions.forEach((q, idx) => {
        const orderedOpts = q.options
          ? orderOptionsForLayout(q.options, data.mcOptionLayout)
          : [];
        let optionsTable = '';

        if (orderedOpts.length > 0) {
          if (data.mcOptionLayout === 'single_row') {
            const colWidth = orderedOpts.length === 3 ? '33%' : '25%';
            optionsTable = `
              <table dir="rtl" style="width:94%; margin-right:24pt; border-collapse:collapse; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least;">
                <tr>
                  ${orderedOpts
                    .map((opt) => {
                      const isCorrect = options.includeAnswerKey && q.answerKey === opt.key;
                      return `<td dir="${getTextDirection(opt.text)}" style="direction:${getTextDirection(opt.text)}; unicode-bidi:plaintext; width:${colWidth}; text-align:right; padding:2pt 4pt; font-family:'Amiri Quran','Arial',serif; font-size:18pt; line-height:2.2; ${isCorrect ? 'background:#ECFDF5; font-weight:bold; color:#0E6B47;' : ''}"><span style="font-weight:normal;">${escapeHtml(opt.key)}.</span> ${opt.html || escapeHtml(opt.text)}${isCorrect ? ' &#10003;' : ''}</td>`;
                    })
                    .join('')}
                </tr>
              </table>
            `;
          } else {
            // Two rows: Top row = أ (right) & ج (left), Bottom row = ب (right) & د (left)
            const row1 = orderedOpts.slice(0, 2);
            const row2 = orderedOpts.slice(2, 4);
            const renderCell = (opt?: { key: string; text: string; html?: string }) => {
              if (!opt) return '<td style="width:50%;"></td>';
              const isCorrect = options.includeAnswerKey && q.answerKey === opt.key;
              return `<td dir="${getTextDirection(opt.text)}" style="direction:${getTextDirection(opt.text)}; unicode-bidi:plaintext; width:50%; text-align:right; padding:2pt 6pt; font-family:'Amiri Quran','Arial',serif; font-size:18pt; line-height:2.2; ${isCorrect ? 'background:#ECFDF5; font-weight:bold; color:#0E6B47;' : ''}"><span style="font-weight:normal;">${escapeHtml(opt.key)}.</span> ${opt.html || escapeHtml(opt.text)}${isCorrect ? ' &#10003;' : ''}</td>`;
            };
            optionsTable = `
              <table dir="rtl" style="width:94%; margin-right:24pt; border-collapse:separate; border-spacing:0 1em; font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least;">
                <tr>${renderCell(row1[0])}${renderCell(row1[1])}</tr>
                ${row2.length > 0 ? `<tr>${renderCell(row2[0])}${renderCell(row2[1])}</tr>` : ''}
              </table>
            `;
          }
        }

        bodyContent += `
          <div style="margin-bottom:8pt;">
            <div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; text-align:right; line-height:2.2; mso-line-height-rule:at-least;">
              <strong>${escapeHtml(formatArabicQuestionNumber(idx + 1, data.numberingMode))}</strong>&nbsp; ${q.promptHtml ? q.promptHtml : escapeHtml(q.promptArabic)}
            </div>
            ${optionsTable}
            ${
              options.includeAnswerKey && q.explanationLatin
                ? `<div style="font-family:'Times New Roman', serif; font-size:11pt; background:#FFFBF5; border:0.5pt solid #E8C8A0; padding:3pt 6pt; margin:4pt 24pt 0 0;"><strong>Kunci (${escapeHtml(q.answerKey)}):</strong> ${escapeHtml(q.explanationLatin)}</div>`
                : ''
            }
          </div>
        `;
      });
    }

    // B. Isian Singkat
    if (isianQuestions.length > 0) {
      bodyContent += `
        <div style="font-family:'Times New Roman', serif; font-size:12pt; margin-top:12pt; margin-bottom:6pt;">
          <div><strong>${escapeHtml(data.sections.isian_singkat.label)} ${escapeHtml(data.sections.isian_singkat.title)}</strong> <span style="font-size:10.5pt; color:#444;">(${isianQuestions.length} soal &times; ${data.scores.isian_singkat} poin = ${isianSubtotal} poin)</span></div>
          <div style="font-style:italic;">${escapeHtml(data.sections.isian_singkat.instruction)}</div>
        </div>
      `;

      isianQuestions.forEach((q, idx) => {
        bodyContent += `
          <div style="margin-bottom:10pt;">
            <div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; text-align:right; line-height:2.2; mso-line-height-rule:at-least;">
              <strong>${escapeHtml(formatArabicQuestionNumber(idx + 1, data.numberingMode))}</strong>&nbsp; ${q.promptHtml ? q.promptHtml : escapeHtml(q.promptArabic)}
            </div>
            ${
              options.includeAnswerKey
                ? `<div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; text-align:right; color:#0E6B47; background:#ECFDF5; padding:2pt 8pt; margin-right:24pt;">الجَوَابُ: ${escapeHtml(q.answerKey)}</div>`
                : `<div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.0; mso-line-height-rule:at-least; text-align:right; margin-right:24pt;">الجَوَابُ: ....................................................................................</div>`
            }
          </div>
        `;
      });
    }

    // C. Essay
    if (essayQuestions.length > 0) {
      bodyContent += `
        <div style="font-family:'Times New Roman', serif; font-size:12pt; margin-top:12pt; margin-bottom:6pt;">
          <div><strong>${escapeHtml(data.sections.essay.label)} ${escapeHtml(data.sections.essay.title)}</strong> <span style="font-size:10.5pt; color:#444;">(${essayQuestions.length} soal &times; ${data.scores.essay} poin = ${essaySubtotal} poin)</span></div>
          <div style="font-style:italic;">${escapeHtml(data.sections.essay.instruction)}</div>
        </div>
      `;

      essayQuestions.forEach((q, idx) => {
        bodyContent += `
          <div style="margin-bottom:12pt;">
            <div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; text-align:right; line-height:2.2; mso-line-height-rule:at-least;">
              <strong>${escapeHtml(formatArabicQuestionNumber(idx + 1, data.numberingMode))}</strong>&nbsp; ${q.promptHtml ? q.promptHtml : escapeHtml(q.promptArabic)}
            </div>
            ${
              options.includeAnswerKey
                ? `<div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least; text-align:right; color:#0E6B47; background:#ECFDF5; padding:4pt 8pt; margin-right:24pt;">${escapeHtml(q.answerKey)}</div>
                   <div style="font-family:'Times New Roman', serif; font-size:11pt; margin:3pt 24pt 0 0;"><strong>Pedoman (${data.scores.essay} poin):</strong> ${escapeHtml(q.explanationLatin)}</div>`
                : `<div dir="rtl" style="margin-right:24pt; margin-top:6pt; line-height:2.1; color:#444;">
                     <div>..................................................................................................................</div>
                     <div>..................................................................................................................</div>
                     <div>..................................................................................................................</div>
                   </div>`
            }
          </div>
        `;
      });
    }

    bodyContent += `
      <div style="text-align:center; margin-top:16pt; border-top:0.75pt solid #999; padding-top:8pt;">
        <div dir="rtl" style="font-family:'Amiri Quran','Arial',serif; mso-bidi-font-family:'Amiri Quran'; font-size:18pt; line-height:2.2; mso-line-height-rule:at-least;">مَعَ النَّجَاحِ وَالتَّوْفِيقِ</div>
        <div style="font-family:'Times New Roman', serif; font-size:10.5pt; font-style:italic; color:#555;">Selamat Mengerjakan</div>
      </div>
    `;
  }

  return `
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(subtitle)}</title>
  <style>
    @page Section1 {
      size: ${pageSizeCss};
      margin: 1.5cm 1.8cm 1.8cm 1.8cm;
      mso-header-margin: 1.0cm;
      mso-footer-margin: 1.0cm;
    }
    div.Section1 {
      page: Section1;
    }
    body {
      font-family: 'Times New Roman', serif;
      font-size: 12pt;
      color: #000000;
      border: none !important;
      outline: none !important;
      background: #ffffff !important;
    }
    /* Hilangkan bingkai/batas area luar yang dapat ditampilkan WPS Office. */
    div.Section1,
    div.Section1 > table,
    div.Section1 table,
    div.Section1 tr,
    div.Section1 td {
      border: none !important;
      outline: none !important;
      box-shadow: none !important;
    }
    /* Arabic typography tuned for Microsoft Word and WPS Office.
       Extra leading prevents harakat (tashkeel) from colliding with adjacent lines. */
    [dir="rtl"] {
      direction: rtl;
      unicode-bidi: embed;
      text-align: right;
      font-family: 'Amiri Quran', 'Arial', serif;
      mso-bidi-font-family: 'Amiri Quran';
      line-height: 2.2;
      mso-line-height-rule: at-least;
    }
    td[dir="rtl"] {
      padding-top: 4pt;
      padding-bottom: 4pt;
      vertical-align: middle;
    }
  </style>
</head>
<body>
  <div class="Section1">
    ${kopHtml}
    ${bodyContent}
  </div>
</body>
</html>
  `.trim();
}

export async function downloadExamAsWord(
  data: ExamData,
  options: { includeAnswerKey: boolean; answerKeyOnly?: boolean }
): Promise<string> {
  const html = await buildWordDocumentHtml(data, options);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const suffix = options.answerKeyOnly
    ? 'Kunci-Jawaban'
    : options.includeAnswerKey
    ? 'Naskah-dan-Kunci'
    : 'Naskah-Soal';
  const safeClass = data.identity.className.replace(/[^a-zA-Z0-9]+/g, '-');
  const filename = `Bahasa-Arab_${safeClass}_${data.paperSize}_${suffix}.doc`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}
