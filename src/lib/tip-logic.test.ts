import { describe, expect, it } from "vitest";
import {
  isValidTipCents,
  parseDollars,
  parseTipCents,
  parseTipChoice,
  tipChargeKey,
  tipTransferAmount,
  tipTransferGroup,
  tipTransferKey,
  tipWindow,
} from "./tip-logic";

describe("tip amounts", () => {
  it("takes the presets $3, $5 and $10", () => {
    expect(parseTipChoice("300", null)).toEqual({ ok: true, cents: 300 });
    expect(parseTipChoice("500", "")).toEqual({ ok: true, cents: 500 });
    expect(parseTipChoice("1000", undefined)).toEqual({ ok: true, cents: 1000 });
  });

  it("never picks an amount when nothing was chosen", () => {
    expect(parseTipChoice("", null)).toEqual({ ok: false, error: "choose" });
    expect(parseTipChoice(null, null)).toEqual({ ok: false, error: "choose" });
    expect(parseTipChoice("other", "  ")).toEqual({ ok: false, error: "choose" });
  });

  it("refuses an amount that is not a preset", () => {
    expect(parseTipChoice("700", null)).toEqual({ ok: false, error: "invalid" });
  });

  it("reads a typed amount in dollars, with a dot or a comma, exactly to the cent", () => {
    expect(parseTipChoice("other", "7.25")).toEqual({ ok: true, cents: 725 });
    expect(parseTipChoice("other", "$12")).toEqual({ ok: true, cents: 1200 });
    expect(parseTipChoice("other", "5,5")).toEqual({ ok: true, cents: 550 });
    expect(parseDollars("1.234")).toBeNull();
    expect(parseDollars("abc")).toBeNull();
    expect(parseDollars("-5")).toBeNull();
  });

  it("allows $1.00 to $100.00 only", () => {
    expect(parseTipChoice("other", "0.99")).toEqual({ ok: false, error: "below_min" });
    expect(parseTipChoice("other", "1")).toEqual({ ok: true, cents: 100 });
    expect(parseTipChoice("other", "100")).toEqual({ ok: true, cents: 10000 });
    expect(parseTipChoice("other", "100.01")).toEqual({ ok: false, error: "above_max" });
    expect(parseTipCents("99")).toEqual({ ok: false, error: "below_min" });
    expect(parseTipCents("10001")).toEqual({ ok: false, error: "above_max" });
    expect(parseTipCents("5.00")).toEqual({ ok: false, error: "invalid" });
    expect(isValidTipCents(500)).toBe(true);
    expect(isValidTipCents(50)).toBe(false);
    expect(isValidTipCents(5.5)).toBe(false);
  });
});

describe("the tip window", () => {
  const delivered = "2026-12-10T18:00:00.000Z";
  it("opens at delivery and closes 7 days later", () => {
    expect(tipWindow({ status: "delivered", delivered_at: delivered }, new Date("2026-12-10T18:00:01Z")).state).toBe("open");
    expect(tipWindow({ status: "completed", delivered_at: delivered }, new Date("2026-12-17T17:59:59Z")).state).toBe("open");
    expect(tipWindow({ status: "completed", delivered_at: delivered }, new Date("2026-12-17T18:00:00Z")).state).toBe("closed");
  });

  it("is not open before delivery or on a canceled order", () => {
    expect(tipWindow({ status: "out_for_delivery", delivered_at: null }).state).toBe("not_yet");
    expect(tipWindow({ status: "canceled", delivered_at: delivered }).state).toBe("not_yet");
  });
});

describe("tip money", () => {
  it("sends the whole tip once, never more", () => {
    expect(tipTransferAmount({ amount_cents: 500, transferred_cents: 0 })).toBe(500);
    expect(tipTransferAmount({ amount_cents: 500, transferred_cents: 500 })).toBe(0);
  });

  it("never sends a refunded tip, and only the kept part of a partly refunded one", () => {
    expect(tipTransferAmount({ amount_cents: 500, transferred_cents: 0, refunded_cents: 500 })).toBe(0);
    expect(tipTransferAmount({ amount_cents: 500, transferred_cents: 0, refunded_cents: 200 })).toBe(300);
  });

  it("keeps tips out of the order's transfer group and keys", () => {
    expect(tipTransferGroup("o1")).toBe("tip-o1");
    expect(tipTransferGroup("o1")).not.toBe("o1");
    expect(tipChargeKey("o1", 0)).toBe("tip-o1-0");
    expect(tipChargeKey("o1", 1)).not.toBe(tipChargeKey("o1", 0));
    expect(tipTransferKey("t1", 0)).toBe("tip-transfer-t1-0");
    expect(tipTransferKey("t1", 1)).not.toBe(tipTransferKey("t1", 0));
  });
});
