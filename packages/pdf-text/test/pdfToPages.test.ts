import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

import {
  pdfToPages,
  NotAPdfError,
  PdfPasswordError,
  type PdfDocLike,
  type PdfjsLike,
} from "../src/index";

const injectedPdfjs = pdfjs as unknown as PdfjsLike;

/** Build a small PDF with Courier text lines at chosen x/y (PDF coords). */
async function makePdf(
  lines: Array<{ text: string; x: number; y: number }>,
  ...extraPages: Array<Array<{ text: string; x: number; y: number }>>
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const allPages = [lines, ...extraPages];
  for (const pageLines of allPages) {
    const page = doc.addPage([595, 842]);
    for (const l of pageLines) {
      page.drawText(l.text, { x: l.x, y: l.y, size: 10, font, color: rgb(0, 0, 0) });
    }
  }
  return doc.save();
}

/** A PDF with a page but no text at all (just a rectangle). */
async function makeNoTextPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawRectangle({ x: 100, y: 700, width: 200, height: 40, color: rgb(0.8, 0.2, 0.2) });
  return doc.save();
}

function fakePdfjs(doc: PdfDocLike): PdfjsLike {
  return {
    getDocument: () => ({ promise: Promise.resolve(doc) }),
  };
}

function fakeDoc(items: ReadonlyArray<unknown>, destroyed: { count: number }): PdfDocLike {
  return {
    numPages: 1,
    getPage: async () => ({ getTextContent: async () => ({ items }) }),
    destroy: async () => {
      destroyed.count++;
    },
  };
}

function pdfTextItem(str: string, x: number, y: number, width: number): Record<string, unknown> {
  return { str, transform: [10, 0, 0, 10, x, y], width };
}

