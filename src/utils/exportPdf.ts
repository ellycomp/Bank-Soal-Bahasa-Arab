import { PaperSize } from '../types/exam';

type Html2PdfWorker = {
  set(options: Record<string, unknown>): Html2PdfWorker;
  from(element: HTMLElement): Html2PdfWorker;
  save(): Promise<void>;
};

type Html2PdfFactory = () => Html2PdfWorker;

declare global {
  interface Window {
    html2pdf?: Html2PdfFactory;
  }
}

let libraryPromise: Promise<Html2PdfFactory> | null = null;

function loadHtml2Pdf(): Promise<Html2PdfFactory> {
  if (window.html2pdf) return Promise.resolve(window.html2pdf);
  if (libraryPromise) return libraryPromise;

  libraryPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-html2pdf]');
    const script = existing || document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
    script.async = true;
    script.dataset.html2pdf = 'true';
    script.onload = () => {
      if (window.html2pdf) resolve(window.html2pdf);
      else reject(new Error('Pustaka PDF berhasil dimuat tetapi tidak tersedia.'));
    };
    script.onerror = () => {
      libraryPromise = null;
      reject(new Error('Pustaka PDF tidak dapat dimuat. Periksa koneksi internet lalu coba lagi.'));
    };
    if (!existing) document.head.appendChild(script);
  });

  return libraryPromise;
}

export async function downloadExamElementAsPdf(
  element: HTMLElement,
  paperSize: PaperSize,
  filename: string
): Promise<void> {
  await document.fonts.ready;
  const html2pdf = await loadHtml2Pdf();
  const format: string | number[] =
    paperSize === 'F4' ? [215, 330] : 'a4';

  await html2pdf()
    .set({
      margin: 0,
      filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        logging: false,
      },
      jsPDF: {
        unit: 'mm',
        format,
        orientation: 'portrait',
        compress: true,
      },
      pagebreak: { mode: ['css', 'legacy'] },
    })
    .from(element)
    .save();
}
