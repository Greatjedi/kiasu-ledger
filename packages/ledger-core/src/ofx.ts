import type { Statement } from "./models";

/**
 * OFX 1.0.2 (SGML) export for finance apps such as Lumina Finance, Actual
 * Budget, Firefly III and GnuCash. Pure string generation: no DOM, no
 * network, no dependencies. Money is integer cents formatted with integer
 * math only (remainder + string slicing), never floats. Line endings are
 * "\r\n" everywhere, per the OFX 1.0.2 SGML profile.
 */

/** Which kind of account the statement belongs to. */
export type OfxAccountType = "CHECKING" | "SAVINGS" | "CREDITCARD";

/** Options for toOfx. */
export interface OfxOptions {
  readonly accountType: OfxAccountType;
}

/** The OFX 1.0.2 SGML header, exactly as the profile prescribes. */
const OFX_HEADER =
  "OFXHEADER:100\r\n" +
  "DATA:OFXSGML\r\n" +
  "VERSION:102\r\n" +
  "SECURITY:NONE\r\n" +
  "ENCODING:USASCII\r\n" +
  "CHARSET:1252\r\n" +
  "COMPRESSION:NONE\r\n" +
  "OLDFILEUID:NONE\r\n" +
  "NEWFILEUID:NONE\r\n" +
  "\r\n";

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

/** ISO yyyy-mm-dd to OFX YYYYMMDD: strip the hyphens, no time part. */
function isoDateToOfx(iso: string): string {
  return iso.replace(/-/g, "");
}

/** XML-escape text for OFX SGML: & first, then < and >. */
function escapeOfxText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** One FNV-1a 32-bit pass over the string, starting at the given offset. */
function fnv1a(input: string, offset: number): number {
  let hash = offset >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i) & 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0; // FNV prime, 32-bit wrap
  }
  return hash >>> 0;
}

/**
 * Stable, deterministic id for a statement line: alphanumeric, at most 32
 * characters, unique within the statement.
 *
 * Built from bank, account label, date, amount, description and the
 * occurrence number of that exact (date, amount, description) combination
 * among the earlier txns — so identical rows still get different ids, and a
 * different account gives different ids. Two 32-bit FNV-1a passes with
 * different offsets, output as 16 hex characters (8 per pass). No crypto,
 * no dependencies; Math.imul for the multiply.
 */
export function fitId(statement: Statement, index: number): string {
  const txn = statement.txns[index];
  if (txn === undefined) {
    throw new RangeError(`fitId: no txn at index ${index}`);
  }
  // Occurrence number: how many earlier txns share this exact combination.
  let occurrence = 0;
  for (let i = 0; i < index; i++) {
    const earlier = statement.txns[i];
    if (
      earlier !== undefined &&
      earlier.date === txn.date &&
      earlier.amountCents === txn.amountCents &&
      earlier.description === txn.description
    ) {
      occurrence++;
    }
  }
  const input =
    `${statement.bank}|${statement.accountLabel}|${txn.date}|` +
    `${txn.amountCents}|${txn.description}|${occurrence}`;
  const a = fnv1a(input, 0x811c9dc5).toString(16).padStart(8, "0");
  const b = fnv1a(input, 0xcbf29ce4).toString(16).padStart(8, "0");
  return a + b;
}

/** ACCTID: bank, a dash, then only the letters and digits of the label. */
function buildAcctId(statement: Statement): string {
  const digits = statement.accountLabel.replace(/[^A-Za-z0-9]/g, "");
  return `${statement.bank}-${digits}`;
}

/** The <STATUS> block shared by SONRS and the transaction aggregates. */
function statusBlock(): string[] {
  return [
    "<STATUS>",
    "<CODE>0</CODE>",
    "<SEVERITY>INFO</SEVERITY>",
    "</STATUS>",
  ];
}

/**
 * Render one statement as an OFX 1.0.2 SGML document: header, sign-on
 * block, the statement block for the chosen account type, one STMTTRN per
 * txn in input order, and the closing LEDGERBAL. "\r\n" line endings
 * everywhere, including after the final </OFX>.
 */
