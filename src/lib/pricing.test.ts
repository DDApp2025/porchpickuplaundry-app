import { describe, expect, it } from "vitest";
import { buildSpecialtyItems, formatCents, invoiceLineItems, parseBags, parseRush, priceLateCancel, priceOrder, readSpecialtyItems, specialtyLabel } from "./pricing";

const base = { perBagCents: 3500, minBags: 2, underMinimumFeeCents: 1000, platformFeePct: 14 };

describe("priceOrder", () => {
  it("prices the 2 bag minimum at $70 with a 14/86 split", () => {
    const p = priceOrder({ ...base, bags: 2 });
    expect(p.totalCents).toBe(7000);
    expect(p.deliveryFeeCents).toBe(0);
    expect(p.platformFeeCents).toBe(980);
    expect(p.runnerPayoutCents).toBe(6020);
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

  it("pays the Linen Concierge 86 percent", () => {
    const p = priceOrder({ ...base, bags: 4 });
    expect(p.totalCents).toBe(14000);
    expect(p.runnerPayoutCents).toBe(12040);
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

describe("rush service", () => {
  it("adds 25 percent of the subtotal and the Linen Concierge gets 86 percent of the whole total", () => {
    const p = priceOrder({ ...base, bags: 2, rush: true });
    expect(p.rushFeeCents).toBe(1750);
    expect(p.totalCents).toBe(8750);
    expect(p.platformFeeCents).toBe(1225);
    expect(p.runnerPayoutCents).toBe(7525);
  });

  it("applies to the under-minimum delivery fee and specialty items too", () => {
    const items = [{ kind: "comforter" as const, label: "Comforter", count: 1, unit_cents: 3000 }];
    const p = priceOrder({ ...base, bags: 1, rush: true, specialtyItems: items });
    // 3500 bag + 1000 delivery + 3000 comforter = 7500 subtotal, rush 1875
    expect(p.specialtyCents).toBe(3000);
    expect(p.rushFeeCents).toBe(1875);
    expect(p.totalCents).toBe(9375);
    expect(p.platformFeeCents + p.runnerPayoutCents).toBe(9375);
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
    expect(p.totalCents).toBe(15000);
    expect(p.runnerPayoutCents).toBe(12900);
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
    per_bag_cents: 3500,
    delivery_fee_cents: 0,
    specialty_items: [{ kind: "large_blanket", label: "Large blanket", count: 2, unit_cents: 1500 }],
    rush_fee_cents: 2500,
  };

  it("lists bags, specialty items and rush, adding up to the total", () => {
    const lines = invoiceLineItems(order);
    expect(lines).toEqual([
      { label: "2 bags at $35.00", cents: 7000 },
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
      { label: "2 bolsas a $35.00", cents: 7000 },
      { label: "Cargo de entrega por menos de 2 bolsas", cents: 1000 },
      { label: "1 edredón a $30.00", cents: 3000 },
      { label: "2 camas de perro a $20.00", cents: 4000 },
      { label: "2 cobijas grandes a $15.00", cents: 3000 },
      { label: "Servicio Rush (+25 por ciento)", cents: 2500 },
    ]);
    expect(invoiceLineItems({ ...order, actual_bags: 1, specialty_items: [], rush_fee_cents: 0 }, "es")).toEqual([{ label: "1 bolsa a $35.00", cents: 3500 }]);
    expect(invoiceLineItems({ ...order, late_cancel_fee_cents: 1000 }, "es")).toEqual([{ label: "Cargo por cancelación tardía", cents: 1000 }]);
    expect(specialtyLabel({ kind: "comforter", label: "Comforter", count: 2 }, "es")).toBe("2 edredones");
    expect(specialtyLabel({ kind: "comforter", label: "Comforter", count: 2 })).toBe("2 Comforters");
  });
});
