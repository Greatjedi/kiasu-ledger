/**
 * Ported from monopoly — https://github.com/benjamin-awd/monopoly
 * License: AGPL-3.0-only, commit fb93af9. This is a TypeScript port of
 * monopoly's DBS/POSB bank parser (src/monopoly/banks/dbs/dbs.py plus the
 * statement-reading behaviour in src/monopoly/statements/base.py) for the
 * four DBS layouts: credit card, deposit (savings/current), consolidated,
 * and pre-2021 consolidated ("legacy", StreamServe-rendered).
 */

import {
  parseSgdAmount,
  balanceCheck,
  type Statement,
  type BalanceResult,
  type Txn,
} from "../../ledger-core/src/index";

/** The four DBS/POSB statement layouts. */
export type DbsLayout =
  | "dbs-credit"
  | "dbs-deposit"
  | "dbs-consolidated"
  | "dbs-consolidated-legacy";

/** One parsed statement plus its balance check. */
export interface ParsedStatement {
  readonly layout: DbsLayout;
  readonly statement: Statement;
  readonly balance: BalanceResult;
  readonly warnings: readonly string[];
}

// ---------------------------------------------------------------------------
// Shared constants (ported from monopoly's SharedPatterns / ISO8601 regexes)
// ---------------------------------------------------------------------------

/** Month name (first three letters, any case) to 1-based month number. */
const MONTH_INDEX: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Detection header patterns, in monopoly's statement_configs order. */
const LEGACY_HEADER = /Date\s+Description\s+Withdrawal\s+Deposit\s+Balance/;
const CREDIT_HEADER = /DATE.*DESCRIPTION.*AMOUNT/;
const CONSOLIDATED_HEADER = /Date\s+Description\s+Withdrawal/;
const DEBIT_HEADER = /WITHDRAWAL.*DEPOSIT.*BALANCE/;

