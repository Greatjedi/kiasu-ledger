import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseDbs, detectDbsLayout } from "../src/index";

const FIXTURES = join(import.meta.dirname, "fixtures", "dbs");

function pages(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => /^page_\d+\.txt$/.test(f))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"));
}

const depositPages = pages(join(FIXTURES, "deposit"));
const creditPages = pages(join(FIXTURES, "credit"));
const consolidatedPages = pages(join(FIXTURES, "consolidated"));

describe("layout detection", () => {
  it("detects the deposit layout", () => {
    expect(detectDbsLayout(depositPages)).toBe("dbs-deposit");
  });
  it("detects the credit layout", () => {
    expect(detectDbsLayout(creditPages)).toBe("dbs-credit");
  });
  it("detects the consolidated layout", () => {
    expect(detectDbsLayout(consolidatedPages)).toBe("dbs-consolidated");
  });
  it("detects the legacy consolidated layout ahead of the others", () => {
    const legacy = [
      "DBS Bank Ltd CONSOLIDATED STATEMENT",
      " Date Description Withdrawal Deposit Balance",
      "WITHDRAWAL($) DEPOSIT($) BALANCE($)",
    ];
    expect(detectDbsLayout(legacy)).toBe("dbs-consolidated-legacy");
  });
  it("returns null for unrelated text", () => {
    expect(detectDbsLayout(["Hello world", "Nothing to see"])).toBeNull();
    expect(parseDbs(["Hello world"])).toEqual([]);
  });
});

describe("deposit fixture (old per-account layout)", () => {
  const r = parseDbs(depositPages);
  it("returns one statement for DBS with the masked account", () => {
    expect(r.length).toBe(1);
    expect(r[0]!.statement.bank).toBe("DBS");
    expect(r[0]!.statement.accountLabel).toBe("••4321");
    expect(r[0]!.statement.currency).toBe("SGD");
  });
  it("reads opening and closing balances from the carried-forward rows", () => {
    expect(r[0]!.statement.openingBalanceCents).toBe(200000);
    expect(r[0]!.statement.closingBalanceCents).toBe(325700);
    expect(r[0]!.balance.ok).toBe(true);
  });
  it("takes periodEnd from 'As at' and periodStart from the earliest txn", () => {
    expect(r[0]!.statement.periodEnd).toBe("2024-11-30");
    expect(r[0]!.statement.periodStart).toBe("2024-11-02");
  });
  it("joins continuation lines into the description", () => {
    expect(r[0]!.statement.txns[0]!.description).toBe(
      "Salary Credit GIRO SALARY REF SLR8842",
    );
  });
  it("signs amounts from the Withdrawal/Deposit column positions", () => {
    const byDesc = new Map(r[0]!.statement.txns.map((t) => [t.description, t.amountCents]));
    expect(byDesc.get("Salary Credit GIRO SALARY REF SLR8842")).toBe(125000);
    expect(byDesc.get("Cash Withdrawal ATM CASH KESTREL AVE")).toBe(-21000);
    expect(byDesc.get("Refund Received PayNow Incoming Ref 553201")).toBe(8820);
  });
  it("reads the running balance of each row", () => {
    expect(r[0]!.statement.txns[0]!.balanceAfterCents).toBe(325000);
    expect(r[0]!.statement.txns[1]!.balanceAfterCents).toBe(304000);
  });
  it("parses every transaction with dates from the statement year", () => {
    const exp = JSON.parse(
      readFileSync(join(FIXTURES, "deposit", "expected.json"), "utf8"),
    ) as { transactions: { transaction_date: string; description: string; amount: number }[] };
    expect(
      r[0]!.statement.txns.map((t) => [t.date, t.description, t.amountCents]),
    ).toEqual(
      exp.transactions.map((e) => [e.transaction_date, e.description, Math.trunc(e.amount * 100)]),
    );
  });
});

describe("credit fixture", () => {
  const r = parseDbs(creditPages);
  it("returns one statement per card, with the amount owed negative", () => {
    expect(r.length).toBe(1);
    expect(r[0]!.statement.accountLabel).toBe("••4444");
    expect(r[0]!.statement.openingBalanceCents).toBe(-120000);
    expect(r[0]!.statement.closingBalanceCents).toBe(-55000);
    expect(r[0]!.balance.ok).toBe(true);
  });
  it("takes periodEnd from STATEMENT DATE and periodStart from the earliest txn", () => {
    expect(r[0]!.statement.periodEnd).toBe("2023-11-20");
    expect(r[0]!.statement.periodStart).toBe("2023-10-14");
  });
  it("treats a CR-suffixed amount (payment) as positive", () => {
    expect(r[0]!.statement.txns[0]!.description).toBe("PAYMENT - DBS INTERNET/WIRELESS");
    expect(r[0]!.statement.txns[0]!.amountCents).toBe(120000);
  });
  it("makes purchases negative", () => {
    expect(r[0]!.statement.txns[1]!.description).toBe("MERIDIAN BOOKSHOP");
    expect(r[0]!.statement.txns[1]!.amountCents).toBe(-1250);
  });
  it("does not append continuation lines such as REF NO:", () => {
    const descs = r[0]!.statement.txns.map((t) => t.description);
    expect(descs.some((d) => d.includes("REF NO"))).toBe(false);
    expect(descs).toContain("PAYMENT - DBS INTERNET/WIRELESS");
  });
  it("leaves the running balance null on card rows", () => {
    expect(r[0]!.statement.txns.every((t) => t.balanceAfterCents === null)).toBe(true);
  });
});

