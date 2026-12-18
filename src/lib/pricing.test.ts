import { describe, expect, it } from "vitest";
import { billedBags, buildSpecialtyItems, formatCents, invoiceLineItems, parseBags, parseRush, priceLateCancel, priceOrder, readSpecialtyItems, specialtyLabel } from "./pricing";

const base = { perBagCents: 3499, minBags: 2, platformFeePct: 14 };

describe("priceOrder", () => {
  it("prices the 2 bag minimum at $69.98 with a 14/86 split (rounded to the nearest cent)", () => {
    const p = priceOrder({ ...base, bags: 2 });
    expect(p.totalCents).toBe(6998);
    expect(p.deliveryFeeCents).toBe(0);
    expect(p.platformFeeCents).toBe(980);
    expect(p.runnerPayoutCents).toBe(6018);
  });

  it("bills fewer than 2 bags as the 2-bag minimum (no delivery fee any more)", () => {
    const p = priceOrder({ ...base, bags: 1 });
    expect(p.bagsCents).toBe(6998);
    expect(p.deliveryFeeCents).toBe(0);
    expect(p.totalCents).toBe(6998);
    expect(billedBags(1, 2)).toBe(2);
    expect(billedBags(3, 2)).toBe(3);
  });

  it("always splits the full total with no lost cents", () => {
    for (let bags = 1; bags <= 12; bags++) {
      const p = priceOrder({ ...base, bags });
      expect(p.platformFeeCents + p.runnerPayoutCents).toBe(p.totalCents);
    }
  });

  it("pays the Linen Concierge 86 percent", () => {
    const p = priceOrder({ ...base, bags: 4 });
    expect(p.totalCents).toBe(13996);
    // platform round(13996 x 0.14) = 1959; Linen Concierge 12037
    expect(p.runnerPayoutCents).toBe(12037);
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
    expect(formatCents(6998)).toBe("$69.98");
    expect(formatCents(623)).toBe("$6.23");
  });
});

describe("rush service", () => {
  it("adds 25 percent of the subtotal and the Linen Concierge gets 86 percent of the whole total", () => {
    const p = priceOrder({ ...base, bags: 2, rush: true });
    // 6998 x 0.25 = 1749.5, rounded to 1750
    expect(p.rushFeeCents).toBe(1750);
    expect(p.totalCents).toBe(8748);
    expect(p.platformFeeCents).toBe(1225);
    expect(p.runnerPayoutCents).toBe(7523);
  });

  it("applies to the minimum and specialty items too", () => {
    const items = [{ kind: "comforter" as const, label: "Comforter", count: 1, unit_cents: 3000 }];
    const p = priceOrder({ ...base, bags: 1, rush: true, specialtyItems: items });
    // 6998 minimum + 3000 comforter = 9998 subtotal, rush 2499.5 rounds to 2500
    expect(p.specialtyCents).toBe(3000);
    expect(p.rushFeeCents).toBe(2500);
    expect(p.totalCents).toBe(12498);
    expect(p.platformFeeCents + p.runnerPayoutCents).toBe(12498);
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
    expect(p.totalCents).toBe(14998);
    // platform round(14998 x 0.14) = 2100; Linen Concierge 12898
    expect(p.runnerPayoutCents).toBe(12898);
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
    per_bag_cents: 3499,
    delivery_fee_cents: 0,
    specialty_items: [{ kind: "large_blanket", label: "Large blanket", count: 2, unit_cents: 1500 }],
    rush_fee_cents: 2500,
  };

  it("lists bags, specialty items and rush, adding up to the total", () => {
    const lines = invoiceLineItems(order);
    expect(lines).toEqual([
      { label: "2 bags at $34.99", cents: 6998 },
      { label: "2 Large blankets at $15.00", cents: 3000 },
      { label: "Rush service (+25 percent)", cents: 2500 },
    ]);
    const p = priceOrder({ ...base, bags: 2, rush: true, specialtyItems: readSpecialtyItems(order.specialty_items) });
    expect(lines.reduce((s, l) => s + l.cents, 0)).toBe(p.totalCents);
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
      { label: "2 bolsas a $34.99", cents: 6998 },
      { label: "Cargo de entrega por menos de 2 bolsas", cents: 1000 },
      { label: "1 edredón a $30.00", cents: 3000 },
      { label: "2 camas de perro a $20.00", cents: 4000 },
      { label: "2 cobijas grandes a $15.00", cents: 3000 },
      { label: "Servicio Rush (+25 por ciento)", cents: 2500 },
    ]);
    // Fewer than 2 bags are billed as the minimum.
    expect(invoiceLineItems({ ...order, actual_bags: 1, specialty_items: [], rush_fee_cents: 0 }, "es")).toEqual([{ label: "2 bolsas (mínimo) a $34.99", cents: 6998 }]);
    expect(invoiceLineItems({ ...order, actual_bags: 1, specialty_items: [], rush_fee_cents: 0 })).toEqual([{ label: "2 bags (minimum) at $34.99", cents: 6998 }]);
    expect(invoiceLineItems({ ...order, late_cancel_fee_cents: 1000 }, "es")).toEqual([{ label: "Cargo por cancelación tardía", cents: 1000 }]);
    expect(specialtyLabel({ kind: "comforter", label: "Comforter", count: 2 }, "es")).toBe("2 edredones");
    expect(specialtyLabel({ kind: "comforter", label: "Comforter", count: 2 })).toBe("2 Comforters");
  });
});
