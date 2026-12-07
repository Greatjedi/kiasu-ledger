/**
 * pdf-text: turns a PDF bank statement's bytes into layout-text pages.
 *
 * The pdf.js module is INJECTED by the caller (browser bundle or the Node
 * legacy build); this package never imports pdfjs-dist itself.
 */
import { itemsToLayoutText, type TextItem } from "../../bank-parsers/src/index";

/** Minimal shape of the pdf.js module / API surface this package uses. */
export interface PdfjsLike {
  getDocument(src: { data: Uint8Array; password?: string; isEvalSupported?: boolean; disableFontFace?: boolean }): { promise: Promise<PdfDocLike> };
}
export interface PdfDocLike {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: ReadonlyArray<unknown> }> }>;
  destroy(): Promise<void>;
}
export interface PdfPagesResult { readonly pages: string[]; readonly pageCount: number; readonly hasText: boolean; }
export interface PdfToPagesOptions { readonly password?: string; readonly onProgress?: (page: number, total: number) => void; }

/** Raised when the PDF is encrypted: reason "needed" (no password given) or "incorrect". */
export class PdfPasswordError extends Error {
  readonly reason: "needed" | "incorrect";
  constructor(reason: "needed" | "incorrect") {
    super(reason === "needed" ? "PDF password required" : "Incorrect PDF password");
    this.name = "PdfPasswordError";
    this.reason = reason;
  }
}

/** Raised when the bytes are not a PDF (bad header, or pdf.js InvalidPDFException). */
export class NotAPdfError extends Error {
  constructor(message = "Not a PDF") {
    super(message);
    this.name = "NotAPdfError";
  }
}

const PDF_HEADER = "%PDF-";
/** pdf.js may transfer the buffer, so up to this many leading junk bytes are allowed. */
const MAX_LEADING_JUNK = 1024;

/** True when `data` contains the "%PDF-" marker within the first 1024 bytes. */
function hasPdfHeader(data: Uint8Array): boolean {
  const limit = Math.min(data.length, MAX_LEADING_JUNK);
  for (let i = 0; i + PDF_HEADER.length <= limit; i++) {
    let ok = true;
    for (let j = 0; j < PDF_HEADER.length; j++) {
      if (data[i + j] !== PDF_HEADER.charCodeAt(j)) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return true;
    }
  }
  return false;
}

/** Map one pdf.js text item to a TextItem, or null for marked-content items. */
function toTextItem(item: unknown): TextItem | null {
  if (typeof item !== "object" || item === null) {
    return null;
  }
  const rec = item as Record<string, unknown>;
  const { str, transform } = rec;
  if (typeof str !== "string") {
    return null; // marked-content items (and anything else) are skipped
  }
  if (!Array.isArray(transform) || transform.length !== 6) {
    return null;
  }
  const [x, y] = [transform[4], transform[5]];
  if (typeof x !== "number" || typeof y !== "number") {
    return null;
  }
  const width = rec.width;
  return {
    str,
    x,
    y,
    width: typeof width === "number" && Number.isFinite(width) ? width : 0,
  };
}

/** Turn pdf.js's error shape into the package's error classes, or null. */
function mapPdfJsError(err: unknown, givenPassword: string | undefined): Error | null {
  if (typeof err === "object" && err !== null) {
    const rec = err as { name?: unknown; code?: unknown };
    if (rec.name === "PasswordException") {
      const code = rec.code;
      if (code === 1) {
        // NEED_PASSWORD: "incorrect" if the caller already supplied a password.
        return new PdfPasswordError(givenPassword !== undefined ? "incorrect" : "needed");
      }
      if (code === 2) {
        return new PdfPasswordError("incorrect");
      }
      return new PdfPasswordError("incorrect");
    }
    if (rec.name === "InvalidPDFException") {
      return new NotAPdfError("Not a PDF (pdf.js rejected it as invalid)");
    }
  }
  return null;
}

/**
 * Extract layout text from a PDF.
 *
 * - Validates the "%PDF-" header first (up to 1024 leading junk bytes allowed).
 * - Always hands pdf.js a COPY of `data`: pdf.js detaches the buffer it gets,
 *   and the caller's array must keep its bytes.
 * - Returns one layout-text string per page, in page order.
 */
export async function pdfToPages(pdfjs: PdfjsLike, data: Uint8Array, options?: PdfToPagesOptions): Promise<PdfPagesResult> {
  if (!hasPdfHeader(data)) {
    throw new NotAPdfError();
  }

  const password = options?.password;
  let doc: PdfDocLike;
  try {
    doc = await pdfjs.getDocument({
      data: data.slice(),
      password,
      isEvalSupported: false,
      disableFontFace: true,
    }).promise;
  } catch (err) {
    const mapped = mapPdfJsError(err, password);
    if (mapped) {
      throw mapped;
    }
    throw err;
  }

  try {
    const pages: string[] = [];
    let hasText = false;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      const mapped: TextItem[] = [];
      for (const item of items) {
        const ti = toTextItem(item);
        if (ti) {
          mapped.push(ti);
          if (ti.str.trim() !== "") {
            hasText = true;
          }
        }
      }
      pages.push(itemsToLayoutText(mapped));
      options?.onProgress?.(n, doc.numPages);
    }
    return { pages, pageCount: pages.length, hasText };
  } catch (err) {
    const mapped = mapPdfJsError(err, password);
    if (mapped) {
      throw mapped;
    }
    throw err;
  } finally {
    await doc.destroy();
  }
}