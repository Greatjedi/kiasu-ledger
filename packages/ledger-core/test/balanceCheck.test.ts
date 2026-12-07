import { describe, it, expect } from "vitest";
import { balanceCheck } from "../src/balanceCheck";
import { makeTxn, makeStatement } from "./helpers";

describe("balanceCheck", () => {
  it("passes a fully balanced statement", () => {
    const s = makeStatement(
      [
        makeTxn(50000, { date: "2025-01-02", balanceAfterCents: 150000 }),
        makeTxn(-20000, { date: "2025-01-05", balanceAfterCents: 130000 }),
        makeTxn(10000, { date: "2025-01-20", balanceAfterCents: 140000 }),
      ],
      { openingBalanceCents: 100000, closingBalanceCents: 140000 },
    );
    const r = balanceCheck(s);
    expect(r.ok).toBe(true);
    expect(r.expectedClosingCents).toBe(140000);
    expect(r.statedClosingCents).toBe(140000);
    expect(r.diffCents).toBe(0);
    expect(r.firstRunningMismatchIndex).toBeNull();
  });

  it("fails when the stated closing balance is off by one cent", () => {
    const s = makeStatement(
      [makeTxn(50000, { balanceAfterCents: 150000 })],
      { openingBalanceCents: 100000, closingBalanceCents: 150001 },
    );
    const r = balanceCheck(s);
    expect(r.ok).toBe(false);
    expect(r.expectedClosingCents).toBe(150000);
    expect(r.diffCents).toBe(1);
    expect(r.firstRunningMismatchIndex).toBeNull();
  });

  it("flags a running-balance mismatch at index 2 while the closing balance still matches", () => {
    const s = makeStatement(
      [
        makeTxn(500, { balanceAfterCents: 10500 }), // running 10500, ok
        makeTxn(-200, { balanceAfterCents: 10300 }), // running 10300, ok
        makeTxn(300, { balanceAfterCents: 99999 }), // running 10600, MISMATCH
        makeTxn(-600, { balanceAfterCents: 10000 }), // running 10000, ok
      ],
      { openingBalanceCents: 10000, closingBalanceCents: 10000 },
    );
    const r = balanceCheck(s);
    expect(r.ok).toBe(false);
    expect(r.diffCents).toBe(0);
    expect(r.firstRunningMismatchIndex).toBe(2);
  });

  it("skips txns whose balanceAfterCents is null", () => {
    const s = makeStatement(
      [
        makeTxn(500, { balanceAfterCents: null }),
        makeTxn(-200, { balanceAfterCents: 10300 }), // running includes the null-balance txn
        makeTxn(700, { balanceAfterCents: null }),
      ],
      { openingBalanceCents: 10000, closingBalanceCents: 11000 },
    );
    const r = balanceCheck(s);
    expect(r.ok).toBe(true);
    expect(r.firstRunningMismatchIndex).toBeNull();
  });

  it("still flags a mismatch on a printed balance after null-balance txns", () => {
    const s = makeStatement(
      [
        makeTxn(500, { balanceAfterCents: null }),
        makeTxn(-200, { balanceAfterCents: 99999 }), // should be 10300
      ],
      { openingBalanceCents: 10000, closingBalanceCents: 10300 },
    );
    const r = balanceCheck(s);
    expect(r.ok).toBe(false);
    expect(r.diffCents).toBe(0);
    expect(r.firstRunningMismatchIndex).toBe(1);
  });

  it("passes an empty txn list when opening equals closing", () => {
    const s = makeStatement([], {
      openingBalanceCents: 42000,
      closingBalanceCents: 42000,
    });
    const r = balanceCheck(s);
    expect(r.ok).toBe(true);
    expect(r.expectedClosingCents).toBe(42000);
    expect(r.diffCents).toBe(0);
    expect(r.firstRunningMismatchIndex).toBeNull();
  });

  it("fails an empty txn list when opening differs from closing", () => {
    const s = makeStatement([], {
      openingBalanceCents: 42000,
      closingBalanceCents: 42500,
    });
    const r = balanceCheck(s);
    expect(r.ok).toBe(false);
    expect(r.expectedClosingCents).toBe(42000);
    expect(r.diffCents).toBe(500);
  });
});