// Pages of an uploaded PDF as JPEG pictures, for the Word course file (Word cannot hold PDF pages).
// pdf.js draws each page on a canvas (@napi-rs/canvas, no browser needed).
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';

const require = createRequire(import.meta.url);
let pdfjs = null;
const fontsUrl = () => `${pathToFileURL(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts')).href}/`;

/**
 * [{ jpeg: Buffer, width, height }] — width / height in PDF points (1/72 inch), so the picture keeps the page's size.
 * scale 1.6 ≈ 115 dpi: sharp enough to read and print, small enough for a Word file. maxPages guards very long files.
 */
export async function pdfPageImages(buffer, { scale = 1.6, quality = 78, maxPages = 60 } = {}) {
  pdfjs = pdfjs || await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), standardFontDataUrl: fontsUrl(), isEvalSupported: false, verbosity: 0 }).promise;
  const out = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
      const g = canvas.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: g, viewport: vp, canvas }).promise;
      out.push({ jpeg: canvas.toBuffer('image/jpeg', quality), width: base.width, height: base.height });
      page.cleanup();
    }
  } finally { await doc.destroy(); }
  return out;
}
