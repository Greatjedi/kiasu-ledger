// Reviewer-style coverage for the slice 4b-1 logic: the pipeline, the
// view models and the export naming. Node environment (the default).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { processPdf } from "../src/logic/process";
import { money, stampFor, chipLabel, rowsFor, readingText, problemCopy, defaultOfxType } from "../src/logic/viewModel";
import { exportFile } from "../src/logic/exportFile";
import { balanceCheck } from "../../packages/ledger-core/src/index";
import type { Statement, Txn } from "../../packages/ledger-core/src/index";
import type { ParsedStatement, DbsLayout } from "../../packages/bank-parsers/src/index";

const PDF = "/home/samuel/statement-sg/scratch/acceptance/pdf";
const load = (f: string) => new Uint8Array(readFileSync(`${PDF}/${f}`));

function txn(date: string, description: string, amountCents: number, balanceAfterCents: number | null): Txn {
  return { date, description, amountCents, balanceAfterCents, raw: description };
}
function parsed(s: Statement, layout: DbsLayout = "dbs-deposit"): ParsedStatement {
  return { layout, statement: s, balance: balanceCheck(s), warnings: [] };
}
const base: Statement = {
  bank: "POSB", accountLabel: "••4821", currency: "SGD", periodStart: "2026-11-01", periodEnd: "2026-11-30",
  openingBalanceCents: 341250, closingBalanceCents: 711172,
  txns: [
    txn("2026-11-01", "SALARY GIRO", 420000, 761250),
    txn("2026-11-02", "NTUC FAIRPRICE", -8645, 752605),
    txn("2026-11-03", "GRAB TRANSPORT", -1420, 751185),
    txn("2026-11-05", "PAYNOW TO J TAN", -5000, 746185),
    txn("2026-11-08", "SP SERVICES", -11237, 734948),
    txn("2026-11-12", "SHOPEE SINGAPORE", -3990, 730958),
    txn("2026-11-15", "INTEREST CREDIT", 214, 731172),
    txn("2026-11-20", "ATM WITHDRAWAL", -20000, 711172),
  ],
};

describe("processPdf", () => {
  it("reads the consolidated PDF into four balanced statements", async () => {
    const o = await processPdf(pdfjs, load("consolidated.pdf"));
    expect(o.kind).toBe("result");
    if (o.kind !== "result") return;
    expect(o.parsed.length).toBe(4);
    expect(o.parsed.every((p) => p.balance.ok)).toBe(true);
  });

  it("maps locked PDFs to password needed, then incorrect, then opens with progress", async () => {
    expect(await processPdf(pdfjs, load("credit-locked.pdf"))).toEqual({ kind: "password", reason: "needed" });
    expect(await processPdf(pdfjs, load("credit-locked.pdf"), { password: "nope" })).toEqual({ kind: "password", reason: "incorrect" });
    const seen: Array<[number, number]> = [];
    const o = await processPdf(pdfjs, load("credit-locked.pdf"), { password: "S1234A01Jan90", onProgress: (p, t) => seen.push([p, t]) });
    expect(o.kind).toBe("result");
    expect(seen).toEqual([[1, 2], [2, 2]]);
  });

  it("flags scans, non-PDF bytes and unknown banks", async () => {
    expect(await processPdf(pdfjs, load("no-text.pdf"))).toEqual({ kind: "scan" });
    expect(await processPdf(pdfjs, new TextEncoder().encode("just some text"))).toEqual({ kind: "notPdf" });
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    page.drawText("ACME BANK MONTHLY STATEMENT  Balance 100.00", { x: 50, y: 780, size: 10, font: await doc.embedFont(StandardFonts.Courier) });
    expect(await processPdf(pdfjs, await doc.save())).toEqual({ kind: "unsupported" });
  });

  it("reads the credit-card PDF into card statements with no row balances", async () => {
    const o = await processPdf(pdfjs, load("credit.pdf"), { password: "S1234A01Jan90" });
    expect(o.kind).toBe("result");
    if (o.kind !== "result") return;
    expect(o.parsed.length).toBeGreaterThanOrEqual(1);
    expect(o.parsed[0]!.layout).toBe("dbs-credit");
    expect(o.parsed[0]!.statement.txns.every((t) => t.balanceAfterCents === null)).toBe(true);
  });
});

describe("money", () => {
  it("formats SGD with a dollar sign and other currencies with the code", () => {
    expect(money(341250, "SGD")).toBe("$3,412.50");
    expect(money(-55000, "SGD")).toBe("-$550.00");
    expect(money(52500, "USD")).toBe("USD 525.00");
    expect(money(-1, "USD")).toBe("-USD 0.01");
  });
});

