import {CM_PER_POINT} from './foil-layout-engine.mjs';

const assets = new URL('./vendor/pdfjs/', import.meta.url);

export async function readPdf(file) {
  if (file.size > 30 * 1024 * 1024) throw Error('Kies een PDF van maximaal 30 MB.');
  const data = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes('%PDF-')) throw Error('Kies een geldig PDF-bestand.');
  const {getDocument, GlobalWorkerOptions} = await import('./vendor/pdfjs/pdf.min.mjs');
  GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', assets).href;
  const task = getDocument({
    data, isEvalSupported: false, useSystemFonts: false, stopAtErrors: true,
    cMapUrl: new URL('cmaps/', assets).href, cMapPacked: true,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    wasmUrl: new URL('wasm/', assets).href
  });
  // The file is processed in the browser. Forms and annotations are not production artwork.
  try {
    const doc = await task.promise;
    return {doc, destroy: () => task.destroy()};
  } catch (error) {
    await task.destroy().catch(() => {});
    throw Error(error.name === 'PasswordException' ? 'Open eerst de PDF-beveiliging en kies het bestand opnieuw.' :
      'De PDF kan niet worden geopend. Controleer het bestand.', {cause: error});
  }
}

export async function renderPage(doc, pageNumber, canvas) {
  const page = await doc.getPage(pageNumber);
  const unit = page.getViewport({scale: 1});
  const zoom = Math.min(10, Math.sqrt(4500000 / (unit.width * unit.height)), 5000 / Math.max(unit.width, unit.height));
  if (!Number.isFinite(zoom) || zoom <= 0) throw Error('De PDF-pagina heeft geen geldige afmetingen.');
  const viewport = page.getViewport({scale: zoom});
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d', {willReadFrequently: true});
  try {
    await page.render({canvas, canvasContext: context, viewport, background: 'rgba(0,0,0,0)', annotationMode: 0}).promise;
  } finally {
    page.cleanup();
  }
  return CM_PER_POINT / zoom;
}