describe("pdfToPages", () => {
  it("groups lines and places columns from a real generated PDF", async () => {
    const bytes = await makePdf([
      { text: "DBS/POSB CURRENT ACCOUNT", x: 50, y: 750 },
      { text: "01/12/2025", x: 50, y: 700 },
      { text: "PAYPAL *XYZ", x: 50, y: 700 },
      { text: "-45.90", x: 420, y: 700 },
      { text: "02/12/2025", x: 50, y: 680 },
      { text: "SALARY", x: 50, y: 680 },
      { text: "3,200.00", x: 420, y: 680 },
    ]);
    const result = await pdfToPages(injectedPdfjs, bytes);
    expect(result.pageCount).toBe(1);
    expect(result.hasText).toBe(true);
    const lines = (result.pages[0] ?? "").split("\n").filter((l) => l.trim() !== "");
    expect(lines[0]).toContain("DBS/POSB CURRENT ACCOUNT");
    const txnLine = lines.find((l) => l.includes("PAYPAL")) ?? "";
    expect(txnLine).toContain("01/12/2025");
    expect(txnLine).toContain("-45.90");
    // The amount is column-placed: separated from the description by a run of spaces.
    const gap = txnLine.match(/PAYPAL \*XYZ\s+-45\.90/);
    expect(gap).not.toBeNull();
    expect(gap && gap[0].length - "PAYPAL *XYZ".length - "-45.90".length).toBeGreaterThan(5);
    const salaryLine = lines.find((l) => l.includes("SALARY")) ?? "";
    expect(salaryLine).toContain("02/12/2025");
    expect(salaryLine).toContain("3,200.00");
  });

  it("returns pages in order and calls onProgress per page", async () => {
    const bytes = await makePdf([
      { text: "PAGE-ONE-MARKER", x: 50, y: 700 },
    ], [
      { text: "PAGE-TWO-MARKER", x: 50, y: 700 },
    ]);
    const progress: Array<[number, number]> = [];
    const result = await pdfToPages(injectedPdfjs, bytes, {
      onProgress: (page, total) => {
        progress.push([page, total]);
      },
    });
    expect(result.pageCount).toBe(2);
    expect(result.pages[0]).toContain("PAGE-ONE-MARKER");
    expect(result.pages[1]).toContain("PAGE-TWO-MARKER");
    expect(result.pages[0]).not.toContain("PAGE-TWO");
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it("hasText is false for a PDF with no text", async () => {
    const bytes = await makeNoTextPdf();
    const result = await pdfToPages(injectedPdfjs, bytes);
    expect(result.pageCount).toBe(1);
    expect(result.hasText).toBe(false);
    expect(result.pages[0]).toBe("");
  });

  it("throws NotAPdfError for random bytes", async () => {
    const junk = new Uint8Array(2048);
    for (let i = 0; i < junk.length; i++) {
      junk[i] = (i * 37 + 11) & 0xff;
    }
    await expect(pdfToPages(injectedPdfjs, junk)).rejects.toBeInstanceOf(NotAPdfError);
  });

  it("accepts a PDF with up to 1024 leading junk bytes", async () => {
    const pdf = await makePdf([{ text: "AFTER JUNK", x: 50, y: 700 }]);
    const prefix = new Uint8Array(500).fill(0x41); // 500 < 1024
    const withJunk = new Uint8Array(prefix.length + pdf.length);
    withJunk.set(prefix, 0);
    withJunk.set(pdf, prefix.length);
    const result = await pdfToPages(injectedPdfjs, withJunk);
    expect(result.hasText).toBe(true);
    expect(result.pages[0]).toContain("AFTER JUNK");
  });

  it("does not detach the caller's buffer", async () => {
    const bytes = await makePdf([{ text: "BUFFER CHECK", x: 50, y: 700 }]);
    const byteLengthBefore = bytes.byteLength;
    const result = await pdfToPages(injectedPdfjs, bytes);
    expect(result.hasText).toBe(true);
    // The original array must still hold its bytes: pdf.js got a copy.
    expect(bytes.byteLength).toBe(byteLengthBefore);
    expect(bytes[0]).toBe(0x25); // '%'
    const header = String.fromCharCode(...bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
  });

  it("always calls doc.destroy()", async () => {
    const destroyed = { count: 0 };
    const doc = fakeDoc([pdfTextItem("HELLO", 50, 700, 30)], destroyed);
    const bytes = new TextEncoder().encode("%PDF-1.4 fake");
    const result = await pdfToPages(fakePdfjs(doc), bytes);
    expect(result.pages[0]).toContain("HELLO");
    expect(destroyed.count).toBe(1);
  });

  it("calls doc.destroy() even when page extraction throws", async () => {
    const destroyed = { count: 0 };
    const doc: PdfDocLike = {
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => {
          throw new Error("boom");
        },
      }),
      destroy: async () => {
        destroyed.count++;
      },
    };
    const bytes = new TextEncoder().encode("%PDF-1.4 fake");
    await expect(pdfToPages(fakePdfjs(doc), bytes)).rejects.toThrow("boom");
    expect(destroyed.count).toBe(1);
  });

  it("maps PasswordException code 1 to reason 'needed' when no password was given", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.4 fake");
    const fake: PdfjsLike = {
      getDocument: () => ({
        promise: Promise.reject({ name: "PasswordException", code: 1 }),
      }),
    };
    await expect(pdfToPages(fake, bytes)).rejects.toMatchObject({
      name: "PdfPasswordError",
      reason: "needed",
    });
    await expect(pdfToPages(fake, bytes)).rejects.toBeInstanceOf(PdfPasswordError);
  });

  it("maps PasswordException code 1 to 'incorrect' when a password was given", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.4 fake");
    const fake: PdfjsLike = {
      getDocument: () => ({
        promise: Promise.reject({ name: "PasswordException", code: 1 }),
      }),
    };
    await expect(pdfToPages(fake, bytes, { password: "wrong" })).rejects.toMatchObject({
      reason: "incorrect",
    });
  });

  it("maps PasswordException code 2 to reason 'incorrect'", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.4 fake");
    const fake: PdfjsLike = {
      getDocument: () => ({
        promise: Promise.reject({ name: "PasswordException", code: 2 }),
      }),
    };
    await expect(pdfToPages(fake, bytes, { password: "whatever" })).rejects.toMatchObject({
      reason: "incorrect",
    });
  });

  it("skips marked-content items and non-positioned items", async () => {
    const destroyed = { count: 0 };
    const items = [
      { type: "mark", id: 1 }, // no str -> skipped
      pdfTextItem("KEEP", 50, 700, 20),
      { str: "DROP", transform: [1, 0] }, // bad transform -> skipped
    ];
    const result = await pdfToPages(fakePdfjs(fakeDoc(items, destroyed)), new TextEncoder().encode("%PDF-1.4 fake"));
    expect(result.pages[0]).toContain("KEEP");
    expect(result.pages[0]).not.toContain("DROP");
  });
});