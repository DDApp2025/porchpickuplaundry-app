import { describe, expect, it } from "vitest";
import { runnerPitchNumbers, runnerSharePct } from "./runner-pitch";

const settings = { platform_fee_pct: 14, per_bag_cents: 3500, min_bags: 2, under_minimum_fee_cents: 1000 };

describe("runnerPitchNumbers", () => {
  it("computes the Linen Concierge page numbers from settings", () => {
    expect(runnerPitchNumbers(settings)).toEqual({ runnerPct: 86, standardPay: "$60.20", standardBags: 2, rushPct: 25 });
  });

  it("follows a fee change (14 percent platform fee gives 86 percent and $60.20)", () => {
    const n = runnerPitchNumbers({ ...settings, platform_fee_pct: 14 });
    expect(n.runnerPct).toBe(86);
    expect(n.standardPay).toBe("$60.20");
    expect(runnerSharePct({ platform_fee_pct: 14 })).toBe(86);
  });
});
