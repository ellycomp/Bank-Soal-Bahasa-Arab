import { PaperSize } from '../types/exam';

declare global {
  interface Window {
    html2canvas?: (element: HTMLElement, options?: Record<string, unknown>) => Promise<HTMLCanvasElement>;
    jspdf?: { jsPDF: new (options?: Record<string, unknown>) => any };
  }
}

function loadScript(src: string, test: () => boolean): Promise<void> {
  if (test()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Gagal memuat pustaka PDF.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => test() ? resolve() : reject(new Error('Pustaka PDF tidak tersedia.'));
    script.onerror = () => reject(new Error('Gagal memuat pustaka PDF. Periksa koneksi internet.'));
    document.head.appendChild(script);
  });
}

async function ensurePdfLibraries() {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', () => !!window.html2canvas);
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', () => !!window.jspdf?.jsPDF);
}

/** Render the visible exam sheet once and use the exact same PDF bytes for download and Drive. */
export async function createExamPdfBlob(element: HTMLElement, paperSize: PaperSize): Promise<Blob> {
  if (!element.isConnected) throw new Error('Lembar soal tidak ditemukan pada halaman.');
  await ensurePdfLibraries();
  await document.fonts.ready;

  // Render inside an isolated iframe with computed styles. This converts
  // Tailwind v4 oklch colors to browser-resolved RGB values before html2canvas
  // parses CSS, avoiding its unsupported-color-function error.
  const rect = element.getBoundingClientRect();
  const iframe = document.createElement('iframe');
  Object.assign(iframe.style, {
    position: 'fixed',
    left: '-30000px',
    top: '0',
    width: `${Math.ceil(rect.width)}px`,
    height: '10px',
    border: '0',
    visibility: 'hidden',
  });
  document.body.appendChild(iframe);
  const frameDoc = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDoc || !frameWindow) {
    iframe.remove();
    throw new Error('Tidak dapat menyiapkan halaman PDF.');
  }

  const clone = element.cloneNode(true) as HTMLElement;
  clone.classList.remove('shadow-sm');
  const sourceNodes = [element, ...Array.from(element.querySelectorAll<HTMLElement>('*'))];
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))];
  sourceNodes.forEach((source, index) => {
    const target = cloneNodes[index] as HTMLElement | undefined;
    if (!target) return;
    const computed = window.getComputedStyle(source);
    for (let i = 0; i < computed.length; i++) {
      const property = computed.item(i);
      const value = computed.getPropertyValue(property);
      if (value && !value.includes('oklch(') && !value.includes('color-mix(')) {
        target.style.setProperty(property, value);
      }
    }
    target.style.boxShadow = 'none';
    target.style.outline = 'none';
  });
  Object.assign(clone.style, {
    position: 'static',
    width: `${Math.ceil(rect.width)}px`,
    minHeight: '0',
    height: 'auto',
    margin: '0',
    border: '0',
    outline: '0',
    boxShadow: 'none',
    transition: 'none',
    background: '#ffffff',
  });
  // Remove gray borders from identity tables while retaining the explicit
  // school-header and section divider rules.
  clone.querySelectorAll<HTMLElement>('table, table *, .exam-paper-sheet').forEach((node) => {
    node.style.border = '0';
    node.style.outline = '0';
    node.style.boxShadow = 'none';
  });
  frameDoc.open();
  frameDoc.write('<!doctype html><html><head><meta charset="utf-8"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap" rel="stylesheet"></head><body style="margin:0;padding:0;background:#fff;"></body></html>');
  frameDoc.close();
  frameDoc.body.appendChild(clone);
  iframe.style.height = `${Math.ceil(clone.scrollHeight)}px`;

  try {
    // The PDF canvas must load the same Arabic font as the live page.
    // Without this, fallback fonts draw isolated Arabic glyphs and detached harakat.
    await new Promise<void>((resolve, reject) => {
      const fontLink = frameDoc.querySelector<HTMLLinkElement>('link[href*="fonts.googleapis.com"]');
      if (!fontLink) return reject(new Error('Font Arab tidak ditemukan.'));
      fontLink.addEventListener('load', () => resolve(), { once: true });
      fontLink.addEventListener('error', () => reject(new Error('Gagal memuat font Arab untuk PDF.')), { once: true });
      if (frameDoc.fonts.check('20pt "Amiri Quran"')) resolve();
    });
    await frameDoc.fonts.load('20pt "Amiri Quran"');
    await frameDoc.fonts.ready;
    const canvas = await window.html2canvas!(clone, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      width: clone.scrollWidth,
      height: clone.scrollHeight,
      windowWidth: clone.scrollWidth,
      windowHeight: clone.scrollHeight,
      window: frameWindow,
    });
    const isF4 = paperSize === 'F4';
    const pageWidth = isF4 ? 215 : 210;
    const pageHeight = isF4 ? 330 : 297;
    const pagePixelHeight = Math.round(canvas.width * pageHeight / pageWidth);
    const { jsPDF } = window.jspdf!;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageWidth, pageHeight], compress: true });
    const pageCount = Math.ceil(canvas.height / pagePixelHeight);
    for (let page = 0; page < pageCount; page++) {
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = Math.min(pagePixelHeight, canvas.height - page * pagePixelHeight);
      const ctx = slice.getContext('2d');
      if (!ctx) throw new Error('Gagal menyiapkan halaman PDF.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, page * pagePixelHeight, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (page > 0) pdf.addPage([pageWidth, pageHeight], 'portrait');
      const image = slice.toDataURL('image/jpeg', 0.96);
      pdf.addImage(image, 'JPEG', 0, 0, pageWidth, slice.height * pageWidth / canvas.width, undefined, 'FAST');
    }
    return pdf.output('blob');
  } finally {
    iframe.remove();
  }
}

export async function downloadExamElementAsPdf(
  element: HTMLElement,
  paperSize: PaperSize,
  filename: string
): Promise<void> {
  const blob = await createExamPdfBlob(element, paperSize);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/\\.pdf$/i, '') + '.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
