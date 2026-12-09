import type { RowView } from "../logic/viewModel";

/**
 * The transactions table. On phones (under 600px) CSS turns each row into
 * two stacked lines; the Balance column is dropped entirely when the bank
 * prints no row balances (card statements).
 */
export function TxnTable({ rows, showBalance }: { rows: RowView[]; showBalance: boolean }) {
  return (
    <div class="table-card">
      <table class="txn-table">
        <thead>
          <tr>
            <th class="th-date" scope="col">Date</th>
            <th class="th-what" scope="col">What</th>
            <th class="th-out" scope="col">Out</th>
            <th class="th-in" scope="col">In</th>
            {showBalance && <th class="th-balance" scope="col" data-col="balance">Balance</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const signed = r.inText !== "" ? `+${r.inText}` : `−${r.outText}`;
            return (
              <tr
                key={r.index}
                data-txn-row={r.index}
                data-mismatch={r.mismatch ? "true" : undefined}
                tabIndex={-1}
              >
                <td class="cell-date">
                  <span class="cell-date-text">{r.date}{r.mismatch ? ` · row ${r.index + 1}` : ""}</span>
                  <span class={r.inText !== "" ? "cell-amount-phone amount-in" : "cell-amount-phone"}>{signed}</span>
                </td>
                <td class="cell-what">{r.description}</td>
                <td class="cell-out">{r.outText}</td>
                <td class="cell-in">{r.inText}</td>
                {showBalance && (
                  <td
                    class={r.mismatch ? "cell-balance cell-bad" : "cell-balance"}
                    data-col="balance"
                    data-bad={r.mismatch ? "true" : undefined}
                  >
                    {r.balanceText}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}