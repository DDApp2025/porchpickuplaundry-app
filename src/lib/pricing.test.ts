import { describe, expect, it } from "vitest";
import { formatCents, parseBags, priceLateCancel, priceOrder } from "./pricing";

const base = { perBagCents: 3500, minBags: 2, underMinimumFeeCents: 1000, platformFeePct: 11 };

describe("priceOrder", () => {
  it("prices the 2 bag minimum at $70 with an 11/89 split", () => {
    const p = priceOrder({ ...base, bags: 2 });
    expect(p.totalCents).toBe(7000);
    expect(p.deliveryFeeCents).toBe(0);
    expect(p.platformFeeCents).toBe(770);
    expect(p.runnerPayoutCents).toBe(6230);
  });

  it("adds the $10 delivery fee under the minimum", () => {
    const p = priceOrder({ ...base, bags: 1 });
    expect(p.bagsCents).toBe(3500);
    expect(p.deliveryFeeCents).toBe(1000);
    expect(p.totalCents).toBe(4500);
    expect(p.platformFeeCents + p.runnerPayoutCents).toBe(4500);
  });

  it("always splits the full total with no lost cents", () => {
    for (let bags = 1; bags <= 12; bags++) {
      const p = priceOrder({ ...base, bags });
      expect(p.platformFeeCents + p.runnerPayoutCents).toBe(p.totalCents);
    }
  });

  it("pays the Runner 89 percent", () => {
    const p = priceOrder({ ...base, bags: 4 });
    expect(p.totalCents).toBe(14000);
    expect(p.runnerPayoutCents).toBe(12460);
  });
});

describe("priceLateCancel", () => {
  it("splits $10 as $7 Runner and $3 platform", () => {
    expect(priceLateCancel(1000, 700)).toEqual({ totalCents: 1000, runnerPayoutCents: 700, platformFeeCents: 300 });
  });
});

describe("parseBags", () => {
  it("reads the marketing site options", () => {
    expect(parseBags("2 bags")).toBe(2);
    expect(parseBags("3 bags")).toBe(3);
    expect(parseBags("5 or more bags")).toBe(5);
    expect(parseBags("Under 2 bags ($10 delivery fee)")).toBe(1);
    expect(parseBags(4)).toBe(4);
    expect(parseBags("")).toBeNull();
    expect(parseBags("lots")).toBeNull();
  });
});

describe("formatCents", () => {
  it("formats dollars", () => {
    expect(formatCents(7000)).toBe("$70.00");
    expect(formatCents(623)).toBe("$6.23");
  });
});
