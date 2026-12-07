import { describe, it, expect } from "vitest";
import { toOfx, fitId } from "../src/ofx";
import type { OfxOptions } from "../src/ofx";
import type { Statement } from "../src/models";
import { makeStatement, makeTxn } from "./helpers";

/** All values of one OFX leaf tag, in document order. */
function tagValues(source: string, tagName: string): string[] {
  return [
    ...source.matchAll(new RegExp(`<${tagName}>([^<\r\n]*)`, "g")),
  ].map((m) => m[1]!);
}

const savings: Statement = makeStatement(
  [
    makeTxn(-50000, { date: "2020-12-09", description: "POS Transaction" }),
    makeTxn(600000, { date: "2020-12-10", description: "Salary" }),
    makeTxn(-50000, {
      date: "2020-12-12",
      description: "Cash <Withdrawal> & Co",
    }),
    makeTxn(-50000, {
      date: "2020-12-12",
      description: "Cash <Withdrawal> & Co",
    }),
  ],
  {
    bank: "DBS",
    accountLabel: "••4560",
    periodStart: "2020-12-01",
    periodEnd: "2020-12-31",
    openingBalanceCents: 3000000,
    closingBalanceCents: 3500000,
  },
);

const card: Statement = makeStatement(
  [makeTxn(120000, { date: "2023-11-05", description: "PAYMENT" })],
  {
    bank: "DBS",
    accountLabel: "••4444",
    periodStart: "2023-10-14",
    periodEnd: "2023-11-20",
    closingBalanceCents: -55000,
  },
);

const bankOpts: OfxOptions = { accountType: "SAVINGS" };
const checkingOpts: OfxOptions = { accountType: "CHECKING" };
const cardOpts: OfxOptions = { accountType: "CREDITCARD" };

