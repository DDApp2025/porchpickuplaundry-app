import { describe, expect, it } from "vitest";
import { earnedAt, laMidnight, payoutWeek, sumEarnings, type EarningOrder } from "./runner-portal";

describe("laMidnight", () => {
  it("handles standard time (PST, UTC-8)", () => {
    expect(laMidnight(2026, 12, 13).toISOString()).toBe("2026-12-13T08:00:00.000Z");
  });
  it("handles daylight time (PDT, UTC-7)", () => {
    expect(laMidnight(2026, 7, 5).toISOString()).toBe("2026-07-05T07:00:00.000Z");
  });
});

describe("payoutWeek", () => {
  it("finds Sunday through Saturday in Las Vegas time", () => {
    // Wednesday 2026-12-16 at noon Las Vegas time.
    const w = payoutWeek(new Date("2026-12-16T20:00:00Z"));
    expect(w.startDate).toBe("2026-12-13");
    expect(w.endDate).toBe("2026-12-19");
    expect(w.start.toISOString()).toBe("2026-12-13T08:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-20T08:00:00.000Z");
  });

  it("treats late Saturday night in Las Vegas as the same week even though it is Sunday in UTC", () => {
    const w = payoutWeek(new Date("2026-12-20T06:30:00Z")); // Sat 2026-12-19 22:30 PST
    expect(w.startDate).toBe("2026-12-13");
  });

  it("goes back one week", () => {
    expect(payoutWeek(new Date("2026-12-16T20:00:00Z"), 1).startDate).toBe("2026-12-06");
  });

  it("crosses a month boundary", () => {
    expect(payoutWeek(new Date("2027-01-01T20:00:00Z")).startDate).toBe("2026-12-27");
  });
});

const base: EarningOrder = { status: "delivered", runner_payout_cents: 6230, late_cancel_fee_cents: 0, delivered_at: "2026-12-15T20:00:00Z", canceled_at: null };

describe("earnings", () => {
  it("counts delivered and completed orders", () => {
    expect(earnedAt(base)?.toISOString()).toBe("2026-12-15T20:00:00.000Z");
    expect(earnedAt({ ...base, status: "completed" })).not.toBeNull();
  });

  it("counts late cancel shares only when a late fee was charged", () => {
    expect(earnedAt({ ...base, status: "canceled", runner_payout_cents: 700, late_cancel_fee_cents: 1000, canceled_at: "2026-12-15T20:00:00Z" })).not.toBeNull();
    // A free cancel keeps its booking estimate in runner_payout_cents but must not count.
    expect(earnedAt({ ...base, status: "canceled", late_cancel_fee_cents: 0, canceled_at: "2026-12-15T20:00:00Z" })).toBeNull();
  });

  it("ignores orders still in progress", () => {
    expect(earnedAt({ ...base, status: "washing", delivered_at: null })).toBeNull();
  });

  it("sums by week and lifetime", () => {
    const week = payoutWeek(new Date("2026-12-16T20:00:00Z"));
    const orders = [base, { ...base, delivered_at: "2026-12-01T20:00:00Z" }];
    expect(sumEarnings(orders, week)).toBe(6230);
    expect(sumEarnings(orders)).toBe(12460);
  });
});
