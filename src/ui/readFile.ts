import Papa from 'papaparse';
import type { Table } from '../core/parse';
import { parsePdfPages, type PdfPage, type PdfTextItem } from '../core/pdf';

const MAX_PDF_PAGES = 60;

/** Reads a PDF statement locally in the browser using a lazy-loaded PDF.js worker served from 'self'. */
async function readPdf(file: File): Promise<Table> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({
    data,
    useSystemFonts: true,
  });
  // Indian banks lock statement PDFs (often with part of a name plus a birth date or card digits). Ask, use it once in this
  // tab for this file, and never store or send it.
  task.onPassword = (update: (password: string) => void, reason: number) => {
    const wrong = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
    const typed = typeof window === 'undefined' ? null : window.prompt(`${wrong ? 'That password didn’t work. ' : ''}This statement PDF is locked. Enter its password (it stays on this device).`);
    if (typed) update(typed);
    else void task.destroy();
  };
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
    if (name === 'PasswordException') {
      throw new Error('This PDF is password-protected and no password was entered. Try again, or export a CSV from your bank instead.');
    }
    throw new Error('Couldn’t open this PDF. Try a digital PDF statement or CSV export from your bank.');
  }

  try {
    const pages: PdfPage[] = [];
    let textChars = 0;
    const count = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let i = 1; i <= count; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: PdfTextItem[] = [];
      for (const raw of content.items) {
        if (!('str' in raw) || typeof raw.str !== 'string') continue;
        const trimmed = raw.str.trim();
        if (!trimmed) continue;
        textChars += trimmed.length;
        const t = raw.transform;
        items.push({ str: raw.str, x: t[4] ?? 0, y: t[5] ?? 0, width: raw.width });
      }
      pages.push({ width: viewport.width, items });
    }
    if (textChars < 40) {
      throw new Error('This PDF looks like a scanned image with no selectable text. Download a digital PDF or CSV export from your bank instead.');
    }
    const parsed = parsePdfPages(pages);
    if (!parsed.rowCount) {
      throw new Error('Couldn’t find any purchase rows in this PDF. Try exporting a CSV or Excel file from your bank instead.');
    }
    return parsed.table;
  } finally {
    await task.destroy().catch(() => {});
  }
}

/** Reads a CSV, TSV, .xlsx or .pdf statement file in the browser. Nothing is sent anywhere. */
export async function readFile(file: File): Promise<Table> {
  if (/\.pdf$/i.test(file.name)) return readPdf(file);
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    return (await readSheet(file)) as Table;
  }
  if (/\.xls$/i.test(file.name)) {
    throw new Error('Older .xls files aren’t supported. Open the file in Excel or Numbers and save it as .xlsx, CSV or PDF.');
  }
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete: (r) => resolve(r.data),
      error: (e) => reject(new Error(`Couldn’t read this file: ${e.message}`)),
    });
  });
}
