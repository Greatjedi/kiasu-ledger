import { useState } from "preact/hooks";
import type { OfxAccountType } from "../../../packages/ledger-core/src/index";
import { formatCents } from "../../../packages/ledger-core/src/index";
import type { ParsedStatement } from "../../../packages/bank-parsers/src/index";
import { defaultOfxType, rowsFor, stampFor } from "../logic/viewModel";
import { AccountChips } from "./AccountChips";
import { Stamp } from "./Stamp";
import { TxnTable } from "./TxnTable";
import { ExportBar } from "./ExportBar";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "1–30 Nov 2026" in one month, "14 Oct – 20 Nov 2023" across months. */
function periodLabel(startIso: string, endIso: string): string {
  const [sy, sm, sd] = [startIso.slice(0, 4), startIso.slice(5, 7), startIso.slice(8, 10)];
  const [ey, em, ed] = [endIso.slice(0, 4), endIso.slice(5, 7), endIso.slice(8, 10)];
  const sMonth = MONTHS[Number(sm) - 1] ?? sm;
  const eMonth = MONTHS[Number(em) - 1] ?? em;
  if (sy === ey && sm === em) {
    return `${Number(sd)}–${Number(ed)} ${eMonth} ${ey}`;
  }
  return `${Number(sd)} ${sMonth} – ${Number(ed)} ${eMonth} ${ey}`;
}

/** Money tokens in a sentence, set in mono: "$3,412.50" or "USD 525.00". */
function withMonoMoney(text: string) {
  const parts: Array<{ text: string; money: boolean }> = [];
  const re = /-?(?:\$[\d,]+\.\d{2}|[A-Z]{3} [\d,]+\.\d{2})/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), money: false });
    parts.push({ text: m[0], money: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), money: false });
  return parts.map((p, i) =>
    p.money ? <span class="mono" key={i}>{p.text}</span> : <span key={i}>{p.text}</span>
  );
}

/** Scroll a transaction row into view, centred, and focus it. */
function jumpToRow(index: number) {
  const el = document.querySelector<HTMLElement>(`[data-txn-row="${index}"]`);
  if (!el) return;
  el.scrollIntoView?.({ block: "center" });
  el.focus();
}

/** The result screen: stamp, account chips, transactions and the export bar. */
export function ResultScreen({
  parsed,
  index,
  onSelect,
  onBack,
  onAbout,
}: {
  parsed: ParsedStatement[];
  index: number;
  onSelect: (index: number) => void;
  onBack: () => void;
  onAbout: () => void;
}) {
  const [ofxOverride, setOfxOverride] = useState<OfxAccountType | null>(null);
  const p = parsed[index] ?? parsed[0]!;
  const stamp = stampFor(p);
  const rows = rowsFor(p);
  const showBalance = p.statement.txns.some((t) => t.balanceAfterCents !== null);
  const ofxType = ofxOverride ?? defaultOfxType(p);
  const jumpIndex = stamp.rowIndex;

  function select(i: number) {
    setOfxOverride(null);
    onSelect(i);
  }

  return (
    <>
      <header class="site-header">
        <div class="header-left">
          <span class="wordmark">Kiasu Ledger</span>
          <span class="pill pill-header">Stays on your device</span>
        </div>
        <div class="header-actions">
          <button type="button" class="btn-link about-link" onClick={onAbout}>About</button>
          <button type="button" class="btn btn-back" onClick={onBack}>Check another one</button>
        </div>
      </header>
      <main class="page">
        <AccountChips parsed={parsed} index={index} onSelect={select} />
        <section class={stamp.tone === "check" ? "card stamp-card stamp-check" : "card stamp-card"}>
          <Stamp chop={stamp.chop} />
          <div class="stamp-body">
            <h1>{stamp.heading}</h1>
            <p class="stamp-detail">{withMonoMoney(stamp.detail)}</p>
            {jumpIndex !== null && (
              <button type="button" class="btn-link jump-link" onClick={() => jumpToRow(jumpIndex)}>
                Show me row {jumpIndex + 1}
              </button>
            )}
          </div>
          <dl class="summary">
            <div class="summary-row">
              <dt>Period</dt>
              <dd class="mono">{periodLabel(p.statement.periodStart, p.statement.periodEnd)}</dd>
            </div>
            <div class="summary-row">
              <dt>Opening</dt>
              <dd class="mono">{formatCents(p.statement.openingBalanceCents)}</dd>
            </div>
            <div class="summary-row">
              <dt>Closing</dt>
              <dd class="mono summary-closing">{formatCents(p.statement.closingBalanceCents)}</dd>
            </div>
          </dl>
        </section>
        {p.warnings.length > 0 && (
          <section class="card warnings-card">
            <h2>Heads up</h2>
            <ul class="warnings-list">
              {p.warnings.map((w, i) => (
                <li data-warning="true" key={i}>{w}</li>
              ))}
            </ul>
            <p class="warnings-note">Double-check these lines against your PDF.</p>
          </section>
        )}
        {rows.length === 0 ? (
          <div class="card empty-card">
            <p class="empty-note">No entries this period.</p>
          </div>
        ) : (
          <TxnTable rows={rows} showBalance={showBalance} />
        )}
        <ExportBar p={p} tone={stamp.tone} ofxType={ofxType} onOfxType={setOfxOverride} />
      </main>
    </>
  );
}