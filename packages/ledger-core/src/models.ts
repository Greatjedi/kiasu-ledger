/** One transaction line from a bank statement. */
export interface Txn {
  /** ISO date, yyyy-mm-dd. */
  readonly date: string;
  /** Description as printed on the statement. */
  readonly description: string;
  /** Signed amount in integer cents: money in > 0, money out < 0. */
  readonly amountCents: number;
  /**
   * Running balance printed after this txn, in integer cents;
   * null when the bank prints no balance for the line.
   */
  readonly balanceAfterCents: number | null;
  /** The original raw statement text this txn was parsed from. */
  readonly raw: string;
}

/** One bank account statement covering a period. */
export interface Statement {
  /** Bank name, e.g. "DBS". */
  readonly bank: string;
  /** Account label within the bank, e.g. "savings ****1234". */
  readonly accountLabel: string;
  /** ISO 4217 currency code, e.g. "SGD". */
  readonly currency: string;
  /** First day of the statement period, ISO yyyy-mm-dd. */
  readonly periodStart: string;
  /** Last day of the statement period, ISO yyyy-mm-dd. */
  readonly periodEnd: string;
  /** Balance at the start of the period, in integer cents. */
  readonly openingBalanceCents: number;
  /** Closing balance as stated by the bank, in integer cents. */
  readonly closingBalanceCents: number;
  /** Transactions in statement order. */
  readonly txns: readonly Txn[];
}