describe("credit year rollover", () => {
  const statement = [
    " DBS TEST CARD",
    "  STATEMENT DATE        CREDIT LIMIT",
    "   15 Jan 2024            $5,000.00",
    "DATE              DESCRIPTION                        AMOUNT (S$)",
    "DBS TEST VISA   CARD NO.: 4111 1111 1111 2222",
    "          PREVIOUS BALANCE                            45.00",
    "05 DEC     DECEMBER SHOPME                               10.00",
    "03 JAN     JANUARY SHOPPE                                 5.00",
    "          TOTAL:                                        60.00",
  ];
  const r = parseDbs(statement);
  it("parses one card statement that balances", () => {
    expect(r.length).toBe(1);
    expect(r[0]!.balance.ok).toBe(true);
  });
  it("dates a Dec row on a Jan statement in the previous year", () => {
    expect(r[0]!.statement.txns.map((t) => t.date)).toEqual(["2023-12-05", "2024-01-03"]);
  });
});

describe("consolidated fixture (synthetic, POSB-specimen layout)", () => {
  const r = parseDbs(consolidatedPages);
  it("returns one statement per account and per currency section", () => {
    expect(r.length).toBe(4);
  });
  it("masks each account number to its last four digits", () => {
    expect(r.map((x) => x.statement.accountLabel)).toEqual([
      "••3334", "••4445", "••5556", "••5556",
    ]);
  });
  it("maps the printed currency names and defaults the rest to SGD", () => {
    expect(r.map((x) => x.statement.currency)).toEqual(["SGD", "SGD", "SGD", "USD"]);
  });
  it("balances every statement exactly", () => {
    expect(r.every((x) => x.balance.ok)).toBe(true);
  });
  it("ignores the structured-deposit table", () => {
    expect(r.some((x) => x.statement.accountLabel === "••9012")).toBe(false);
  });
  it("reads periodEnd from the first 'as at' phrase and periodStart from txns", () => {
    expect(r[0]!.statement.periodEnd).toBe("2020-12-31");
    expect(r[0]!.statement.periodStart).toBe("2020-12-02");
  });
  it("takes opening and closing balances from the carried-forward rows", () => {
    expect(r[0]!.statement.openingBalanceCents).toBe(500000);
    expect(r[0]!.statement.closingBalanceCents).toBe(811985);
  });
  it("joins two-line descriptions with a single space", () => {
    const grocery = r[0]!.statement.txns.find((t) => t.description.startsWith("Grocery"));
    expect(grocery?.description).toBe("Grocery Purchase FAIRMART JURONG EAST");
  });
  it("keeps a missing running balance as null", () => {
    const fee = r[0]!.statement.txns.find((t) => t.description === "Account Fee");
    expect(fee?.balanceAfterCents).toBeNull();
    expect(fee?.amountCents).toBe(-1000);
  });
  it("signs withdrawals negative and deposits positive from the columns", () => {
    const txns = r[0]!.statement.txns;
    expect(txns.map((t) => t.amountCents)).toEqual([320000, -8540, -1000, 1525]);
  });
  it("parses each currency section of the multi-currency account separately", () => {
    const usd = r[3]!;
    expect(usd.statement.openingBalanceCents).toBe(50000);
    expect(usd.statement.closingBalanceCents).toBe(52500);
    expect(usd.statement.txns).toHaveLength(1);
    expect(usd.statement.txns[0]!.description).toBe("Interest Received");
    expect(usd.statement.txns[0]!.amountCents).toBe(2500);
  });
});

describe("legacy consolidated layout (pre-2021 StreamServe)", () => {
  const statement = [
    "DBS Bank Ltd",
    "CONSOLIDATED STATEMENT",
    "",
    " As at 30 Jun 2020",
    "",
    " DBS Savings                             Account No. 555-666777-8",
    "",
    " Date   Description                Withdrawal        Deposit        Balance",
    "",
    "                    Balance Brought Forward                 100.00",
    " 03 Jun  Interest Earned                                10.00",
    "                    Balance Carried Forward                 110.00",
  ];
  const r = parseDbs(statement);
  it("detects and parses the legacy layout with DD Mon dates", () => {
    expect(detectDbsLayout(statement)).toBe("dbs-consolidated-legacy");
    expect(r.length).toBe(1);
    const s = r[0]!.statement;
    expect(s.accountLabel).toBe("••7778");
    expect(s.periodEnd).toBe("2020-06-30");
    expect(s.periodStart).toBe("2020-06-03");
    expect(s.txns).toHaveLength(1);
    expect(s.txns[0]!.description).toBe("Interest Earned");
    expect(s.txns[0]!.amountCents).toBe(1000);
    expect(r[0]!.balance.ok).toBe(true);
  });
});

describe("consolidated robustness", () => {
  it("skips a dated balance-only line instead of reading it as a txn", () => {
    const statement = [
      " Account Summary as at 31 Dec 2020",
      " Acct                                      Account No. 777-888999-0",
      "",
      "  Date              Description                                       Withdrawal (-)                 Deposit (+)        Balance (SGD)",
      "",
      "                    Balance Brought Forward                                                                                  20.66",
      " 30/06/2023                                                                                                                  20.66",
      " 01/07/2023        Fee                                                                       0.66",
      "                    Total Balance Carried Foward:                         0.66                                          20.00",
    ];
    const r = parseDbs(statement);
    expect(r.length).toBe(1);
    expect(r[0]!.statement.txns).toHaveLength(1);
    expect(r[0]!.statement.txns[0]!.description).toBe("Fee");
    expect(r[0]!.warnings.some((w) => w.includes("balance-only"))).toBe(true);
  });
});