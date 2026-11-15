/**
 * Read a card photo in the browser. The file is not uploaded.
 * The worker, the OCR core, and the English language data are fetched from a CDN
 * the first time, then kept in the browser cache. Versions match the installed packages.
 *
 * The picture is redrawn first: upright, large enough to read, and with the contrast
 * stretched. A camera frame is often small and missing a print resolution, and the
 * reader then returns nothing.
 */

const TESS_VERSION = '7.0.0';
const CORE_VERSION = '7.0.0';

/** Upright grayscale canvas, stretched so faint print is dark on a light page. Nothing is stored. */
async function prepareCard(file: File): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bmp = await createImageBitmap(file);
  }
  try {
    const long = Math.max(bmp.width, bmp.height);
    const scale = long < 2000 ? 2000 / long : long > 2400 ? 2000 / long : 1;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return canvas;
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(bmp, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 16) {
      const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      if (y < min) min = y;
      if (y > max) max = y;
    }
    const span = Math.max(1, max - min);
    for (let i = 0; i < d.length; i += 4) {
      const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      const v = Math.max(0, Math.min(255, Math.round(((y - min) * 255) / span)));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  } finally {
    bmp.close();
  }
}

export async function readCardImage(file: File): Promise<string> {
  const prepared = await prepareCard(file);
  // The package entry is the Node worker. The min file is the browser build, and it
  // has no export keyword, so webpack can parse it. The .esm build cannot: this
  // package is marked CommonJS.
  const { default: tess } = await import('tesseract.js/dist/tesseract.min.js');
  const worker = await tess.createWorker('eng', tess.OEM.LSTM_ONLY, {
    workerPath: `https://cdn.jsdelivr.net/npm/tesseract.js@v${TESS_VERSION}/dist/worker.min.js`,
    corePath: `https://cdn.jsdelivr.net/npm/tesseract.js-core@v${CORE_VERSION}`,
    langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int',
    logger: () => {},
  });
  try {
    // Camera and canvas pictures have no print resolution. Without this the reader
    // assumes a tiny page and often returns no words.
    await worker.setParameters({ user_defined_dpi: '300' });
    const { data } = await worker.recognize(prepared);
    return typeof data?.text === 'string' ? data.text : '';
  } finally {
    await worker.terminate();
  }
}
