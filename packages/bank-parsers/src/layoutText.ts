/**
 * Layout text: turns positioned PDF text items (as pdf.js gives them) into
 * the space-aligned plain text that `pdftotext -layout` produces, so the
 * parsers in this package can consume real PDFs later.
 */

/** One positioned run of text from a PDF, in PDF points (y grows upward). */
export interface TextItem {
  readonly str: string;
  readonly y: number;
  readonly x: number;
  /** Rendered width of `str` in PDF points. */
  readonly width: number;
}

/** Items whose y values differ by at most this many points share a line. */
const SAME_LINE_Y_TOLERANCE = 2;

/** Fallback character width (points) when nothing measurable is available. */
const DEFAULT_CHAR_WIDTH = 5;

function medianCharWidth(items: readonly TextItem[]): number {
  const ratios: number[] = [];
  for (const it of items) {
    if (it.str !== "" && it.width > 0) {
      ratios.push(it.width / it.str.length);
    }
  }
  if (ratios.length === 0) {
    return DEFAULT_CHAR_WIDTH;
  }
  ratios.sort((a, b) => a - b);
  const mid = ratios.length >> 1;
  if (ratios.length % 2 === 1) {
    return ratios[mid] as number;
  }
  const lower = ratios[mid - 1] as number;
  const upper = ratios[mid] as number;
  return (lower + upper) / 2;
}

/**
 * Convert positioned text items into layout text.
 *
 * - Items whose y values differ by at most 2 points share a line.
 * - Lines are ordered top-to-bottom (descending y, PDF space) and items
 *   within a line left-to-right.
 * - Each item is placed at column `Math.floor(x / charWidth)`; a column
 *   already taken by the previous item on the line pushes the item to
 *   start one position after that item ends.
 * - Empty-string items are ignored; lines are joined with "\n".
 *
 * `charWidth` overrides the median (width / str.length) estimate.
 */
export function itemsToLayoutText(
  items: readonly TextItem[],
  charWidth?: number,
): string {
  const nonEmpty = items.filter((it) => it.str !== "");
  const cw =
    charWidth !== undefined && charWidth > 0 ? charWidth : medianCharWidth(nonEmpty);

  // Group into lines: sort top-to-bottom (descending y), then split a new
  // line whenever the y gap exceeds the tolerance.
  const sorted = [...nonEmpty].sort((a, b) => b.y - a.y);
  const lines: TextItem[][] = [];
  let current: TextItem[] = [];
  let lastY = Number.NaN;
  for (const it of sorted) {
    if (current.length > 0 && Math.abs(it.y - lastY) > SAME_LINE_Y_TOLERANCE) {
      lines.push(current);
      current = [];
    }
    current.push(it);
    lastY = it.y;
  }
  if (current.length > 0) {
    lines.push(current);
  }

  return lines
    .map((line) => {
      const ordered = [...line].sort((a, b) => a.x - b.x);
      let out = "";
      let prevEnd = 0; // column just after the previous item's last character
      for (const it of ordered) {
        let col = Math.floor(it.x / cw);
        if (col < prevEnd) {
          // Column taken by the previous item: start one position after it.
          col = prevEnd;
        }
        if (col > out.length) {
          out += " ".repeat(col - out.length);
        }
        out += it.str;
        prevEnd = out.length;
      }
      return out;
    })
    .join("\n");
}