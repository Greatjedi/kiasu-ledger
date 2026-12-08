import type { ParsedStatement } from "../../../packages/bank-parsers/src/index";
import { chipLabel } from "../logic/viewModel";

/** One chip per statement in the file; the current one is pressed. */
export function AccountChips({
  parsed,
  index,
  onSelect,
}: {
  parsed: ParsedStatement[];
  index: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav aria-label="Accounts in this file" class="chip-nav">
      {parsed.map((p, i) => (
        <button
          type="button"
          class={i === index ? "chip chip-current" : "chip"}
          aria-pressed={i === index ? "true" : "false"}
          onClick={() => onSelect(i)}
        >
          {chipLabel(p)}
        </button>
      ))}
    </nav>
  );
}