describe("toOfx", () => {
  it("starts with the exact OFX 1.0.2 SGML header lines", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(
      ofx.startsWith(
        "OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\n" +
          "ENCODING:USASCII\r\nCHARSET:1252\r\nCOMPRESSION:NONE\r\n" +
          "OLDFILEUID:NONE\r\nNEWFILEUID:NONE\r\n\r\n",
      ),
    ).toBe(true);
  });

  it("uses bank aggregates for CHECKING and SAVINGS, with BANKACCTFROM", () => {
    for (const opts of [checkingOpts, bankOpts]) {
      const ofx = toOfx(savings, opts);
      expect(ofx).toContain("<BANKMSGSRSV1>");
      expect(ofx).toContain("<STMTTRNRS>");
      expect(ofx).toContain("<STMTRS>");
      expect(ofx).toContain("<BANKACCTFROM>");
      expect(ofx).toContain(`<ACCTTYPE>${opts.accountType}</ACCTTYPE>`);
      expect(ofx).not.toContain("<CCSTMTRS>");
    }
  });

  it("uses credit-card aggregates without BANKID or ACCTTYPE", () => {
    const ofx = toOfx(card, cardOpts);
    expect(ofx).toContain("<CREDITCARDMSGSRSV1>");
    expect(ofx).toContain("<CCSTMTTRNRS>");
    expect(ofx).toContain("<CCSTMTRS>");
    expect(ofx).toContain("<CCACCTFROM>");
    expect(ofx).not.toContain("<BANKACCTFROM>");
    expect(ofx).not.toContain("<BANKID>");
    expect(ofx).not.toContain("<ACCTTYPE>");
  });

  it("writes TRNTYPE CREDIT for money in and DEBIT otherwise", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(tagValues(ofx, "TRNTYPE")).toEqual([
      "DEBIT",
      "CREDIT",
      "DEBIT",
      "DEBIT",
    ]);
  });

  it("writes TRNAMT as a plain signed decimal with two places", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(tagValues(ofx, "TRNAMT")).toEqual([
      "-500.00",
      "6000.00",
      "-500.00",
      "-500.00",
    ]);
  });

  it("writes all dates as YYYYMMDD with no time part", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(tagValues(ofx, "DTSTART")).toEqual(["20201201"]);
    expect(tagValues(ofx, "DTEND")).toEqual(["20201231"]);
    expect(tagValues(ofx, "DTPOSTED")).toEqual([
      "20201209",
      "20201210",
      "20201212",
      "20201212",
    ]);
    expect(tagValues(ofx, "DTSERVER")).toEqual(["20201231"]);
    expect(tagValues(ofx, "DTASOF")).toEqual(["20201231"]);
    for (const v of [...tagValues(ofx, "DTPOSTED"), ...tagValues(ofx, "DTSTART")]) {
      expect(v).toMatch(/^\d{8}$/);
    }
  });

  it("escapes &, < and > in NAME and MEMO", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(ofx).toContain("Cash &lt;Withdrawal&gt; &amp; Co");
    expect(ofx).not.toContain("Cash <Withdrawal>");
    // MEMO keeps the full escaped description.
    expect(tagValues(ofx, "MEMO")[2]).toBe("Cash &lt;Withdrawal&gt; &amp; Co");
  });

  it("truncates NAME to 32 characters before escaping, keeps MEMO full", () => {
    const long = "A VERY LONG DESCRIPTION THAT EXCEEDS THIRTY-TWO CHARACTERS";
    const ofx = toOfx(
      makeStatement([makeTxn(-100, { description: long })]),
      bankOpts,
    );
    // Truncated to 32 chars before escaping: 32 raw chars, so no escapes.
    expect(tagValues(ofx, "NAME")).toEqual([long.slice(0, 32)]);
    expect(tagValues(ofx, "MEMO")).toEqual([long]);
    // With escape-heavy text, truncation still happens on the raw string.
    const amp32 = "x".repeat(31) + "&";
    const ofx2 = toOfx(
      makeStatement([makeTxn(-100, { description: amp32 })]),
      bankOpts,
    );
    // "x"*31 + "&" is 32 chars -> "x"*31 + "&amp;" (escaped afterwards).
    expect(tagValues(ofx2, "NAME")).toEqual(["x".repeat(31) + "&amp;"]);
  });

  it("writes CURDEF from the statement currency", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(tagValues(ofx, "CURDEF")).toEqual(["SGD"]);
  });

  it("builds ACCTID as bank plus alphanumerics of the label", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(tagValues(ofx, "ACCTID")).toEqual(["DBS-4560"]);
    expect(tagValues(toOfx(card, cardOpts), "ACCTID")).toEqual(["DBS-4444"]);
  });

  it("writes BALAMT from the closing balance, signed", () => {
    expect(tagValues(toOfx(savings, bankOpts), "BALAMT")).toEqual(["35000.00"]);
    const owing = makeStatement([], { closingBalanceCents: -55000 });
    expect(tagValues(toOfx(owing, bankOpts), "BALAMT")).toEqual(["-550.00"]);
  });

  it("uses \\r\\n line endings everywhere, including the final line", () => {
    const ofx = toOfx(savings, bankOpts);
    expect(ofx.endsWith("</OFX>\r\n")).toBe(true);
    expect(ofx).not.toContain("\n\n");
    const bare = ofx.replace(/\r\n/g, "");
    expect(bare).not.toContain("\n");
    expect(bare).not.toContain("\r");
  });

  it("writes one STMTTRN per txn in input order with TRNUID and STATUS", () => {
    const ofx = toOfx(savings, bankOpts);
    const opens = [...ofx.matchAll(/<STMTTRN>/g)].length;
    const closes = [...ofx.matchAll(/<\/STMTTRN>/g)].length;
    expect(opens).toBe(4);
    expect(closes).toBe(4);
    expect(tagValues(ofx, "TRNUID")).toEqual(["1"]);
    expect(tagValues(ofx, "CODE")).toEqual(["0", "0"]); // SONRS + STMTTRNRS
    expect(ofx).toContain("</OFX>");
  });
});

describe("fitId", () => {
  it("is stable and deterministic across calls", () => {
    expect(fitId(savings, 0)).toBe(fitId(savings, 0));
    expect(fitId(savings, 1)).toBe(fitId(savings, 1));
  });

  it("is alphanumeric and at most 32 characters", () => {
    for (let i = 0; i < savings.txns.length; i++) {
      expect(fitId(savings, i)).toMatch(/^[A-Za-z0-9]{1,32}$/);
    }
  });

  it("is unique within a statement even for identical rows", () => {
    const ids = savings.txns.map((_, i) => fitId(savings, i));
    expect(new Set(ids).size).toBe(ids.length);
    // The two identical rows sit at indices 2 and 3.
    expect(fitId(savings, 2)).not.toBe(fitId(savings, 3));
  });

  it("changes when bank or accountLabel changes", () => {
    const base = fitId(savings, 0);
    const otherBank = fitId({ ...savings, bank: "OCBC" }, 0);
    const otherLabel = fitId({ ...savings, accountLabel: "••9999" }, 0);
    expect(otherBank).not.toBe(base);
    expect(otherLabel).not.toBe(base);
  });

  it("throws for an out-of-range index", () => {
    expect(() => fitId(savings, 99)).toThrow(RangeError);
  });
});