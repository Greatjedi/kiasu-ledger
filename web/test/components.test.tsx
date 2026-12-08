// @vitest-environment jsdom
// Component tests for the screens, run against jsdom with @testing-library/preact.
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/preact";
import { PasswordScreen } from "../src/ui/PasswordScreen";
import { ResultScreen } from "../src/ui/ResultScreen";
import { demoMismatch, demoResult } from "../src/demo";

afterEach(cleanup);

describe("PasswordScreen", () => {
  it("shows the alert and marks the input invalid on an incorrect password", () => {
    render(
      <PasswordScreen
        fileName="eStatement_Nov2026.pdf"
        reason="incorrect"
        onUnlock={() => {}}
        onChooseDifferent={() => {}}
      />,
    );
    expect(screen.getByRole("heading", { name: "This one got password." })).toBeTruthy();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Cannot open leh.");
    expect(alert.textContent).toContain("That password didn't work.");
    const input = screen.getByLabelText("PDF password") as HTMLInputElement;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("button", { name: "Unlock and check" })).toBeTruthy();
    expect(screen.getByText("eStatement_Nov2026.pdf")).toBeTruthy();
  });

  it("has no alert when the password is merely needed", () => {
    render(
      <PasswordScreen fileName="locked.pdf" reason="needed" onUnlock={() => {}} onChooseDifferent={() => {}} />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    const input = screen.getByLabelText("PDF password") as HTMLInputElement;
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });
});

describe("ResultScreen", () => {
  it("renders one row per txn and the Show me row control for the mismatch demo", () => {
    const parsed = [demoMismatch()];
    render(<ResultScreen parsed={parsed} index={0} onSelect={() => {}} onBack={() => {}} />);
    expect(screen.getAllByRole("row").length - 1).toBe(8); // minus the header row
    expect(screen.getByRole("heading", { name: "Alamak, row 3 doesn't add up." })).toBeTruthy();

    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.getAttribute("data-txn-row") ?? "?");
    };
    try {
      fireEvent.click(screen.getByRole("button", { name: "Show me row 3" }));
    } finally {
      Element.prototype.scrollIntoView = original;
    }
    expect(scrolled).toEqual(["2"]);
    const row = document.querySelector('[data-txn-row="2"]');
    expect(row?.getAttribute("data-mismatch")).toBe("true");
    expect(document.querySelectorAll('[data-mismatch="true"]').length).toBe(1);
  });

  it("renders every txn row for the balanced demo with balance cells", () => {
    render(<ResultScreen parsed={[demoResult()]} index={0} onSelect={() => {}} onBack={() => {}} />);
    expect(document.querySelectorAll("[data-txn-row]").length).toBe(8);
    expect(document.querySelectorAll('[data-col="balance"]').length).toBe(9); // 8 tds + 1 th
    expect(screen.getByRole("heading", { name: "Steady lah, every cent tallies." })).toBeTruthy();
  });

  it("hides the Balance column entirely for a card statement", () => {
    const card = demoResult();
    const cardParsed = [
      {
        ...card,
        layout: "dbs-credit" as const,
        statement: { ...card.statement, txns: card.statement.txns.map((t) => ({ ...t, balanceAfterCents: null })) },
      },
    ];
    render(<ResultScreen parsed={cardParsed} index={0} onSelect={() => {}} onBack={() => {}} />);
    expect(document.querySelectorAll('[data-col="balance"]').length).toBe(0);
    expect(document.querySelectorAll("[data-txn-row]").length).toBe(8);
  });
});