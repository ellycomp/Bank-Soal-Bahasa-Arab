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
    paddingTop: '0',
    paddingBottom: '0',
  });
  // Preserve the exact Arabic/Latin DOM produced by the exam preview.
  // Do not split or rebuild Arabic text nodes: doing so can break joining,
  // ligatures, and harakat placement during canvas rendering.

  // Remove gray borders from identity tables, but keep a clearly boxed
  // assessment table. Reapply its grid after the generic cleanup.
  clone.querySelectorAll<HTMLElement>('table:not(.exam-score-table), table:not(.exam-score-table) *, .exam-paper-sheet').forEach((node) => {
    node.style.border = '0';
    node.style.outline = '0';
    node.style.boxShadow = 'none';
  });
  clone.querySelectorAll<HTMLElement>('.exam-score-table, .exam-score-table th, .exam-score-table td').forEach((node) => {
    node.style.border = '1px solid #333333';
    node.style.borderCollapse = 'collapse';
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
    // Apply identical physical margins to every page, not just the first:
    // top 10 mm, bottom 20 mm, left/right 20 mm (horizontal padding stays
    // on the sheet clone; vertical padding is applied to each PDF page).
    const marginTopMm = 10;
    const marginBottomMm = 20;
    const usableHeightMm = pageHeight - marginTopMm - marginBottomMm;
    const maxContentPixels = Math.round(canvas.width * usableHeightMm / pageWidth);
    const pixelScale = canvas.width / clone.scrollWidth;
    const questionTops = Array.from(clone.querySelectorAll<HTMLElement>('.exam-question-item'))
      .map((node) => Math.max(0, Math.round((node.getBoundingClientRect().top - clone.getBoundingClientRect().top) * pixelScale)))
      .filter((top) => top > 0)
      .sort((a, b) => a - b);
    const pageRanges: Array<{ start: number; end: number }> = [];
    let pageStart = 0;
    while (pageStart < canvas.height) {
      const desiredEnd = Math.min(canvas.height, pageStart + maxContentPixels);
      if (desiredEnd >= canvas.height) {
        pageRanges.push({ start: pageStart, end: canvas.height });
        break;
      }
      // Move the page break to the beginning of the next question rather
      // than cutting through Arabic lines/options in the middle of a question.
      const safeBreaks = questionTops.filter((top) => top > pageStart + maxContentPixels * 0.55 && top <= desiredEnd);
      const pageEnd = safeBreaks.length ? safeBreaks[safeBreaks.length - 1] : desiredEnd;
      pageRanges.push({ start: pageStart, end: pageEnd });
      pageStart = pageEnd;
    }

    const { jsPDF } = window.jspdf!;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageWidth, pageHeight], compress: true });
    pageRanges.forEach(({ start, end }, page) => {
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = end - start;
      const ctx = slice.getContext('2d');
      if (!ctx) throw new Error('Gagal menyiapkan halaman PDF.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, start, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (page > 0) pdf.addPage([pageWidth, pageHeight], 'portrait');
      const image = slice.toDataURL('image/jpeg', 0.96);
      const imageHeightMm = slice.height * pageWidth / canvas.width;
      pdf.addImage(image, 'JPEG', 0, marginTopMm, pageWidth, Math.min(imageHeightMm, usableHeightMm), undefined, 'FAST');
    });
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
