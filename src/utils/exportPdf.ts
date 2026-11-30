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

  // Read the user's paper margins from the live preview. Vertical margins are
  // applied separately to every PDF page during pagination; horizontal
  // margins remain part of the rendered page width.
  const paperStyle = window.getComputedStyle(element);
  const marginTopCss = Number.parseFloat(paperStyle.paddingTop) || 0;
  const marginBottomCss = Number.parseFloat(paperStyle.paddingBottom) || 0;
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
    height: 'auto',
    transition: 'none',
    // Keep the preview's original padding, borders, background and layout.
    // Only remove the decorative shadow, which is not part of the paper.
    boxShadow: 'none',
  });
  // Preserve horizontal page margins, but paginate vertical content ourselves
  // so the configured top and bottom margins repeat on every PDF sheet.
  clone.style.paddingTop = '0px';
  clone.style.paddingBottom = '0px';
  clone.querySelectorAll<HTMLElement>('.exam-question-flow').forEach((flow) => {
    flow.style.paddingTop = '0px';
    flow.style.paddingBottom = '0px';
  });
  frameDoc.open();
  frameDoc.write('<!doctype html><html><head><meta charset="utf-8"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin></head><body style="margin:0;padding:0;background:#fff;"></body></html>');
  frameDoc.close();
  frameDoc.body.appendChild(clone);
  iframe.style.height = `${Math.ceil(clone.scrollHeight)}px`;

  try {
    // Load Amiri Quran in the isolated renderer before taking the snapshot.
    // Attach listeners before appending the link so a fast cache hit is not missed.
    await new Promise<void>((resolve, reject) => {
      const fontLink = frameDoc.createElement('link');
      fontLink.rel = 'stylesheet';
      fontLink.href = 'https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap';
      fontLink.onload = () => resolve();
      fontLink.onerror = () => reject(new Error('Gagal memuat font Amiri Quran untuk PDF. Periksa koneksi internet.'));
      frameDoc.head.appendChild(fontLink);
    });
    await frameDoc.fonts.load('18pt "Amiri Quran"');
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

    // Paginate the tall preview vertically into physical A4/F4 pages.
    // Margins are converted from the live preview's CSS pixels to canvas pixels.
    const cssPixelsPerMm = 96 / 25.4;
    const pixelScaleX = canvas.width / clone.scrollWidth;
    const pixelScaleY = canvas.height / clone.scrollHeight;
    const pageWidthPixels = Math.round(pageWidth * cssPixelsPerMm * pixelScaleX);
    const pageHeightPixels = Math.round(pageHeight * cssPixelsPerMm * pixelScaleY);
    const topMarginPixels = Math.round(marginTopCss * pixelScaleY);
    const bottomMarginPixels = Math.round(marginBottomCss * pixelScaleY);
    const usableHeight = Math.max(1, pageHeightPixels - topMarginPixels - bottomMarginPixels);

    const { jsPDF } = window.jspdf!;
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [pageWidth, pageHeight],
      compress: true,
    });

    // Measure question boundaries in the same rendered clone. Page breaks
    // are placed after complete questions, never through Arabic glyphs or lines.
    const scaleY = canvas.height / clone.scrollHeight;
    const questionBlocks = Array.from(clone.querySelectorAll<HTMLElement>('.exam-question-item'))
      .map((item) => {
        const rect = item.getBoundingClientRect();
        return {
          top: Math.round((rect.top + frameWindow.scrollY) * scaleY),
          bottom: Math.round((rect.bottom + frameWindow.scrollY) * scaleY),
        };
      })
      .filter((item) => item.bottom > item.top)
      .sort((a, b) => a.top - b.top);

    const sectionHeadings = Array.from(clone.querySelectorAll<HTMLElement>('.exam-section-heading'))
      .map((item) => Math.round(item.getBoundingClientRect().top * scaleY))
      .filter((top) => Number.isFinite(top))
      .sort((a, b) => a - b);

    let sourceY = 0;
    let page = 0;
    while (sourceY < canvas.height) {
      const maxEnd = Math.min(canvas.height, sourceY + usableHeight);
      let endY = maxEnd;

      if (maxEnd < canvas.height) {
        const completeQuestions = questionBlocks
          .filter((item) => item.bottom > sourceY + 24 && item.bottom <= maxEnd);
        if (completeQuestions.length > 0) {
          endY = completeQuestions[completeQuestions.length - 1].bottom;
        } else {
          // If the next question cannot fit, move its section heading with it.
          const nextQuestion = questionBlocks.find((item) => item.bottom > maxEnd);
          if (nextQuestion) {
            const heading = sectionHeadings
              .filter((top) => top > sourceY + 24 && top <= nextQuestion.top)
              .pop();
            if (heading !== undefined && heading < maxEnd) endY = heading;
          }
        }
      }

      // A single exceptionally tall question may exceed a whole page.
      if (endY <= sourceY) endY = maxEnd;
      const contentHeight = Math.max(1, endY - sourceY);
      const slice = document.createElement('canvas');
      slice.width = pageWidthPixels;
      slice.height = pageHeightPixels;
      const ctx = slice.getContext('2d');
      if (!ctx) throw new Error('Gagal menyiapkan halaman PDF.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(
        canvas,
        0, sourceY, Math.min(canvas.width, pageWidthPixels), contentHeight,
        0, topMarginPixels, Math.min(canvas.width, pageWidthPixels), contentHeight
      );

      if (page > 0) pdf.addPage([pageWidth, pageHeight], 'portrait');
      const image = slice.toDataURL('image/jpeg', 0.96);
      pdf.addImage(image, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');

      sourceY = endY;
      page += 1;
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
  if (!element.isConnected) throw new Error('Lembar soal tidak ditemukan pada halaman.');

  // Use the browser's native print engine for the downloaded PDF. Unlike
  // html2canvas, Chromium's print pipeline performs full Arabic OpenType
  // shaping (joining, ligatures and combining harakat) before writing PDF.
  // Open the window synchronously so mobile browsers do not block the popup.
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    throw new Error('Jendela cetak diblokir. Izinkan pop-up untuk situs ini, lalu tekan Unduh PDF kembali.');
  }

  const clone = element.cloneNode(true) as HTMLElement;
  clone.classList.remove('shadow-sm');
  clone.querySelectorAll<HTMLElement>('.no-print').forEach((node) => node.remove());

  const isF4 = paperSize === 'F4';
  const pageWidth = isF4 ? '215mm' : '210mm';
  const pageHeight = isF4 ? '330mm' : '297mm';
  const computed = window.getComputedStyle(element);
  const margins = {
    top: computed.paddingTop || '10mm',
    right: computed.paddingRight || '20mm',
    bottom: computed.paddingBottom || '20mm',
    left: computed.paddingLeft || '20mm',
  };

  clone.style.width = pageWidth;
  clone.style.minHeight = '0';
  clone.style.height = 'auto';
  clone.style.margin = '0 auto';
  clone.style.boxSizing = 'border-box';
  clone.style.padding = '0';
  clone.style.border = '0';
  clone.style.boxShadow = 'none';
  clone.style.background = '#fff';
  clone.style.overflow = 'visible';

  const sourceNodes = [element, ...Array.from(element.querySelectorAll<HTMLElement>('*'))];
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))];
  sourceNodes.forEach((source, index) => {
    const target = cloneNodes[index] as HTMLElement | undefined;
    if (!target) return;
    const style = window.getComputedStyle(source);
    for (let i = 0; i < style.length; i++) {
      const property = style.item(i);
      const value = style.getPropertyValue(property);
      if (value && !value.includes('oklch(') && !value.includes('color-mix(')) {
        target.style.setProperty(property, value);
      }
    }
    target.style.boxShadow = 'none';
    target.style.outline = 'none';
  });
  // Re-apply print geometry after copying the live computed styles.
  clone.style.width = pageWidth;
  clone.style.minHeight = '0';
  clone.style.height = 'auto';
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.border = '0';

  const safeFilename = filename.replace(/[\\/:*?"<>|]+/g, '-').replace(/\.pdf$/i, '') + '.pdf';
  const doc = printWindow.document;
  doc.open();
  doc.write('<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
    safeFilename.replace(/[&<>"]/g, '') +
    '</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap"><style>' +
    '@page{size:' + pageWidth + ' ' + pageHeight + ';margin:' +
      margins.top + ' ' + margins.right + ' ' + margins.bottom + ' ' + margins.left + ';}' +
    'html,body{margin:0!important;padding:0!important;background:#fff!important;color:#000!important;}' +
    'body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
    '.exam-paper-sheet{width:auto!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;overflow:visible!important;}' +
    '.exam-question-item{break-inside:avoid!important;page-break-inside:avoid!important;}' +
    '.exam-question-flow-standard{column-count:1!important;}' +
    '.exam-question-flow-newspaper{column-count:2!important;}' +
    '.exam-section-heading{break-after:avoid!important;page-break-after:avoid!important;}' +
    '.font-arabic-exam,.font-arabic-inline,.mixed-script-editor{font-family:"Amiri Quran","Amiri",serif!important;direction:rtl;}' +
    '.no-print{display:none!important;}' +
    '</style></head><body></body></html>');
  doc.close();
  doc.body.appendChild(clone);

  try {
    await new Promise<void>((resolve) => {
      if (doc.fonts?.ready) doc.fonts.ready.then(() => resolve()).catch(() => resolve());
      else resolve();
    });
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
    printWindow.focus();
    printWindow.print();
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
