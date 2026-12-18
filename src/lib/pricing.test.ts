import { describe, expect, it } from "vitest";
import { billedBags, buildSpecialtyItems, formatCents, invoiceLineItems, parseBags, parseRush, priceLateCancel, priceOrder, readSpecialtyItems, specialtyLabel } from "./pricing";

const base = { perBagCents: 1799, minBags: 2, platformFeePct: 10 };

describe("priceOrder", () => {
  it("prices the 2 bag minimum at $35.98 with a 10/90 split (rounded to the nearest cent)", () => {
    const p = priceOrder({ ...base, bags: 2 });
    expect(p.totalCents).toBe(3598);
    expect(p.deliveryFeeCents).toBe(0);
    expect(p.platformFeeCents).toBe(360);
    expect(p.runnerPayoutCents).toBe(3238);
  });

  it("bills fewer than 2 bags as the 2-bag minimum (no delivery fee any more)", () => {
    const p = priceOrder({ ...base, bags: 1 });
    expect(p.bagsCents).toBe(3598);
    expect(p.deliveryFeeCents).toBe(0);
    expect(p.totalCents).toBe(3598);
    expect(billedBags(1, 2)).toBe(2);
    expect(billedBags(3, 2)).toBe(3);
  });

  it("always splits the full total with no lost cents", () => {
    for (let bags = 1; bags <= 12; bags++) {
      for (const rush of [false, true]) {
        const p = priceOrder({ ...base, bags, rush });
        expect(p.platformFeeCents + p.runnerPayoutCents).toBe(p.totalCents);
      }
    }
  });

  it("pays the Linen Concierge 90 percent: 3 bags is $53.97, of which $48.57", () => {
    const p = priceOrder({ ...base, bags: 3 });
    expect(p.totalCents).toBe(5397);
    // platform round(5397 x 0.10) = 540; Linen Concierge 4857
    expect(p.runnerPayoutCents).toBe(4857);
  });

  it("keeps an order booked under the old pricing at its old numbers (25 percent Rush, 14 percent platform)", () => {
    const p = priceOrder({ perBagCents: 3499, minBags: 2, platformFeePct: 14, bags: 2, rush: true, rushPct: 25 });
    expect(p.totalCents).toBe(8748);
    expect(p.runnerPayoutCents).toBe(7523);
  });
});

describe("priceLateCancel", () => {
  it("splits $10 as $7 Linen Concierge and $3 platform", () => {
    expect(priceLateCancel(1000, 700)).toEqual({ totalCents: 1000, runnerPayoutCents: 700, platformFeeCents: 300 });
  });
});

describe("parseBags", () => {
  it("reads the marketing site options", () => {
    expect(parseBags("2 bags")).toBe(2);
    expect(parseBags("3 bags")).toBe(3);
    expect(parseBags("5 or more bags")).toBe(5);
    // An old cached page may still send this; it is billed as the minimum.
    expect(parseBags("Under 2 bags ($10 delivery fee)")).toBe(1);
    expect(parseBags(4)).toBe(4);
    expect(parseBags("")).toBeNull();
    expect(parseBags("lots")).toBeNull();
  });
});

describe("formatCents", () => {
  it("formats dollars", () => {
    expect(formatCents(3598)).toBe("$35.98");
    expect(formatCents(623)).toBe("$6.23");
  });
});

describe("rush service", () => {
  it("doubles the regular price (Rush extra 100 percent) and the Linen Concierge gets 90 percent of the whole total", () => {
    const p = priceOrder({ ...base, bags: 2, rush: true });
    expect(p.rushFeeCents).toBe(3598);
    expect(p.totalCents).toBe(7196);
    // platform round(7196 x 0.10) = 720; Linen Concierge 6476
    expect(p.platformFeeCents).toBe(720);
    expect(p.runnerPayoutCents).toBe(6476);
  });

  it("applies to the minimum and specialty items too", () => {
    const items = [{ kind: "comforter" as const, label: "Comforter", count: 1, unit_cents: 3000 }];
    const p = priceOrder({ ...base, bags: 1, rush: true, specialtyItems: items });
    // 3598 minimum + 3000 comforter = 6598 subtotal, doubled
    expect(p.specialtyCents).toBe(3000);
    expect(p.rushFeeCents).toBe(6598);
    expect(p.totalCents).toBe(13196);
    expect(p.platformFeeCents + p.runnerPayoutCents).toBe(13196);
  });

  it("rounds a Rush percent that does not divide evenly to the nearest cent", () => {
    // 3598 x 0.25 = 899.5, rounded to 900
    expect(priceOrder({ ...base, bags: 2, rush: true, rushPct: 25 }).rushFeeCents).toBe(900);
  });

  it("is zero without rush", () => {
    expect(priceOrder({ ...base, bags: 3 }).rushFeeCents).toBe(0);
  });

  it("reads the booking form checkbox", () => {
    expect(parseRush("yes")).toBe(true);
    expect(parseRush("on")).toBe(true);
    expect(parseRush("true")).toBe(true);
    expect(parseRush(undefined)).toBe(false);
    expect(parseRush("")).toBe(false);
    expect(parseRush("no")).toBe(false);
  });
});

