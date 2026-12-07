import type { Statement } from "./models";

/**
 * Integer cents as a plain signed decimal with exactly two places and no
 * thousands separators, e.g. -123450 -> "-1234.50". Integer math only:
 * remainder for the fraction, string slicing for the dollars.
 */
function centsToPlain(cents: number): string {
  const negative = cents < 0;
  const abs = Math.trunc(negative ? -cents : cents);
  const frac = abs % 100; // cents within the dollar, 0..99
  // abs - frac is whole dollars x 100, so its decimal string ends in "00";
  // dropping those two digits yields the dollar part with no division.
  const dollars = String(abs - frac).slice(0, -2) || "0";
  const fracStr = String(frac).padStart(2, "0");
  return `${negative ? "-" : ""}${dollars}.${fracStr}`;
}

/** RFC 4180: quote a field when it contains a comma, a double quote, CR or LF. */
function csvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Join pre-quoted rows with CRLF line endings, including after the last row. */
function rowsToCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
}

/**
 * Flatten statements into a single CSV: one row per txn, in input order.
 * Columns: date,description,amount,balance,bank,account. Amount and balance
 * are plain decimals with no commas ("-1234.50"); balance is empty when the
 * txn has no printed balance. Lines end with "\r\n", including the last row.
 */
export function toCsv(statements: readonly Statement[]): string {
  const rows: string[][] = [
    ["date", "description", "amount", "balance", "bank", "account"],
  ];
  for (const s of statements) {
    for (const t of s.txns) {
      rows.push([
        csvField(t.date),
        csvField(t.description),
        csvField(centsToPlain(t.amountCents)),
        t.balanceAfterCents === null
          ? ""
          : csvField(centsToPlain(t.balanceAfterCents)),
        csvField(s.bank),
        csvField(s.accountLabel),
      ]);
    }
  }
  return rowsToCsv(rows);
}

/**
 * Flatten statements into an Actual Budget import CSV: one row per txn, in
 * input order. Columns: Date,Payee,Notes,Amount. Payee is the description
 * truncated to 60 characters; Notes is "<bank> <accountLabel>". Same RFC 4180
 * quoting and "\r\n" line endings as toCsv.
 */
export function toActualBudgetCsv(statements: readonly Statement[]): string {
  const rows: string[][] = [["Date", "Payee", "Notes", "Amount"]];
  for (const s of statements) {
    const notes = csvField(`${s.bank} ${s.accountLabel}`);
    for (const t of s.txns) {
      rows.push([
        csvField(t.date),
        csvField(t.description.slice(0, 60)),
        notes,
        csvField(centsToPlain(t.amountCents)),
      ]);
    }
  }
  return rowsToCsv(rows);
}