export function toOfx(statement: Statement, options: OfxOptions): string {
  const lines: string[] = [];

  lines.push("<OFX>");

  // Sign-on block.
  lines.push("<SIGNONMSGSRSV1>");
  lines.push("<SONRS>");
  lines.push(...statusBlock());
  lines.push(`<DTSERVER>${isoDateToOfx(statement.periodEnd)}</DTSERVER>`);
  lines.push("<LANGUAGE>ENG</LANGUAGE>");
  lines.push("</SONRS>");
  lines.push("</SIGNONMSGSRSV1>");

  // Statement block: bank accounts vs credit cards.
  const isCard = options.accountType === "CREDITCARD";
  if (isCard) {
    lines.push("<CREDITCARDMSGSRSV1>");
    lines.push("<CCSTMTTRNRS>");
    lines.push("<TRNUID>1</TRNUID>");
    lines.push(...statusBlock());
    lines.push("<CCSTMTRS>");
    lines.push(`<CURDEF>${statement.currency}</CURDEF>`);
    lines.push("<CCACCTFROM>");
    lines.push(`<ACCTID>${buildAcctId(statement)}</ACCTID>`);
    lines.push("</CCACCTFROM>");
  } else {
    lines.push("<BANKMSGSRSV1>");
    lines.push("<STMTTRNRS>");
    lines.push("<TRNUID>1</TRNUID>");
    lines.push(...statusBlock());
    lines.push("<STMTRS>");
    lines.push(`<CURDEF>${statement.currency}</CURDEF>`);
    lines.push("<BANKACCTFROM>");
    lines.push(`<BANKID>${statement.bank}</BANKID>`);
    lines.push(`<ACCTID>${buildAcctId(statement)}</ACCTID>`);
    lines.push(`<ACCTTYPE>${options.accountType}</ACCTTYPE>`);
    lines.push("</BANKACCTFROM>");
  }

  // Transactions, in input order.
  lines.push("<BANKTRANLIST>");
  lines.push(`<DTSTART>${isoDateToOfx(statement.periodStart)}</DTSTART>`);
  lines.push(`<DTEND>${isoDateToOfx(statement.periodEnd)}</DTEND>`);
  for (let i = 0; i < statement.txns.length; i++) {
    const txn = statement.txns[i];
    if (txn === undefined) continue;
    lines.push("<STMTTRN>");
    lines.push(`<TRNTYPE>${txn.amountCents > 0 ? "CREDIT" : "DEBIT"}</TRNTYPE>`);
    lines.push(`<DTPOSTED>${isoDateToOfx(txn.date)}</DTPOSTED>`);
    lines.push(`<TRNAMT>${centsToPlain(txn.amountCents)}</TRNAMT>`);
    lines.push(`<FITID>${fitId(statement, i)}</FITID>`);
    // NAME is truncated to 32 characters BEFORE escaping; MEMO keeps all.
    lines.push(`<NAME>${escapeOfxText(txn.description.slice(0, 32))}</NAME>`);
    lines.push(`<MEMO>${escapeOfxText(txn.description)}</MEMO>`);
    lines.push("</STMTTRN>");
  }
  lines.push("</BANKTRANLIST>");

  // Closing ledger balance.
  lines.push("<LEDGERBAL>");
  lines.push(`<BALAMT>${centsToPlain(statement.closingBalanceCents)}</BALAMT>`);
  lines.push(`<DTASOF>${isoDateToOfx(statement.periodEnd)}</DTASOF>`);
  lines.push("</LEDGERBAL>");

  // Close every open aggregate, ending with </OFX>.
  if (isCard) {
    lines.push("</CCSTMTRS>");
    lines.push("</CCSTMTTRNRS>");
    lines.push("</CREDITCARDMSGSRSV1>");
  } else {
    lines.push("</STMTRS>");
    lines.push("</STMTTRNRS>");
    lines.push("</BANKMSGSRSV1>");
  }
  lines.push("</OFX>");

  return OFX_HEADER + lines.join("\r\n") + "\r\n";
}