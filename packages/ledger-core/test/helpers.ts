import type { Statement, Txn } from "../src/models";

/** A synthetic txn with sane defaults; override via `over`. */
export function makeTxn(amountCents: number, over: Partial<Txn> = {}): Txn {
  return {
    date: over.date ?? "2025-01-15",
    description: over.description ?? "TEST TXN",
    amountCents: over.amountCents ?? amountCents,
    balanceAfterCents: over.balanceAfterCents ?? null,
    raw: over.raw ?? "RAW LINE",
  };
}

/** A synthetic statement wrapping `txns`; override metadata via `over`. */
export function makeStatement(
  txns: readonly Txn[],
  over: Partial<Omit<Statement, "txns">> = {},
): Statement {
  return {
    bank: over.bank ?? "Test Bank",
    accountLabel: over.accountLabel ?? "Main",
    currency: over.currency ?? "SGD",
    periodStart: over.periodStart ?? "2025-01-01",
    periodEnd: over.periodEnd ?? "2025-01-31",
    openingBalanceCents: over.openingBalanceCents ?? 0,
    closingBalanceCents: over.closingBalanceCents ?? 0,
    txns,
  };
}