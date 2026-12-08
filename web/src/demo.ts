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

/** The demo file name shown on the password screen. */
export const demoPasswordFileName = "eStatement_Nov2026.pdf";