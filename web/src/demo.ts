/**
 * Invented demo statements behind the ?demo= URL states, so every screen
 * can be seen without a real file. The sample statement is fictional.
 */
import { balanceCheck } from "../../packages/ledger-core/src/index";
import type { Statement, Txn } from "../../packages/ledger-core/src/index";
import type { ParsedStatement } from "../../packages/bank-parsers/src/index";

function txn(date: string, description: string, amountCents: number, balanceAfterCents: number | null): Txn {
  return { date, description, amountCents, balanceAfterCents, raw: description };
}

function parsed(s: Statement, layout: ParsedStatement["layout"] = "dbs-deposit"): ParsedStatement {
  return { layout, statement: s, balance: balanceCheck(s), warnings: [] };
}

/** The eight fictional November transactions of the demo statement. */
function sampleTxns(): Txn[] {
  return [
    txn("2026-11-01", "SALARY GIRO", 420000, 761250),
    txn("2026-11-02", "NTUC FAIRPRICE", -8645, 752605),
    txn("2026-11-03", "GRAB TRANSPORT", -1420, 751185),
    txn("2026-11-05", "PAYNOW TO J TAN", -5000, 746185),
    txn("2026-11-08", "SP SERVICES", -11237, 734948),
    txn("2026-11-12", "SHOPEE SINGAPORE", -3990, 730958),
    txn("2026-11-15", "INTEREST CREDIT", 214, 731172),
    txn("2026-11-20", "ATM WITHDRAWAL", -20000, 711172),
  ];
}

function sample(overrides: Partial<Statement> = {}): Statement {
  return {
    bank: "POSB",
    accountLabel: "••4821",
    currency: "SGD",
    periodStart: "2026-11-01",
    periodEnd: "2026-11-30",
    openingBalanceCents: 341250,
    closingBalanceCents: 711172,
    txns: sampleTxns(),
    ...overrides,
  };
}

/** The balanced demo statement (?demo=result). */
export function demoResult(): ParsedStatement {
  return parsed(sample());
}

/** The same statement with row 3's printed balance doctored (?demo=mismatch). */
export function demoMismatch(): ParsedStatement {
  const txns = sampleTxns().map((t, i) => (i === 2 ? { ...t, balanceAfterCents: 752185 } : t));
  return parsed({ ...sample(), txns });
}

/** The same statement with no printed row balances and a 1-cent closing gap (?demo=closing). */
export function demoClosing(): ParsedStatement {
  const txns = sampleTxns().map((t) => ({ ...t, balanceAfterCents: null }));
  return parsed({ ...sample(), closingBalanceCents: 711173, txns });
}

/** The sample statement with no transactions (?demo=empty): both balances 341250. */
export function demoEmpty(): ParsedStatement {
  return parsed(sample({ txns: [], openingBalanceCents: 341250, closingBalanceCents: 341250 }));
}

/** The balanced sample with two parse warnings (?demo=warnings). */
export function demoWarnings(): ParsedStatement {
  return {
    ...parsed(sample()),
    warnings: ["Line 14 had no date, so we skipped it.", "Page 2 footer text was ignored."],
  };
}

/**
 * Three statements in one file (?demo=big), all built to balance:
 * a 500-txn DBS deposit account with brutal descriptions and amounts from
 * 1 cent to 99,999,999.99, a DBS credit card with a negative opening and
 * no printed balances, and a small USD account. Everything is generated
 * deterministically in integer cents — no randomness, no float maths.
 */
export function demoBig(): ParsedStatement[] {
  // (a) the 500-transaction DBS deposit account "••7001" (SGD).
  const amounts: number[] = [];
  for (let i = 0; i < 500; i++) {
    // A deterministic spread over 1..9,999,999,999 cents (i.e. up to $99,999,999.99).
    const magnitude = ((i * 2654435761 + 40503) % 9999999999) + 1;
    amounts.push(i % 3 === 2 ? -magnitude : magnitude);
  }
  // Open high enough that the running balance never dips negative.
  let prefix = 0;
  let lowest = 0;
  for (const a of amounts) {
    prefix += a;
    if (prefix < lowest) lowest = prefix;
  }
  const opening = -lowest + 341250;
  const bigTxns: Txn[] = [];
  let running = opening;
  for (let i = 0; i < 500; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    let description: string;
    if (i % 4 === 0) {
      // Very long, with no spaces at all: forces hard wrapping.
      description = `GIRO-PAYMENT-REF-${String(i).padStart(40, "0")}`;
    } else if (i % 4 === 1) {
      // Long, but with spaces between words.
      description = `MONTHLY INTEREST CLEARING BATCH SETTLEMENT REFERENCE NUMBER ${String(i).padStart(6, "0")} PART TWO`;
    } else if (i % 4 === 2) {
      description = "NSF FEE";
    } else {
      description = `PAYNOW TO M SHEOW LIAN ${String(i)}`;
    }
    running += amounts[i]!;
    bigTxns.push({ date: `2026-11-${day}`, description, amountCents: amounts[i]!, balanceAfterCents: running, raw: description });
  }
  const bigAccount = parsed({
    bank: "DBS",
    accountLabel: "••7001",
    currency: "SGD",
    periodStart: "2026-11-01",
    periodEnd: "2026-11-30",
    openingBalanceCents: opening,
    closingBalanceCents: running,
    txns: bigTxns,
  });

  // (b) the DBS card "••4444": negative opening, no printed balances.
  const cardTxns = [
    { date: "2026-11-02", description: "SHENG SIONG", amountCents: -12880, balanceAfterCents: null, raw: "SHENG SIONG" },
    { date: "2026-11-09", description: "FOODPANDA ORDER", amountCents: -3250, balanceAfterCents: null, raw: "FOODPANDA ORDER" },
    { date: "2026-11-17", description: "PAYMENT RECEIVED - THANK YOU", amountCents: 50000, balanceAfterCents: null, raw: "PAYMENT RECEIVED - THANK YOU" },
  ].map((t) => txn(t.date, t.description, t.amountCents, t.balanceAfterCents));
  const card = parsed(
    {
      bank: "DBS",
      accountLabel: "••4444",
      currency: "SGD",
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      openingBalanceCents: -8842,
      closingBalanceCents: 25028,
      txns: cardTxns,
    },
    "dbs-credit",
  );

  // (c) the USD account "••5556": three transactions.
  const usdTxns = [
    txn("2026-11-04", "TRAVELEX SGD", -45000, 55500),
    txn("2026-11-11", "AIRLINE REFUND", 102500, 158000),
    txn("2026-11-22", "FOREIGN MARKUP", -15800, 142200),
  ];
  const usd = parsed({
    bank: "DBS",
    accountLabel: "••5556",
    currency: "USD",
    periodStart: "2026-11-01",
    periodEnd: "2026-11-30",
    openingBalanceCents: 100500,
    closingBalanceCents: 142200,
    txns: usdTxns,
  });

  return [bigAccount, card, usd];
}

/** The demo file name shown on the password screen. */
export const demoPasswordFileName = "eStatement_Nov2026.pdf";