import { describe, it, expect } from "vitest";
import { itemsToLayoutText, type TextItem } from "../src/index";

function item(str: string, x: number, y: number, width?: number): TextItem {
  return { str, x, y, width: width ?? str.length * 5 };
}

describe("itemsToLayoutText", () => {
  it("groups items whose y differs by at most 2 points onto one line", () => {
    const out = itemsToLayoutText(
      [item("AB", 0, 100), item("CD", 20, 99)], // |100 - 99| = 1 <= 2: same line
      5,
    );
    expect(out.split("\n")).toHaveLength(1);
    expect(out).toBe("AB  CD"); // AB at col 0, CD at floor(20/5) = 4
  });

  it("splits lines when the y gap exceeds 2 points", () => {
    const out = itemsToLayoutText(
      [item("AB", 0, 100), item("CD", 0, 97)], // gap 3 > 2: two lines
      5,
    );
    expect(out.split("\n")).toEqual(["AB", "CD"]);
  });

  it("orders lines top to bottom (descending y in PDF space)", () => {
    const out = itemsToLayoutText(
      [item("bottom", 0, 50), item("top", 0, 200), item("middle", 0, 120)],
      5,
    );
    expect(out.split("\n")).toEqual(["top", "middle", "bottom"]);
  });

  it("orders items left to right within a line regardless of input order", () => {
    const out = itemsToLayoutText(
      [item("world", 30, 100), item("hello", 0, 100)],
      5,
    );
    expect(out).toContain("hello");
    expect(out.indexOf("hello")).toBeLessThan(out.indexOf("world"));
  });

  it("places items at Math.floor(x / charWidth) columns", () => {
    const out = itemsToLayoutText([item("A", 10, 100), item("B", 27, 100)], 5);
    // A at column 2, B at column 5
    expect(out).toBe("  A  B");
  });

  it("pushes a colliding item one position after the previous item", () => {
    // "AB" occupies columns 0-1; the next item's x maps to column 0.
    const out = itemsToLayoutText([item("AB", 0, 100), item("CD", 1, 100)], 5);
    expect(out).toBe("ABCD");
  });

  it("keeps a later item at its own column when there is no collision", () => {
    const out = itemsToLayoutText([item("AB", 0, 100), item("CD", 15, 100)], 5);
    expect(out).toBe("AB CD"); // CD at floor(15/5) = 3, just after AB ends at 2
  });

  it("ignores empty-string items", () => {
    const out = itemsToLayoutText(
      [item("", 0, 100, 0), item("AB", 0, 100), item("", 50, 100, 0)],
      5,
    );
    expect(out).toBe("AB");
  });

  it("defaults charWidth to the median of width / str.length", () => {
    // Ratios 4, 8, 12 -> median 8. The item at x=8 lands in column 1.
    const out = itemsToLayoutText([
      item("a", 0, 300, 4),
      item("b", 8, 200, 8),
      item("c", 0, 100, 12),
    ]);
    expect(out.split("\n")[1]).toBe(" b");
  });

  it("falls back to a 5-point charWidth when no item is measurable", () => {
    const out = itemsToLayoutText([item("A", 12, 100, 0)]);
    expect(out).toBe("  A"); // floor(12 / 5) = 2
  });
});