describe("specialty items", () => {
  const prices = { comforter: 3000, dog_bed: 2000, large_blanket: 1500 };

  it("builds lines from counts, skipping zero and blank", () => {
    const items = buildSpecialtyItems({ comforter: "2", dog_bed: "0", large_blanket: "" }, prices);
    expect(items).toEqual([{ kind: "comforter", label: "Comforter", count: 2, unit_cents: 3000 }]);
  });

  it("rejects counts that are not whole numbers from 0 to 20", () => {
    expect(buildSpecialtyItems({ comforter: "-1" }, prices)).toBeNull();
    expect(buildSpecialtyItems({ comforter: "1.5" }, prices)).toBeNull();
    expect(buildSpecialtyItems({ comforter: "21" }, prices)).toBeNull();
    expect(buildSpecialtyItems({ comforter: "abc" }, prices)).toBeNull();
  });

  it("adds them to the total and the Linen Concierge share", () => {
    const items = buildSpecialtyItems({ comforter: "1", dog_bed: "1", large_blanket: "2" }, prices)!;
    const p = priceOrder({ ...base, bags: 2, specialtyItems: items });
    expect(p.specialtyCents).toBe(8000);
    expect(p.totalCents).toBe(11598);
    // platform round(11598 x 0.10) = 1160; Linen Concierge 10438
    expect(p.runnerPayoutCents).toBe(10438);
  });

  it("reads stored lines and ignores malformed ones", () => {
    expect(readSpecialtyItems([{ kind: "dog_bed", label: "Dog bed", count: 1, unit_cents: 2000 }, { kind: "sofa", count: 1, unit_cents: 1 }, null])).toEqual([
      { kind: "dog_bed", label: "Dog bed", count: 1, unit_cents: 2000 },
    ]);
    expect(readSpecialtyItems("nope")).toEqual([]);
  });
});

describe("invoiceLineItems", () => {
  const order = {
    late_cancel_fee_cents: 0,
    actual_bags: 2,
    estimated_bags: 3,
    per_bag_cents: 1799,
    delivery_fee_cents: 0,
    specialty_items: [{ kind: "large_blanket", label: "Large blanket", count: 2, unit_cents: 1500 }],
    rush_fee_cents: 6598,
    rush_pct: 100,
  };

  it("lists bags, specialty items and rush, adding up to the total", () => {
    const lines = invoiceLineItems(order);
    expect(lines).toEqual([
      { label: "2 bags at $17.99", cents: 3598 },
      { label: "2 Large blankets at $15.00", cents: 3000 },
      { label: "Rush service (+100 percent)", cents: 6598 },
    ]);
    const p = priceOrder({ ...base, bags: 2, rush: true, specialtyItems: readSpecialtyItems(order.specialty_items) });
    expect(lines.reduce((s, l) => s + l.cents, 0)).toBe(p.totalCents);
  });

  it("labels Rush on an order booked before the Rush percent was stored with the old 25 percent", () => {
    const legacy = { ...order, per_bag_cents: 3499, specialty_items: [], rush_fee_cents: 1750, rush_pct: null };
    expect(invoiceLineItems(legacy)).toEqual([
      { label: "2 bags at $34.99", cents: 6998 },
      { label: "Rush service (+25 percent)", cents: 1750 },
    ]);
  });

  it("shows only the fee on a late cancel", () => {
    expect(invoiceLineItems({ ...order, late_cancel_fee_cents: 1000 })).toEqual([{ label: "Late cancel fee", cents: 1000 }]);
  });

  it("writes the lines in Spanish when asked, with the same amounts", () => {
    const es = invoiceLineItems(
      {
        ...order,
        delivery_fee_cents: 1000,
        specialty_items: [
          { kind: "comforter", label: "Comforter", count: 1, unit_cents: 3000 },
          { kind: "dog_bed", label: "Dog bed", count: 2, unit_cents: 2000 },
          { kind: "large_blanket", label: "Large blanket", count: 2, unit_cents: 1500 },
        ],
      },
      "es",
    );
    expect(es).toEqual([
      { label: "2 bolsas a $17.99", cents: 3598 },
      { label: "Cargo de entrega por menos de 2 bolsas", cents: 1000 },
      { label: "1 edredón a $30.00", cents: 3000 },
      { label: "2 camas de perro a $20.00", cents: 4000 },
      { label: "2 cobijas grandes a $15.00", cents: 3000 },
      { label: "Servicio Rush (+100 por ciento)", cents: 6598 },
    ]);
    // Fewer than 2 bags are billed as the minimum.
    expect(invoiceLineItems({ ...order, actual_bags: 1, specialty_items: [], rush_fee_cents: 0 }, "es")).toEqual([{ label: "2 bolsas (mínimo) a $17.99", cents: 3598 }]);
    expect(invoiceLineItems({ ...order, actual_bags: 1, specialty_items: [], rush_fee_cents: 0 })).toEqual([{ label: "2 bags (minimum) at $17.99", cents: 3598 }]);
    expect(invoiceLineItems({ ...order, late_cancel_fee_cents: 1000 }, "es")).toEqual([{ label: "Cargo por cancelación tardía", cents: 1000 }]);
    expect(specialtyLabel({ kind: "comforter", label: "Comforter", count: 2 }, "es")).toBe("2 edredones");
    expect(specialtyLabel({ kind: "comforter", label: "Comforter", count: 2 })).toBe("2 Comforters");
  });
});
