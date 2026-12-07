import { describe, it, expect } from "vitest";
import { toCsv, toActualBudgetCsv } from "../src/export";
import { makeTxn, makeStatement } from "./helpers";

const LEDGER_HEADER = "date,description,amount,balance,bank,account";

describe("toCsv", () => {
  it("emits only the header when there are no txns", () => {
    expect(toCsv([])).toBe(`${LEDGER_HEADER}\r\n`);
    expect(toCsv([makeStatement([])])).toBe(`${LEDGER_HEADER}\r\n`);
  });

  it("quotes descriptions containing commas and double quotes", () => {
    const s = makeStatement([
      makeTxn(-123450, { description: 'NTUC FairPrice, "Outlet 3"' }),
    ]);
    const csv = toCsv([s]);
    expect(csv).toContain('"NTUC FairPrice, ""Outlet 3"""');
    expect(csv.startsWith(`${LEDGER_HEADER}\r\n`)).toBe(true);
  });

  it("quotes descriptions containing a newline", () => {
    const s = makeStatement([
      makeTxn(5000, { description: "Line one\nLine two" }),
    ]);
    expect(toCsv([s])).toContain('"Line one\nLine two"');
  });

  it("leaves the balance field empty when balanceAfterCents is null", () => {
    const s = makeStatement([makeTxn(-123450, { balanceAfterCents: null })]);
    expect(toCsv([s])).toBe(
      `${LEDGER_HEADER}\r\n2025-01-15,TEST TXN,-1234.50,,Test Bank,Main\r\n`,
    );
  });

  it("writes negative amounts as plain decimals without thousands commas", () => {
    const s = makeStatement([
      makeTxn(-123456789, { balanceAfterCents: -123456789 }),
    ]);
    const csv = toCsv([s]);
    expect(csv).toContain("-1234567.89,-1234567.89");
    expect(csv).not.toContain("1,234,567.89");
  });

  it("ends every line with CRLF, including after the last row", () => {
    const s = makeStatement([
      makeTxn(100, { date: "2025-01-01" }),
      makeTxn(200, { date: "2025-01-02" }),
    ]);
    expect(toCsv([s])).toBe(
      `${LEDGER_HEADER}\r\n` +
        `2025-01-01,TEST TXN,1.00,,Test Bank,Main\r\n` +
        `2025-01-02,TEST TXN,2.00,,Test Bank,Main\r\n`,
    );
  });

  it("keeps rows from multiple statements in input order", () => {
    const a = makeStatement([makeTxn(100, { date: "2025-01-01" })], {
      bank: "Bank A",
    });
    const b = makeStatement([makeTxn(200, { date: "2025-01-02" })], {
      bank: "Bank B",
    });
    expect(toCsv([a, b])).toBe(
      `${LEDGER_HEADER}\r\n` +
        `2025-01-01,TEST TXN,1.00,,Bank A,Main\r\n` +
        `2025-01-02,TEST TXN,2.00,,Bank B,Main\r\n`,
    );
  });
});

describe("toActualBudgetCsv", () => {
  it("emits only its header when there are no txns", () => {
    expect(toActualBudgetCsv([])).toBe("Date,Payee,Notes,Amount\r\n");
    expect(toActualBudgetCsv([makeStatement([])])).toBe(
      "Date,Payee,Notes,Amount\r\n",
    );
  });

  it("truncates a 61-character description to 60 characters", () => {
    const long = "x".repeat(61);
    const s = makeStatement([makeTxn(100, { description: long })]);
    const csv = toActualBudgetCsv([s]);
    expect(csv).toContain(
      `2025-01-15,${"x".repeat(60)},Test Bank Main,1.00`,
    );
    expect(csv).not.toContain(long);
  });

  it("uses bank and accountLabel as Notes, quoted when they contain commas or quotes", () => {
    const s = makeStatement([makeTxn(-50)], {
      bank: 'Bank, "SG"',
      accountLabel: "Savings",
    });
    expect(toActualBudgetCsv([s])).toBe(
      'Date,Payee,Notes,Amount\r\n' +
        '2025-01-15,TEST TXN,"Bank, ""SG"" Savings",-0.50\r\n',
    );
  });

  it("writes plain signed amounts and CRLF line endings", () => {
    const s = makeStatement([
      makeTxn(-123456789, { date: "2025-02-01" }),
      makeTxn(505, { date: "2025-02-02" }),
    ]);
    expect(toActualBudgetCsv([s])).toBe(
      "Date,Payee,Notes,Amount\r\n" +
        "2025-02-01,TEST TXN,Test Bank Main,-1234567.89\r\n" +
        "2025-02-02,TEST TXN,Test Bank Main,5.05\r\n",
    );
  });
});