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

/**
 * Tailwind CSS v4 emits oklch() colors. html2canvas does not understand
 * that color syntax, so copy browser-computed styles (resolved to RGB)
 * onto a standalone export clone and remove stylesheets from its snapshot.
 */
function createPdfSafeClone(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const sourceNodes = [source, ...Array.from(source.querySelectorAll<HTMLElement>('*'))];
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))];

  sourceNodes.forEach((sourceNode, index) => {
    const cloneNode = cloneNodes[index];
    const computed = window.getComputedStyle(sourceNode);

    for (let i = 0; i < computed.length; i += 1) {
      const property = computed.item(i);
      let value = computed.getPropertyValue(property);
      if (!value) continue;

      // Browser computed colors are normally RGB; guard against any
      // remaining modern color functions that html2canvas cannot parse.
      if (/oklch\(|oklab\(|color\(/i.test(value)) {
        if (property === 'color') value = '#000000';
        else if (property.includes('background')) value = '#ffffff';
        else if (property.includes('border')) value = '0px none transparent';
        else continue;
      }
      cloneNode.style.setProperty(property, value, computed.getPropertyPriority(property));
    }
  });

  return clone;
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

  const exportClone = createPdfSafeClone(element);
  const holder = document.createElement('div');
  holder.style.position = 'fixed';
  holder.style.left = '-10000px';
  holder.style.top = '0';
  holder.style.width = paperSize === 'F4' ? '215mm' : '210mm';
  holder.style.background = '#ffffff';
  holder.appendChild(exportClone);
  document.body.appendChild(holder);

  try {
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
          onclone: (clonedDocument: Document) => {
            clonedDocument.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => node.remove());
          },
        },
        jsPDF: {
          unit: 'mm',
          format,
          orientation: 'portrait',
          compress: true,
        },
        pagebreak: { mode: ['css', 'legacy'] },
      })
      .from(exportClone)
      .save();
  } finally {
    holder.remove();
  }
}
