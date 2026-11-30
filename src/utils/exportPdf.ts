import { PaperSize } from '../types/exam';

declare global {
  interface Window {
    htmlToImage?: { toCanvas: (element: HTMLElement, options?: Record<string, unknown>) => Promise<HTMLCanvasElement> };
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
  // html-to-image uses the browser's native SVG/foreignObject text layout.
  // Unlike html2canvas, this preserves Arabic contextual shaping and ligatures.
  await loadScript('https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.min.js', () => !!window.htmlToImage?.toCanvas);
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
    const canvas = await window.htmlToImage!.toCanvas(clone, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      width: clone.scrollWidth,
      height: clone.scrollHeight,
      canvasWidth: Math.ceil(clone.scrollWidth * 2),
      canvasHeight: Math.ceil(clone.scrollHeight * 2),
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
  // Reserve a browser tab immediately while the original button click is still
  // an active user gesture. Some mobile/in-app browsers block downloads that
  // are triggered only after the PDF has finished rendering asynchronously.
  const previewWindow = window.open('', '_blank');
  if (previewWindow) {
    previewWindow.document.write(
      '<!doctype html><html><head><title>Menyiapkan PDF...</title></head><body style="font-family:Arial,sans-serif;padding:24px">Menyiapkan PDF. Mohon tunggu...</body></html>'
    );
    previewWindow.document.close();
  }

  let objectUrl: string | null = null;
  try {
    const blob = await createExamPdfBlob(element, paperSize);
    if (!(blob instanceof Blob) || blob.size === 0) {
      throw new Error('File PDF kosong. Silakan coba unduh kembali.');
    }

    const safeFilename = filename.replace(/[\\/:*?"<>|]+/g, '-').replace(/\.pdf$/i, '') + '.pdf';
    objectUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));

    if (previewWindow && !previewWindow.closed) {
      // Open the finished PDF in the reserved tab. The browser PDF viewer
      // exposes its own Download/Save control, including on mobile devices.
      previewWindow.location.replace(objectUrl);
      window.setTimeout(() => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }, 10 * 60 * 1000);
      return;
    }

    // Popup-blocked fallback: offer a direct native download.
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = safeFilename;
    link.rel = 'noopener';
    link.textContent = 'Unduh PDF';
    link.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:14px 20px;background:#0E6B47;color:#fff;border-radius:8px;font:600 16px Arial,sans-serif;';
    document.body.appendChild(link);
    link.click();
    // Keep the fallback link visible so the user can tap it if automatic
    // download is blocked by the browser.
    window.setTimeout(() => {
      link.remove();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }, 10 * 60 * 1000);
  } catch (error) {
    if (previewWindow && !previewWindow.closed) previewWindow.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    throw error;
  }
}