/** "Account No. 123-456789-0" section opener (monopoly CONSOLIDATED_ACCOUNT). */
const ACCOUNT_SECTION = /Account No\.\s*(\d{3}-\d{1,6}-\d{1,6})/;
/** "CURRENCY: UNITED STATES DOLLAR" section header. */
const CURRENCY_HEADER = /^\s*CURRENCY:\s+(\S(?:.*\S)?)\s*$/;
/** "Balance Brought Forward" row. */
const BROUGHT_FORWARD = /Balance\s+Brought\s+Forward/i;
/** "Balance Carried Forward" / "Total Balance Carried Foward[ in SGD]:" rows. */
const CARRIED_FORWARD = /Balance\s+Carried\s+(?:Foward|Forward)/i;
/** A transaction section's column header row. */
const TXN_TABLE_HEADER = /^\s*Date\s+Description\s+Withdrawal/;
/** "Account No.: 098-7-654321" in the old deposit layout header block. */
const DEPOSIT_ACCOUNT = /Account No\.:\s*([\d-]+)/i;
/** Credit card header, e.g. "CARD NO.: 4111 2222 3333 4444". */
const CARD_NO = /CARD NO\.:\s*(\d{4}(?:\s+\d{4}){3})/i;
/** "PREVIOUS BALANCE 1,200.00" opening row of a credit card section. */
const PREVIOUS_BALANCE = /^\s*PREVIOUS BALANCE\b/i;
/** The card's "TOTAL: 550.00" closing row (not SUB-TOTAL or GRAND TOTAL). */
const CARD_TOTAL = /^TOTAL:\s/;
/** "as at 31 Dec 2020" (statement period end). */
const AS_AT_DATE = /as at\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i;
/** "STATEMENT DATE" label row of a credit statement. */
const STATEMENT_DATE_LABEL = /STATEMENT DATE/i;
/** A bare "20 Nov 2023" date. */
const FULL_DATE = /(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/;
/** DD/MM/YYYY transaction date (consolidated layout). */
const DD_MM_YYYY = /^\s*(\d{2})\/(\d{2})\/(\d{4})\s*/;
/** "02 Nov" / "03 Jun" / "05 NOV" transaction date (deposit and legacy). */
const DD_MON = /^\s*(\d{2})\s+([A-Za-z]{3})\s+/;
/** Amounts with a mandatory decimal part, e.g. "1,250.00". */
const AMOUNT = /\d[\d,]*\.\d+/g;
/** Credit-statement amount, optionally suffixed with CR or DR. */
const CREDIT_AMOUNT = /\d[\d,]*\.\d+(?:\s*(?:CR|DR))?\b/gi;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** ISO yyyy-mm-dd when day/month are in range, else null. */
function isoDate(year: number, month: number, day: number): string | null {
  if (
    !Number.isInteger(year) || year < 1900 || year > 2200 ||
    month < 1 || month > 12 || day < 1 || day > 31
  ) {
    return null;
  }
  return `${String(year)}-${pad2(month)}-${pad2(day)}`;
}

/** Month number from a 3-letter month name, or null when unknown. */
function monthFromName(name: string): number | null {
  const m = MONTH_INDEX[name.slice(0, 3).toLowerCase()];
  return m === undefined ? null : m;
}

/** "••" + last four digits of an account or card number. */
function accountLabel(account: string): string {
  const digits = account.replace(/\D/g, "");
  return `••${digits.slice(-4)}`;
}

/** Map a printed currency name to a code; unknown names are kept as-is. */
function mapCurrency(name: string): string {
  const trimmed = name.trim();
  const upper = trimmed.toUpperCase();
  if (upper === "SINGAPORE DOLLAR") return "SGD";
  if (upper === "UNITED STATES DOLLAR") return "USD";
  return trimmed;
}

// ---------------------------------------------------------------------------
// Layout text scanning helpers
// ---------------------------------------------------------------------------

/** One amount found in a line, with its character positions. */
interface Amount {
  readonly raw: string;
  /** Character index where the amount starts in the scanned text. */
  readonly start: number;
  /** Character index just past the amount's last character. */
  readonly end: number;
  readonly cents: number;
}

/**
 * Find every amount in `text` with its character positions.
 *
 * @throws {RangeError} when an amount is not parseable (delegated to
 * parseSgdAmount); callers turn that into a warning and skip the line.
 */
function scanAmounts(text: string, offset = 0): Amount[] {
  const out: Amount[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const raw = m[0] as string;
    const start = offset + (m.index ?? 0);
    out.push({ raw, start, end: start + raw.length, cents: parseSgdAmount(raw) });
  }
  return out;
}

/** Where the Withdrawal / Deposit / Balance columns start on a header row. */
interface Columns {
  readonly withdrawal: number;
  readonly deposit: number;
  readonly balance: number;
}

/** Columns from a "Date Description Withdrawal Deposit Balance" header row. */
function columnsFromHeader(header: string): Columns | null {
  const withdrawal = header.search(/Withdrawal/i);
  const deposit = header.search(/Deposit/i);
  const balance = header.search(/Balance/i);
  if (withdrawal < 0 || deposit < 0 || balance < 0) {
    return null;
  }
  return { withdrawal, deposit, balance };
}

/**
 * Which column an amount sits in, decided by comparing the amount's END
 * position with the header's column start positions (amounts are
 * right-aligned under their column).
 */
function amountColumn(amount: Amount, cols: Columns): "withdrawal" | "deposit" | "balance" {
  if (amount.end >= cols.balance) return "balance";
  if (amount.end >= cols.deposit) return "deposit";
  return "withdrawal";
}

/** A half-built transaction awaiting its continuation lines. */
interface TxnDraft {
  date: string;
  readonly descParts: string[];
  readonly amountCents: number;
  readonly balanceAfterCents: number | null;
  readonly raw: string;
}

/** Lines that end a run of description continuation lines. */
function isContinuationStop(line: string): boolean {
  const t = line.trim();
  if (t === "") return true;
  if (DD_MM_YYYY.test(line) || DD_MON.test(line)) return true;
  if (/^Total\b/i.test(t)) return true;
  if (CARRIED_FORWARD.test(t) || BROUGHT_FORWARD.test(t)) return true;
  if (CURRENCY_HEADER.test(line)) return true;
  return false;
}

/** Join a draft's description parts with single spaces and trim. */
function finishTxn(draft: TxnDraft): Txn {
  return {
    date: draft.date,
    description: draft.descParts.join(" ").trim(),
    amountCents: draft.amountCents,
    balanceAfterCents: draft.balanceAfterCents,
    raw: draft.raw,
  };
}

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

function anyPage(pages: readonly string[], pattern: RegExp): boolean {
  return pages.some((page) => pattern.test(page));
}

/**
 * Decide which DBS layout the given `pdftotext -layout` pages use.
 *
 * Checks monopoly's statement_configs order: consolidated_legacy first (its
 * header is unique to pre-2021 consolidated statements), then credit,
 * consolidated, and finally deposit ("dbs-deposit"). Returns null when no
 * DBS header pattern matches.
 */
export function detectDbsLayout(pages: readonly string[]): DbsLayout | null {
  if (anyPage(pages, LEGACY_HEADER)) return "dbs-consolidated-legacy";
  if (anyPage(pages, CREDIT_HEADER)) return "dbs-credit";
  if (anyPage(pages, CONSOLIDATED_HEADER)) return "dbs-consolidated";
  if (anyPage(pages, DEBIT_HEADER)) return "dbs-deposit";
  return null;
}

/** Parse DBS/POSB layout-text pages into statements, one per account/card. */
export function parseDbs(pages: readonly string[]): ParsedStatement[] {
  const layout = detectDbsLayout(pages);
  if (layout === null) {
    return [];
  }
  switch (layout) {
    case "dbs-credit":
      return parseCredit(pages);
    case "dbs-deposit":
      return parseDeposit(pages);
    default:
      return parseConsolidated(pages, layout);
  }
}

// ---------------------------------------------------------------------------
// Period end
// ---------------------------------------------------------------------------

/** First "as at DD Mon YYYY" phrase in the pages, case-insensitive. */
function findAsAtDate(pages: readonly string[]): string | null {
  const text = pages.join("\n");
  const m = AS_AT_DATE.exec(text);
  if (m === null) {
    return null;
  }
  const month = monthFromName(m[2] as string);
  if (month === null) {
    return null;
  }
  return isoDate(Number(m[3]), month, Number(m[1]));
}

/** Year of an ISO yyyy-mm-dd string, or null. */
function yearOf(iso: string | null): number | null {
  if (iso === null) return null;
  return Number(iso.slice(0, 4));
}

// ---------------------------------------------------------------------------
// Consolidated (and legacy) layouts
// ---------------------------------------------------------------------------

interface CurrencyBlock {
  readonly currency: string | null;
  opening: number | undefined;
  closing: number | undefined;
  readonly drafts: TxnDraft[];
}

function parseConsolidated(
  pages: readonly string[],
  layout: "dbs-consolidated" | "dbs-consolidated-legacy",
): ParsedStatement[] {
  const warnings: string[] = [];
  const lines: string[] = [];
  for (const page of pages) {
    for (const line of page.split("\n")) {
      lines.push(line);
    }
  }

  const periodEnd = findAsAtDate(pages);
  if (periodEnd === null) {
    warnings.push("no 'as at DD Mon YYYY' phrase found; periodEnd unavailable");
  }
  const periodEndYear = yearOf(periodEnd);

  // Transaction section openers: an "Account No. ddd-dddddd-d" row whose
  // next non-empty row is the "Date ... Description ... Withdrawal" header.
  // This keeps structured-deposit, unit-trust and loan tables out.
  const sections: { account: string; start: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = ACCOUNT_SECTION.exec(lines[i] as string);
    if (m === null) continue;
    let j = i + 1;
    while (j < lines.length && (lines[j] as string).trim() === "") j++;
    if (j < lines.length && TXN_TABLE_HEADER.test(lines[j] as string)) {
      sections.push({ account: m[1] as string, start: i });
    }
  }
  if (sections.length === 0) {
    warnings.push("no transaction sections found");
    return [];
  }

  const results: ParsedStatement[] = [];

  for (let s = 0; s < sections.length; s++) {
    const section = sections[s] as { account: string; start: number };
    // The section body runs to the next section opener or, whichever comes
    // first, the "Balance Carried Forward" row that closes the table. For a
    // multi-currency account (which prints one carried-forward row per
    // CURRENCY section) the closing row is the first one AFTER the last
    // CURRENCY header, so earlier currency sections stay inside the body.
    let end = s + 1 < sections.length ? (sections[s + 1] as { start: number }).start : lines.length;
    let lastCurrency = -1;
    for (let i = section.start + 1; i < end; i++) {
      if (CURRENCY_HEADER.test(lines[i] as string)) {
        lastCurrency = i;
      }
    }
    for (let i = Math.max(section.start + 1, lastCurrency + 1); i < end; i++) {
      if (CARRIED_FORWARD.test(lines[i] as string)) {
        end = i + 1;
        break;
      }
    }

    // Column positions come from the section's own table header row.
    let cols: Columns | null = null;
    for (let i = section.start; i < end; i++) {
      const line = lines[i] as string;
      if (TXN_TABLE_HEADER.test(line)) {
        cols = columnsFromHeader(line);
        if (cols === null) {
          warnings.push(`unparseable table header in section ${section.account}`);
        }
        break;
      }
    }

    const blocks: CurrencyBlock[] = [{ currency: null, opening: undefined, closing: undefined, drafts: [] }];
    let pending: TxnDraft | null = null;

    for (let i = section.start + 1; i < end; i++) {
      const line = lines[i] as string;
      const block = blocks[blocks.length - 1] as CurrencyBlock;

      const currencyMatch = CURRENCY_HEADER.exec(line);
      if (currencyMatch !== null) {
        blocks.push({ currency: currencyMatch[1] as string, opening: undefined, closing: undefined, drafts: [] });
        pending = null;
        continue;
      }

      if (BROUGHT_FORWARD.test(line)) {
        try {
          const amounts = scanAmounts(line);
          const last = amounts[amounts.length - 1];
          if (last !== undefined) block.opening = last.cents;
        } catch {
          warnings.push(`unmatched amount on line: "${line.trim()}"`);
        }
        pending = null;
        continue;
      }

      if (CARRIED_FORWARD.test(line)) {
        try {
          const amounts = scanAmounts(line);
          const last = amounts[amounts.length - 1];
          if (last !== undefined) block.closing = last.cents;
        } catch {
          warnings.push(`unmatched amount on line: "${line.trim()}"`);
        }
        pending = null;
        continue;
      }

      const dm = layout === "dbs-consolidated" ? DD_MM_YYYY.exec(line) : DD_MON.exec(line);
      if (dm !== null) {
        let date: string | null = null;
        if (layout === "dbs-consolidated") {
          date = isoDate(Number(dm[3]), Number(dm[2]), Number(dm[1]));
        } else if (periodEndYear !== null) {
          const month = monthFromName(dm[2] as string);
          if (month !== null) date = isoDate(periodEndYear, month, Number(dm[1]));
        }
        if (date === null) {
          warnings.push(`unmatched line: "${line.trim()}"`);
          pending = null;
          continue;
        }
        try {
          if (cols === null) {
            warnings.push(`no column header for section ${section.account}; line skipped: "${line.trim()}"`);
            pending = null;
            continue;
          }
          const rest = line.slice(dm[0].length);
          const amounts = scanAmounts(rest, dm[0].length);
          const activity = amounts.filter((a) => a.end < cols.balance);
          if (activity.length === 0) {
            // A dated row with only a balance is not a transaction
            // (monopoly's NONEMPTY_DESCRIPTION / transaction_bound).
            warnings.push(`skipped balance-only line: "${line.trim()}"`);
            pending = null;
            continue;
          }
          const first = activity[0] as Amount;
          const descBase = rest.slice(0, first.start - dm[0].length).trim();
          if (descBase === "") {
            warnings.push(`skipped line without description: "${line.trim()}"`);
            pending = null;
            continue;
          }
          const column = amountColumn(first, cols);
          const sign = column === "deposit" ? 1 : -1;
          const balanceAmount = amounts.find((a) => a.end >= cols.balance);
          pending = {
            date,
            descParts: [descBase],
            amountCents: sign * first.cents,
            balanceAfterCents: balanceAmount?.cents ?? null,
            raw: line,
          };
          block.drafts.push(pending);
        } catch {
          warnings.push(`unmatched line: "${line.trim()}"`);
          pending = null;
        }
        continue;
      }

      // Not a dated row: a continuation line when one is pending.
      if (pending !== null && !isContinuationStop(line)) {
        pending.descParts.push(line.trim());
      }
      pending = null;
    }

    for (const block of blocks) {
      if (block.opening === undefined && block.closing === undefined && block.drafts.length === 0) {
        continue; // empty pre-currency block of a multi-currency account
      }
      if (block.opening === undefined) {
        warnings.push(`no "Balance Brought Forward" for account ${section.account}`);
      }
      if (block.closing === undefined) {
        warnings.push(`no "Balance Carried Forward" for account ${section.account}`);
      }
      const txns = block.drafts.map(finishTxn);
      const statement: Statement = {
        bank: "DBS",
        accountLabel: accountLabel(section.account),
        currency: block.currency === null ? "SGD" : mapCurrency(block.currency),
        periodStart: txns.length > 0
          ? txns.map((t) => t.date).reduce((a, b) => (a <= b ? a : b))
          : (periodEnd ?? ""),
        periodEnd: periodEnd ?? "",
        openingBalanceCents: block.opening ?? 0,
        closingBalanceCents: block.closing ?? 0,
        txns,
      };
      results.push({ layout, statement, balance: balanceCheck(statement), warnings: [...warnings] });
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Deposit layout (old per-account statement, monopoly's "debit" config)
// ---------------------------------------------------------------------------

function parseDeposit(pages: readonly string[]): ParsedStatement[] {
  const warnings: string[] = [];
  const lines: string[] = [];
  for (const page of pages) {
    for (const line of page.split("\n")) {
      lines.push(line);
    }
  }

  const periodEnd = findAsAtDate(pages);
  if (periodEnd === null) {
    warnings.push("no 'As at DD Mon YYYY' header found; periodEnd unavailable");
  }
  const periodEndYear = yearOf(periodEnd);

  let account = "";
  for (const line of lines) {
    const m = DEPOSIT_ACCOUNT.exec(line);
    if (m !== null) {
      account = m[1] as string;
      break;
    }
  }
  if (account === "") {
    warnings.push("no account number found");
    return [];
  }

  let cols: Columns | null = null;
  for (const line of lines) {
    if (/WITHDRAWAL/i.test(line) && /DEPOSIT/i.test(line) && /BALANCE/i.test(line)) {
      const w = line.search(/WITHDRAWAL/i);
      const d = line.search(/DEPOSIT/i);
      const b = line.search(/BALANCE/i);
      cols = { withdrawal: w, deposit: d, balance: b };
      break;
    }
  }
  if (cols === null) {
    warnings.push("no WITHDRAWAL/DEPOSIT/BALANCE header found");
    return [];
  }

  let opening: number | undefined;
  let closing: number | undefined;
  const drafts: TxnDraft[] = [];
  let pending: TxnDraft | null = null;

  for (const line of lines) {
    const t = line.trim();
    if (BROUGHT_FORWARD.test(line)) {
      try {
        const amounts = scanAmounts(line);
        const last = amounts[amounts.length - 1];
        if (last !== undefined) opening = last.cents;
      } catch {
        warnings.push(`unmatched amount on line: "${t}"`);
      }
      pending = null;
      continue;
    }
    if (CARRIED_FORWARD.test(line)) {
      try {
        const amounts = scanAmounts(line);
        const last = amounts[amounts.length - 1];
        if (last !== undefined) closing = last.cents;
      } catch {
        warnings.push(`unmatched amount on line: "${t}"`);
      }
      pending = null;
      continue;
    }

    const dm = DD_MON.exec(line);
    if (dm !== null) {
      const month = monthFromName(dm[2] as string);
      const date =
        month !== null && periodEndYear !== null
          ? isoDate(periodEndYear, month, Number(dm[1]))
          : null;
      if (date === null) {
        warnings.push(`unmatched line: "${t}"`);
        pending = null;
        continue;
      }
      try {
        const rest = line.slice(dm[0].length);
        const amounts = scanAmounts(rest, dm[0].length);
        const activity = amounts.filter((a) => a.end < cols.balance);
        if (activity.length === 0) {
          warnings.push(`skipped balance-only line: "${t}"`);
          pending = null;
          continue;
        }
        const first = activity[0] as Amount;
        const descBase = rest.slice(0, first.start - dm[0].length).trim();
        if (descBase === "") {
          warnings.push(`skipped line without description: "${t}"`);
          pending = null;
          continue;
        }
        const column = amountColumn(first, cols);
        const sign = column === "deposit" ? 1 : -1;
        const balanceAmount = amounts.find((a) => a.end >= cols.balance);
        pending = {
          date,
          descParts: [descBase],
          amountCents: sign * first.cents,
          balanceAfterCents: balanceAmount?.cents ?? null,
          raw: line,
        };
        drafts.push(pending);
      } catch {
        warnings.push(`unmatched line: "${t}"`);
        pending = null;
      }
      continue;
    }

    if (pending !== null && !isContinuationStop(line)) {
      pending.descParts.push(t);
    }
    pending = null;
  }

  const txns = drafts.map(finishTxn);
  const statement: Statement = {
    bank: "DBS",
    accountLabel: accountLabel(account),
    currency: "SGD",
    periodStart: txns.length > 0
      ? txns.map((t) => t.date).reduce((a, b) => (a <= b ? a : b))
      : (periodEnd ?? ""),
    periodEnd: periodEnd ?? "",
    openingBalanceCents: opening ?? 0,
    closingBalanceCents: closing ?? 0,
    txns,
  };
  return [{ layout: "dbs-deposit", statement, balance: balanceCheck(statement), warnings }];
}

// ---------------------------------------------------------------------------
// Credit card layout (monopoly's "credit" config)
// ---------------------------------------------------------------------------

function parseCredit(pages: readonly string[]): ParsedStatement[] {
  const warnings: string[] = [];
  const lines: string[] = [];
  for (const page of pages) {
    for (const line of page.split("\n")) {
      lines.push(line);
    }
  }

  // Statement date: the first "DD Mon YYYY" at or below the STATEMENT DATE
  // label row (the values sit on the row under the labels).
  let statementDate: string | null = null;
  let statementYear: number | null = null;
  let statementMonth: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (!STATEMENT_DATE_LABEL.test(lines[i] as string)) continue;
    for (let j = i; j < Math.min(i + 5, lines.length); j++) {
      const m = FULL_DATE.exec(lines[j] as string);
      if (m === null) continue;
      const month = monthFromName(m[2] as string);
      if (month === null) continue;
      const iso = isoDate(Number(m[3]), month, Number(m[1]));
      if (iso !== null) {
        statementDate = iso;
        statementYear = Number(m[3]);
        statementMonth = month;
        break;
      }
    }
    if (statementDate !== null) break;
  }
  if (statementDate === null) {
    warnings.push("no STATEMENT DATE found; card statements not parsed");
    return [];
  }

  const results: ParsedStatement[] = [];
  const cardStarts: { card: string; start: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = CARD_NO.exec(lines[i] as string);
    if (m !== null) {
      cardStarts.push({ card: m[1] as string, start: i });
    }
  }

  for (let s = 0; s < cardStarts.length; s++) {
    const section = cardStarts[s] as { card: string; start: number };
    const end = s + 1 < cardStarts.length ? (cardStarts[s + 1] as { start: number }).start : lines.length;

    let opening: number | undefined;
    let closing: number | undefined;
    const txns: Txn[] = [];

    for (let i = section.start; i < end; i++) {
      const line = lines[i] as string;
      const t = line.trim();

      if (PREVIOUS_BALANCE.test(line)) {
        try {
          const amounts = scanAmounts(line);
          const first = amounts[0];
          if (first !== undefined) opening = -Math.abs(first.cents);
        } catch {
          warnings.push(`unmatched amount on line: "${t}"`);
        }
        continue;
      }
      if (CARD_TOTAL.test(t)) {
        try {
          const amounts = scanAmounts(line);
          const first = amounts[0];
          if (first !== undefined) closing = -Math.abs(first.cents);
        } catch {
          warnings.push(`unmatched amount on line: "${t}"`);
        }
        continue;
      }

      const dm = DD_MON.exec(line);
      if (dm === null) continue; // description continuation and other rows are not appended
      const month = monthFromName(dm[2] as string);
      if (month === null || statementYear === null || statementMonth === null) {
        warnings.push(`unmatched line: "${t}"`);
        continue;
      }
      // Months after the statement month belong to the previous year.
      const year = month > statementMonth ? statementYear - 1 : statementYear;
      const date = isoDate(year, month, Number(dm[1]));
      if (date === null) {
        warnings.push(`unmatched line: "${t}"`);
        continue;
      }
      try {
        const rest = line.slice(dm[0].length);
        let raw: string | null = null;
        let descEnd = rest.length;
        for (const m of rest.matchAll(CREDIT_AMOUNT)) {
          raw = m[0] as string;
          descEnd = m.index ?? 0;
          break;
        }
        if (raw === null) {
          warnings.push(`skipped dated line without amount: "${t}"`);
          continue;
        }
        const description = rest.slice(0, descEnd).trim();
        if (description === "") {
          warnings.push(`skipped line without description: "${t}"`);
          continue;
        }
        const cents = parseSgdAmount(raw);
        // A CR suffix (payment or refund) is positive; purchases are negative.
        const amountCents = /\bCR\b/i.test(raw) ? Math.abs(cents) : -Math.abs(cents);
        txns.push({
          date,
          description,
          amountCents,
          balanceAfterCents: null,
          raw: line,
        });
      } catch {
        warnings.push(`unmatched line: "${t}"`);
      }
    }

    const statement: Statement = {
      bank: "DBS",
      accountLabel: accountLabel(section.card),
      currency: "SGD",
      periodStart: txns.length > 0
        ? txns.map((t) => t.date).reduce((a, b) => (a <= b ? a : b))
        : statementDate,
      periodEnd: statementDate,
      openingBalanceCents: opening ?? 0,
      closingBalanceCents: closing ?? 0,
      txns,
    };
    if (opening === undefined) {
      warnings.push(`no PREVIOUS BALANCE for card ${section.card}`);
    }
    if (closing === undefined) {
      warnings.push(`no TOTAL for card ${section.card}`);
    }
    results.push({ layout: "dbs-credit", statement, balance: balanceCheck(statement), warnings: [...warnings] });
  }

  return results;
}