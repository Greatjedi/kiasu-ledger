/**
 * Everything the UI renders, computed here as plain strings and views:
 * money formatting, the balance stamp, chip labels, table rows, reading
 * progress text and problem-screen copy. Pure logic, no DOM.
 */
import { formatCents } from "../../../packages/ledger-core/src/index";
import type { OfxAccountType } from "../../../packages/ledger-core/src/index";
import type { ParsedStatement } from "../../../packages/bank-parsers/src/index";

/** The three-letter month names used by the "01 Nov" date style. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/**
 * Integer cents as display money: SGD gets a $ sign ("$3,412.50",
 * "-$550.00"); any other currency gets the code before the sign
 * ("USD 525.00", "-USD 0.01").
 */
export function money(cents: number, currency: string): string {
  const number = formatCents(Math.abs(cents));
  const negative = cents < 0;
  return currency === "SGD"
    ? `${negative ? "-" : ""}$${number}`
    : `${negative ? "-" : ""}${currency} ${number}`;
}

/** The round chop, heading and detail paragraph of the balance stamp. */
export interface StampView { tone: "steady" | "check"; chop: "STEADY" | "CHECK AGAIN"; heading: string; detail: string; rowIndex: number | null }

export function stampFor(p: ParsedStatement): StampView {
  const { statement, balance } = p;
  const m = (cents: number): string => money(cents, statement.currency);
  const n = statement.txns.length;

  if (balance.ok) {
    const count = n === 1 ? "the 1 entry" : `all ${n} entries`;
    const detail = n === 0
      ? "There are no entries this period, and the opening and closing balances match."
      : `We added up ${count} from ${m(statement.openingBalanceCents)} and got ${m(statement.closingBalanceCents)}, same as what the bank printed.`;
    return { tone: "steady", chop: "STEADY", heading: "Steady lah, every cent tallies.", detail, rowIndex: null };
  }

  const i = balance.firstRunningMismatchIndex;
  if (i !== null) {
    const txn = statement.txns[i]!;
    let expected = statement.openingBalanceCents;
    for (let k = 0; k <= i; k++) {
      expected += statement.txns[k]!.amountCents;
    }
    const printed = txn.balanceAfterCents as number;
    const heading = `Alamak, row ${i + 1} doesn't add up.`;
    const detail = `After row ${i + 1} the balance should be ${m(expected)}, but the statement says ${m(printed)}. That's ${m(Math.abs(printed - expected))} off. Compare this row with your PDF before you export.`;
    return { tone: "check", chop: "CHECK AGAIN", heading, detail, rowIndex: i };
  }

  const heading = `Alamak, the closing balance is off by ${m(Math.abs(balance.diffCents))}.`;
  const detail = `The entries add up to ${m(balance.expectedClosingCents)}, but the statement says ${m(balance.statedClosingCents)}. Compare the totals with your PDF before you export.`;
  return { tone: "check", chop: "CHECK AGAIN", heading, detail, rowIndex: null };
}

/** The account chip label, e.g. "Account ••4821", "Card ••4444", "Account ••5556 USD". */
export function chipLabel(p: ParsedStatement): string {
  const kind = p.layout === "dbs-credit" ? "Card " : "Account ";
  const suffix = p.statement.currency === "SGD" ? "" : ` ${p.statement.currency}`;
  return `${kind}${p.statement.accountLabel}${suffix}`;
}

/** One table row, pre-formatted for rendering. */
export interface RowView { index: number; date: string; description: string; outText: string; inText: string; balanceText: string; mismatch: boolean }

/** ISO yyyy-mm-dd to the "01 Nov" display style. */
function shortDate(iso: string): string {
  const month = Number(iso.slice(5, 7));
  const day = iso.slice(8, 10);
  const name = MONTHS[month - 1] ?? iso.slice(5, 7);
  return `${day} ${name}`;
}

export function rowsFor(p: ParsedStatement): RowView[] {
  const mismatchAt = p.balance.firstRunningMismatchIndex;
  return p.statement.txns.map((t, index) => ({
    index,
    date: shortDate(t.date),
    description: t.description,
    outText: t.amountCents < 0 ? formatCents(-t.amountCents) : "",
    inText: t.amountCents > 0 ? formatCents(t.amountCents) : "",
    balanceText: t.balanceAfterCents === null ? "" : formatCents(t.balanceAfterCents),
    mismatch: index === mismatchAt,
  }));
}

/** The reading screen's progress line. The ellipsis is the single U+2026 character. */
export function readingText(page: number | null, total: number | null): string {
  return page === null
    ? "Wait ah, opening your PDF…"
    : `Wait ah, reading page ${page} of ${total}…`;
}

/** Heading and body for the scan / not-PDF / unsupported screens. */
export function problemCopy(kind: "scan" | "notPdf" | "unsupported"): { heading: string; body: string } {
  switch (kind) {
    case "scan":
      return {
        heading: "This one looks like a photo or scan.",
        body: "Photos and scans don't have the text we need to read the numbers.",
      };
    case "notPdf":
      return {
        heading: "This file isn't a PDF leh.",
        body: "Kiasu Ledger reads the PDF statement your bank emails you or lets you download. Pick that file instead.",
      };
    case "unsupported":
      return {
        heading: "We can't read this bank yet.",
        body: "Kiasu Ledger reads DBS and POSB statements for now. OCBC and UOB are coming.",
      };
  }
}

/** The OFX account type a statement suggests: credit cards are cards, the rest are savings. */
export function defaultOfxType(p: ParsedStatement): OfxAccountType {
  return p.layout === "dbs-credit" ? "CREDITCARD" : "SAVINGS";
}