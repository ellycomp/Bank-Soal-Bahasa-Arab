import { PaperSize } from '../types/exam';

/**
 * Export with the browser's native print engine instead of html2canvas.
 * html2canvas rasterizes Arabic text and can lose Arabic glyph shaping,
 * ligatures and harakat positioning. Native printing preserves the browser's
 * Arabic text shaping and produces a crisp PDF.
 */
export async function downloadExamElementAsPdf(
  element: HTMLElement,
  paperSize: PaperSize,
  filename: string
): Promise<void> {
  if (!element.isConnected) {
    throw new Error('Lembar soal tidak ditemukan pada halaman.');
  }

  await document.fonts.ready;

  const previousTitle = document.title;
  const pageSize = paperSize === 'F4' ? '215mm 330mm' : '210mm 297mm';
  const styleId = 'native-pdf-export-page-style';
  let pageStyle = document.getElementById(styleId) as HTMLStyleElement | null;

  if (!pageStyle) {
    pageStyle = document.createElement('style');
    pageStyle.id = styleId;
    document.head.appendChild(pageStyle);
  }

  pageStyle.textContent = `
    @media print {
      @page {
        size: ${pageSize} portrait;
        margin: 12mm 14mm 14mm 14mm;
      }
      html, body {
        background: #fff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .print-only-container {
        display: block !important;
        overflow: visible !important;
        width: 100% !important;
        max-width: none !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .exam-paper-sheet {
        width: 100% !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
      }
      .font-arabic-exam, .font-arabic-inline {
        direction: rtl !important;
        unicode-bidi: isolate !important;
        font-feature-settings: "kern" 1, "liga" 1, "calt" 1 !important;
        text-rendering: optimizeLegibility !important;
      }
    }
  `;

  // The browser uses this title as the suggested PDF filename.
  document.title = filename.replace(/\\.pdf$/i, '');

  try {
    // Allow the print stylesheet and title to be applied before opening print.
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => resolve())
    );
    window.print();
  } finally {
    document.title = previousTitle;
  }
}