describe("stampFor", () => {
  it("stamps a balanced statement STEADY, including the single-entry wording", () => {
    expect(stampFor(parsed(base))).toEqual({
      tone: "steady", chop: "STEADY", heading: "Steady lah, every cent tallies.",
      detail: "We added up all 8 entries from $3,412.50 and got $7,111.72, same as what the bank printed.",
      rowIndex: null,
    });
    const one: Statement = { ...base, closingBalanceCents: 761250, txns: [base.txns[0]!] };
    expect(stampFor(parsed(one)).detail).toBe("We added up the 1 entry from $3,412.50 and got $7,612.50, same as what the bank printed.");
    const none: Statement = { ...base, openingBalanceCents: 100000, closingBalanceCents: 100000, txns: [] };
    expect(stampFor(parsed(none)).detail).toBe("There are no entries this period, and the opening and closing balances match.");
  });

  it("stamps a running-balance break at the first bad row", () => {
    const txns = base.txns.map((t, i) => (i === 2 ? { ...t, balanceAfterCents: 752185 } : t));
    const s = stampFor(parsed({ ...base, txns }));
    expect(s.tone).toBe("check");
    expect(s.chop).toBe("CHECK AGAIN");
    expect(s.heading).toBe("Alamak, row 3 doesn't add up.");
    expect(s.detail).toBe("After row 3 the balance should be $7,511.85, but the statement says $7,521.85. That's $10.00 off. Compare this row with your PDF before you export.");
    expect(s.rowIndex).toBe(2);
    expect(rowsFor(parsed({ ...base, txns })).map((r) => r.mismatch)).toEqual([false, false, true, false, false, false, false, false]);
  });

  it("stamps a closing-balance difference without a row index", () => {
    const s = stampFor(parsed({ ...base, closingBalanceCents: 711173, txns: base.txns.map((t) => ({ ...t, balanceAfterCents: null })) }));
    expect(s.heading).toBe("Alamak, the closing balance is off by $0.01.");
    expect(s.detail).toBe("The entries add up to $7,111.72, but the statement says $7,111.73. Compare the totals with your PDF before you export.");
    expect(s.rowIndex).toBeNull();
  });
});

describe("rowsFor, chipLabel, readingText, problemCopy, defaultOfxType", () => {
  it("formats table rows: dates, out/in split, balances, mismatch flags", () => {
    const r = rowsFor(parsed(base));
    expect(r[0]).toEqual({ index: 0, date: "01 Nov", description: "SALARY GIRO", outText: "", inText: "4,200.00", balanceText: "7,612.50", mismatch: false });
    expect(r[1]!.outText).toBe("86.45");
    expect(r[1]!.inText).toBe("");
    expect(rowsFor(parsed({ ...base, txns: [txn("2026-01-03", "X", -100, null)] }))[0]!.balanceText).toBe("");
    expect(r.length).toBe(8);
  });

  it("builds chip labels, reading text, problem copy and OFX defaults", () => {
    expect(chipLabel(parsed(base))).toBe("Account ••4821");
    expect(chipLabel(parsed({ ...base, currency: "USD" }))).toBe("Account ••4821 USD");
    expect(chipLabel(parsed(base, "dbs-credit"))).toBe("Card ••4821");
    expect(readingText(null, null)).toBe("Wait ah, opening your PDF…");
    expect(readingText(2, 5)).toBe("Wait ah, reading page 2 of 5…");
    expect(problemCopy("scan").heading).toBe("This one looks like a photo or scan.");
    expect(problemCopy("notPdf").heading).toBe("This file isn't a PDF leh.");
    expect(problemCopy("unsupported").heading).toBe("We can't read this bank yet.");
    expect(defaultOfxType(parsed(base, "dbs-credit"))).toBe("CREDITCARD");
    expect(defaultOfxType(parsed(base, "dbs-consolidated"))).toBe("SAVINGS");
  });
});

describe("exportFile", () => {
  it("names files from bank, account, currency and period end", () => {
    expect(exportFile("csv", parsed(base)).filename).toBe("kiasu-ledger-posb-4821-2026-11-30.csv");
    expect(exportFile("actual", parsed(base)).filename).toBe("kiasu-ledger-posb-4821-2026-11-30-actual.csv");
    expect(exportFile("ofx", parsed(base)).filename).toBe("kiasu-ledger-posb-4821-2026-11-30.ofx");
    expect(exportFile("csv", parsed({ ...base, bank: "DBS", accountLabel: "••5556", currency: "USD" })).filename)
      .toBe("kiasu-ledger-dbs-5556-usd-2026-11-30.csv");
  });

  it("carries the right MIME type and the statement's own rows", () => {
    const csv = exportFile("csv", parsed(base));
    expect(csv.mime).toBe("text/csv;charset=utf-8");
    expect(csv.text).toContain("SALARY GIRO");
    expect(csv.text).not.toContain("OTHER BANK");
    expect(exportFile("actual", parsed(base)).mime).toBe("text/csv;charset=utf-8");
    const ofx = exportFile("ofx", parsed(base));
    expect(ofx.mime).toBe("application/x-ofx");
    expect(ofx.text.startsWith("OFXHEADER:100")).toBe(true);
    expect(exportFile("ofx", parsed(base), "CHECKING").text).toContain("CHECKING");
  });
});