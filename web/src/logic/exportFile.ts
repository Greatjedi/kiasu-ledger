/**
 * Turning one parsed statement into a downloadable file: filename, MIME
 * type and text. Pure logic, no DOM.
 */
import { toCsv, toActualBudgetCsv, toOfx } from "../../../packages/ledger-core/src/index";
import type { OfxAccountType } from "../../../packages/ledger-core/src/index";
import type { ParsedStatement } from "../../../packages/bank-parsers/src/index";
import { defaultOfxType } from "./viewModel";

export type ExportKind = "csv" | "actual" | "ofx";
export interface ExportedFile { filename: string; mime: string; text: string }

/** Keep only [A-Za-z0-9] and lowercase, so "••3334" becomes "3334". */
function alnumLower(text: string): string {
  return text.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

/** kiasu-ledger-<bank>-<account>[-currency]-<periodEnd>; the currency part only when not SGD. */
function baseName(p: ParsedStatement): string {
  const s = p.statement;
  const currency = s.currency !== "SGD" ? `-${s.currency.toLowerCase()}` : "";
  return `kiasu-ledger-${alnumLower(s.bank)}-${alnumLower(s.accountLabel)}${currency}-${s.periodEnd}`;
}

export function exportFile(kind: ExportKind, p: ParsedStatement, ofxType?: OfxAccountType): ExportedFile {
  const base = baseName(p);
  switch (kind) {
    case "csv":
      return { filename: `${base}.csv`, mime: "text/csv;charset=utf-8", text: toCsv([p.statement]) };
    case "actual":
      return { filename: `${base}-actual.csv`, mime: "text/csv;charset=utf-8", text: toActualBudgetCsv([p.statement]) };
    case "ofx":
      return { filename: `${base}.ofx`, mime: "application/x-ofx", text: toOfx(p.statement, { accountType: ofxType ?? defaultOfxType(p) }) };
  }
}