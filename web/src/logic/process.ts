/**
 * The file pipeline: PDF bytes in, an Outcome out. Pure logic, no DOM.
 *
 * pdfToPages does the byte-level work (header check, decryption, text
 * extraction); this module maps its errors and results onto the app's
 * state-machine outcomes.
 */
import { pdfToPages, PdfPasswordError, type PdfjsLike } from "../../../packages/pdf-text/src/pdfToPages";
import { parseDbs, type ParsedStatement } from "../../../packages/bank-parsers/src/index";

export type Outcome =
  | { kind: "result"; parsed: ParsedStatement[] }
  | { kind: "password"; reason: "needed" | "incorrect" }
  | { kind: "scan" } | { kind: "notPdf" } | { kind: "unsupported" };

export async function processPdf(pdfjs: PdfjsLike, data: Uint8Array,
  opts?: { password?: string; onProgress?: (page: number, total: number) => void }): Promise<Outcome> {
  let pages;
  try {
    pages = await pdfToPages(pdfjs, data, { password: opts?.password, onProgress: opts?.onProgress });
  } catch (err) {
    if (err instanceof PdfPasswordError) {
      return { kind: "password", reason: err.reason };
    }
    // NotAPdfError and anything else: the file could not be read as a PDF.
    return { kind: "notPdf" };
  }

  if (!pages.hasText) {
    return { kind: "scan" };
  }

  let parsed: ParsedStatement[];
  try {
    parsed = parseDbs(pages.pages);
  } catch {
    return { kind: "unsupported" };
  }
  if (parsed.length === 0) {
    return { kind: "unsupported" };
  }
  return { kind: "result", parsed };
}