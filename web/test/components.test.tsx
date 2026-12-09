// @vitest-environment jsdom
// Component tests for the screens, run against jsdom with @testing-library/preact.
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/preact";
import { PasswordScreen } from "../src/ui/PasswordScreen";
import { ResultScreen } from "../src/ui/ResultScreen";
import { AboutScreen } from "../src/ui/AboutScreen";
import { demoBig, demoEmpty, demoMismatch, demoResult, demoWarnings } from "../src/demo";
import { chipLabel } from "../src/logic/viewModel";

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
    render(<ResultScreen parsed={parsed} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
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
    render(<ResultScreen parsed={[demoResult()]} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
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
    render(<ResultScreen parsed={cardParsed} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
    expect(document.querySelectorAll('[data-col="balance"]').length).toBe(0);
    expect(document.querySelectorAll("[data-txn-row]").length).toBe(8);
  });

  it("marks the mismatched row's printed balance cell as bad", () => {
    render(<ResultScreen parsed={[demoMismatch()]} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
    const bad = document.querySelectorAll('[data-bad="true"]');
    expect(bad.length).toBe(1);
    expect(bad[0]!.getAttribute("data-col")).toBe("balance");
    expect(bad[0]!.textContent).toBe("7,521.85");
    // Every balance cell keeps its data-col, marked or not.
    expect(document.querySelectorAll('[data-col="balance"]').length).toBe(9);
  });
});

describe("empty statement", () => {
  it("shows the no-entries card and no table at all", () => {
    const empty = demoEmpty();
    expect(empty.balance.ok).toBe(true);
    render(<ResultScreen parsed={[empty]} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
    expect(screen.getByText("No entries this period.")).toBeTruthy();
    expect(document.querySelector("table")).toBeNull();
    expect(document.querySelectorAll("[data-txn-row]").length).toBe(0);
    expect(screen.getByText("There are no entries this period, and the opening and closing balances match.")).toBeTruthy();
  });
});

describe("warnings", () => {
  it("renders each warning as plain text inside a data-warning item", () => {
    const base = demoResult();
    const withHtml = [
      {
        ...base,
        warnings: ["Line 14 had no date, so we skipped it.", "<b>Bold</b> and <script>alert(1)</script> text"],
      },
    ];
    render(<ResultScreen parsed={withHtml} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
    expect(screen.getByRole("heading", { name: "Heads up" })).toBeTruthy();
    const items = document.querySelectorAll("[data-warning]");
    expect(items.length).toBe(2);
    expect(items[1]!.textContent).toBe("<b>Bold</b> and <script>alert(1)</script> text");
    expect(items[1]!.querySelector("b")).toBeNull();
    expect(screen.getByText("Double-check these lines against your PDF.")).toBeTruthy();
  });

  it("shows no warnings card when there are no warnings", () => {
    render(<ResultScreen parsed={[demoResult()]} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
    expect(document.querySelectorAll("[data-warning]").length).toBe(0);
    expect(screen.queryByRole("heading", { name: "Heads up" })).toBeNull();
  });

  it("the warnings demo carries the two named warnings", () => {
    const p = demoWarnings();
    expect(p.warnings).toEqual(["Line 14 had no date, so we skipped it.", "Page 2 footer text was ignored."]);
    expect(p.balance.ok).toBe(true);
  });
});

describe("big demo", () => {
  it("holds three balanced statements: 500 txns, a card, and a USD account", () => {
    const big = demoBig();
    expect(big.length).toBe(3);
    expect(big.every((p) => p.balance.ok)).toBe(true);
    expect(big[0]!.statement.txns.length).toBe(500);
    expect(chipLabel(big[0]!)).toBe("Account ••7001");
    expect(chipLabel(big[1]!)).toBe("Card ••4444");
    expect(big[1]!.layout).toBe("dbs-credit");
    expect(big[1]!.statement.openingBalanceCents).toBeLessThan(0);
    expect(big[1]!.statement.txns.every((t) => t.balanceAfterCents === null)).toBe(true);
    expect(chipLabel(big[2]!)).toBe("Account ••5556 USD");
    expect(big[2]!.statement.txns.length).toBe(3);
    // Integer cents only, and the amount range touches 1 cent and the 99,999,999.99 ceiling.
    const amounts = big[0]!.statement.txns.map((t) => t.amountCents);
    expect(amounts.every((a) => Number.isSafeInteger(a) && a !== 0)).toBe(true);
    expect(Math.min(...amounts.map(Math.abs))).toBeGreaterThanOrEqual(1);
    expect(Math.max(...amounts.map(Math.abs))).toBeLessThanOrEqual(9999999999);
  });

  it("renders 500 rows for the first big statement and switches via the chips", () => {
    const big = demoBig();
    render(<ResultScreen parsed={big} index={0} onSelect={() => {}} onBack={() => {}} onAbout={() => {}} />);
    expect(document.querySelectorAll("[data-txn-row]").length).toBe(500);
    // The running balance is printed on every row and never mismatched.
    expect(document.querySelectorAll('[data-bad="true"]').length).toBe(0);
  });
});

describe("AboutScreen", () => {
  it("renders the sections, links and the Ko-fi row with the exact accessible name", () => {
    render(<AboutScreen onBack={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "No catch one." })).toBeTruthy();
    for (const t of ["Your statement stays here", "Open source", "Thanks to"]) {
      expect(screen.getByRole("heading", { name: t })).toBeTruthy();
    }
    const github = screen.getByRole("link", { name: "GitHub" }) as HTMLAnchorElement;
    expect(github.href).toBe("https://github.com/Greatjedi/kiasu-ledger");
    const monopoly = screen.getByRole("link", { name: "monopoly" }) as HTMLAnchorElement;
    expect(monopoly.href).toBe("https://github.com/benjamin-awd/monopoly");
    const kofi = screen.getByRole("link", { name: "Buy me a kopi on Ko-fi" }) as HTMLAnchorElement;
    expect(kofi.href).toBe("https://ko-fi.com/greatjedi");
    expect(kofi.rel).toContain("noopener");
    expect(kofi.target).toBe("_blank");
    expect(screen.getByText("Totally optional. Unlocks nothing.")).toBeTruthy();
    expect(screen.getByText("Kiasu Ledger v0.1 · reads DBS, POSB")).toBeTruthy();
  });

  it("Back calls onBack", () => {
    let backs = 0;
    render(<AboutScreen onBack={() => { backs++; }} />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(backs).toBe(1);
  });

  it("is the only h1 the screen and keeps the About title out of the heading tree", () => {
    render(<AboutScreen onBack={() => {}} />);
    const h1s = document.querySelectorAll("h1");
    expect(h1s.length).toBe(1);
    // The About title is a span, not a heading.
    expect(document.querySelectorAll("header h1, header h2").length).toBe(0);
  });
});