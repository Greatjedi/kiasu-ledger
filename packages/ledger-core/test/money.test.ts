import { describe, it, expect } from "vitest";
import { parseSgdAmount, formatCents } from "../src/money";

describe("parseSgdAmount", () => {
  it("parses whole dollars", () => {
    expect(parseSgdAmount("5")).toBe(500);
    expect(parseSgdAmount("1234")).toBe(123400);
    expect(parseSgdAmount("0")).toBe(0);
  });

  it("parses one and two decimal places", () => {
    expect(parseSgdAmount("5.5")).toBe(550);
    expect(parseSgdAmount("5.05")).toBe(505);
    expect(parseSgdAmount("0.9")).toBe(90);
    expect(parseSgdAmount("0.00")).toBe(0);
  });

  it("strips S$, $ and SGD markers", () => {
    expect(parseSgdAmount("S$12.34")).toBe(1234);
    expect(parseSgdAmount("$12.34")).toBe(1234);
    expect(parseSgdAmount("SGD 12.34")).toBe(1234);
    expect(parseSgdAmount("12.34 SGD")).toBe(1234);
    expect(parseSgdAmount("SGD12.34")).toBe(1234);
  });

  it("removes thousands commas", () => {
    expect(parseSgdAmount("1,234.56")).toBe(123456);
    expect(parseSgdAmount("1,234,567.89")).toBe(123456789);
    expect(parseSgdAmount("1,000")).toBe(100000);
  });

  it("treats a trailing CR as positive, any case, space optional", () => {
    expect(parseSgdAmount("1,234.56 CR")).toBe(123456);
    expect(parseSgdAmount("1234.56cr")).toBe(123456);
    expect(parseSgdAmount("50 CR")).toBe(5000);
  });

  it("treats a trailing DR as negative", () => {
    expect(parseSgdAmount("1,234.56 DR")).toBe(-123456);
    expect(parseSgdAmount("50dr")).toBe(-5000);
  });

  it("treats parentheses as negative", () => {
    expect(parseSgdAmount("(12.30)")).toBe(-1230);
    expect(parseSgdAmount("S$(1,234.56)")).toBe(-123456);
  });

  it("treats a leading minus as negative", () => {
    expect(parseSgdAmount("-5")).toBe(-500);
    expect(parseSgdAmount("-5.05")).toBe(-505);
    expect(parseSgdAmount("-0.99")).toBe(-99);
    expect(parseSgdAmount("-0")).toBe(0);
  });

  it("trims surrounding whitespace", () => {
    expect(parseSgdAmount("  12.34  ")).toBe(1234);
    expect(parseSgdAmount(" S$ 1,234.56 ")).toBe(123456);
  });

  it("throws RangeError on empty input", () => {
    expect(() => parseSgdAmount("")).toThrow(RangeError);
    expect(() => parseSgdAmount("   ")).toThrow(RangeError);
    expect(() => parseSgdAmount("S$")).toThrow(RangeError);
    expect(() => parseSgdAmount("CR")).toThrow(RangeError);
    expect(() => parseSgdAmount("()")).toThrow(RangeError);
  });

  it("throws RangeError on letters other than CR/DR", () => {
    expect(() => parseSgdAmount("5abc")).toThrow(RangeError);
    expect(() => parseSgdAmount("abc")).toThrow(RangeError);
    expect(() => parseSgdAmount("5 CREDIT")).toThrow(RangeError);
    expect(() => parseSgdAmount("12.34 USD")).toThrow(RangeError);
    expect(() => parseSgdAmount("5-")).toThrow(RangeError);
  });

  it("throws RangeError on more than two decimal places", () => {
    expect(() => parseSgdAmount("5.055")).toThrow(RangeError);
    expect(() => parseSgdAmount("1.2345")).toThrow(RangeError);
    expect(() => parseSgdAmount("S$9.999 DR")).toThrow(RangeError);
  });

  it("throws RangeError on two signs", () => {
    expect(() => parseSgdAmount("-(5)")).toThrow(RangeError);
    expect(() => parseSgdAmount("(-5)")).toThrow(RangeError);
    expect(() => parseSgdAmount("-5 CR")).toThrow(RangeError);
    expect(() => parseSgdAmount("(5) DR")).toThrow(RangeError);
    expect(() => parseSgdAmount("--5")).toThrow(RangeError);
  });

  it("throws RangeError outside the safe-integer range", () => {
    expect(() => parseSgdAmount("99999999999999999999")).toThrow(RangeError);
    expect(() => parseSgdAmount("90071992547409.93")).toThrow(RangeError);
  });
});

describe("formatCents", () => {
  it("formats zero", () => {
    expect(formatCents(0)).toBe("0.00");
  });

  it("formats negatives with a minus sign", () => {
    expect(formatCents(-123450)).toBe("-1,234.50");
    expect(formatCents(-5)).toBe("-0.05");
  });

  it("formats values of at least 1,000,000 dollars", () => {
    expect(formatCents(100000000)).toBe("1,000,000.00");
    expect(formatCents(123456789)).toBe("1,234,567.89");
  });

  it("formats five cents", () => {
    expect(formatCents(5)).toBe("0.05");
  });

  it("throws RangeError when the input is not a safe integer", () => {
    expect(() => formatCents(1.5)).toThrow(RangeError);
    expect(() => formatCents(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
    expect(() => formatCents(Number.NaN)).toThrow(RangeError);
    expect(() => formatCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});