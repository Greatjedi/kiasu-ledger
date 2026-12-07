import type { Statement } from "./models";

/** Outcome of checking a statement's balances. */
export interface BalanceResult {
  /** True when the closing balance matches AND no running balance mismatches. */
  readonly ok: boolean;
  /** openingBalanceCents + sum of all amountCents. */
  readonly expectedClosingCents: number;
  /** The closing balance as stated by the bank. */
  readonly statedClosingCents: number;
  /** statedClosingCents - expectedClosingCents. */
  readonly diffCents: number;
  /**
   * 0-based index of the first txn whose non-null balanceAfterCents differs
   * from the running total; null when every printed balance matches.
   */
  readonly firstRunningMismatchIndex: number | null;
}

/**
 * Check a statement two ways:
 * 1. opening balance + sum of amounts must equal the stated closing balance;
 * 2. walking the txns from the opening balance, every printed (non-null)
 *    balanceAfterCents must equal the running total. Txns whose
 *    balanceAfterCents is null are skipped for the comparison, but their
 *    amount still moves the running total.
 */
export function balanceCheck(s: Statement): BalanceResult {
  let amountSumCents = 0;
  for (const t of s.txns) {
    amountSumCents += t.amountCents;
  }
  const expectedClosingCents = s.openingBalanceCents + amountSumCents;
  const statedClosingCents = s.closingBalanceCents;
  const diffCents = statedClosingCents - expectedClosingCents;

  let runningCents = s.openingBalanceCents;
  let firstRunningMismatchIndex: number | null = null;
  s.txns.forEach((t, i) => {
    runningCents += t.amountCents;
    if (
      firstRunningMismatchIndex === null &&
      t.balanceAfterCents !== null &&
      t.balanceAfterCents !== runningCents
    ) {
      firstRunningMismatchIndex = i;
    }
  });

  return {
    ok: diffCents === 0 && firstRunningMismatchIndex === null,
    expectedClosingCents,
    statedClosingCents,
    diffCents,
    firstRunningMismatchIndex,
  };
}