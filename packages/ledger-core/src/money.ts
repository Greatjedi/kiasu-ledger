/**
 * Singapore-dollar amount parsing and integer-cent formatting.
 *
 * Money in this package is ALWAYS integer cents held in a `number`.
 * Amounts are parsed with a regular expression, then the integer part and
 * the fraction part are parsed separately with integer parsing; formatting
 * uses integer remainder and string padding only. No floating-point
 * arithmetic is involved anywhere in this module.
 */

/** Currency markers stripped from raw statement text, in strip order. */
const CURRENCY_MARKERS: readonly RegExp[] = [/SGD/g, /S\$/g, /\$/g];

/**
 * Parse a raw Singapore-dollar amount into integer cents.
 *
 * Accepted shapes (after trimming):
 * - currency markers "S$", "SGD" and "$" are stripped, thousands commas removed;
 * - 0, 1 or 2 decimal places: "5" -> 500, "5.5" -> 550, "5.05" -> 505;
 * - a trailing "CR" (optional space before it, any case) keeps it positive;
 * - a trailing "DR" (optional space before it, any case) negates it;
 * - parentheses "(12.30)" negate it;
 * - a leading "-" negates it.
 *
 * @throws {RangeError} for empty input, letters other than CR/DR, more than
 * two decimal places, two signs (e.g. "-(5)" or "-5 CR"), or a result
 * outside the Number.isSafeInteger range.
 */
export function parseSgdAmount(raw: string): number {
  let body = raw.trim();
  if (body === "") {
    throw new RangeError("parseSgdAmount: empty input");
  }

  for (const marker of CURRENCY_MARKERS) {
    body = body.replace(marker, "");
  }
  body = body.replace(/,/g, "").trim();
  if (body === "") {
    throw new RangeError(`parseSgdAmount: no amount in "${raw}"`);
  }

  // Collect sign markers; at most one is allowed.
  const markers: string[] = [];
  let negative = false;

  // Trailing CR / DR suffix, with an optional space (or spaces) before it.
  const upper = body.toUpperCase();
  if (upper.endsWith("CR") || upper.endsWith("DR")) {
    const isCr = upper.endsWith("CR");
    markers.push(isCr ? "CR" : "DR");
    negative = !isCr;
    body = body.slice(0, -2).trim();
  }

  // Leading minus sign.
  if (body.startsWith("-")) {
    markers.push("-");
    negative = true;
    body = body.slice(1).trim();
  }

  // Parentheses, e.g. "(12.30)".
  if (body.length >= 2 && body.startsWith("(") && body.endsWith(")")) {
    markers.push("()");
    negative = true;
    body = body.slice(1, -1).trim();
  }

  // A minus nested inside the parentheses, e.g. "(-5)" — a second sign.
  if (body.startsWith("-")) {
    markers.push("-");
    negative = true;
    body = body.slice(1).trim();
  }

  if (markers.length > 1) {
    throw new RangeError(
      `parseSgdAmount: conflicting signs in "${raw}" (${markers.join(" + ")})`,
    );
  }

  if (body === "") {
    throw new RangeError(`parseSgdAmount: no amount in "${raw}"`);
  }

  // Integer and fraction parts are captured separately, then parsed apart.
  const numMatch = /^(\d+)(?:\.(\d+))?$/.exec(body);
  if (numMatch === null) {
    throw new RangeError(`parseSgdAmount: invalid amount "${raw}"`);
  }
  const wholeStr = numMatch[1] ?? "";
  const fracStr = numMatch[2] ?? "";
  if (fracStr.length > 2) {
    throw new RangeError(
      `parseSgdAmount: more than 2 decimal places in "${raw}"`,
    );
  }

  const whole = Number.parseInt(wholeStr, 10);
  const frac = Number.parseInt(fracStr.padEnd(2, "0"), 10);
  let cents = whole * 100 + frac;
  if (negative) {
    cents = -cents;
  }
  if (cents === 0) {
    cents = 0; // collapse -0 to 0
  }
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(
      `parseSgdAmount: result outside safe integer range: "${raw}"`,
    );
  }
  return cents;
}

/**
 * Format integer cents the way statements print them: "-1,234.50".
 * Always two decimals, a minus sign for negatives, thousands commas.
 *
 * @throws {RangeError} if the input is not a safe integer.
 */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`formatCents: not a safe integer: ${String(cents)}`);
  }
  const negative = cents < 0;
  const abs = Math.trunc(negative ? -cents : cents);
  const frac = abs % 100; // cents within the dollar, 0..99
  // abs - frac is whole dollars x 100, so its decimal string ends in "00";
  // dropping those two digits yields the dollar part with no division.
  const dollars = String(abs - frac).slice(0, -2) || "0";
  const grouped = dollars.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fracStr = String(frac).padStart(2, "0");
  return `${negative ? "-" : ""}${grouped}.${fracStr}`;
}