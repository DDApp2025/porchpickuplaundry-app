import { describe, expect, it } from "vitest";
import { runnerPitchNumbers, runnerSharePct } from "./runner-pitch";

const settings = { platform_fee_pct: 10, per_bag_cents: 1799, min_bags: 2, rush_pct: 100 };

describe("runnerPitchNumbers", () => {
  it("computes the Linen Concierge page numbers from settings", () => {
    expect(runnerPitchNumbers(settings)).toEqual({ runnerPct: 90, standardPay: "$32.38", standardBags: 2, perBagPay: "$16.19", rushPct: 100 });
  });

  it("follows a fee change (14 percent platform fee gives 86 percent)", () => {
    const n = runnerPitchNumbers({ ...settings, platform_fee_pct: 14 });
    expect(n.runnerPct).toBe(86);
    expect(n.standardPay).toBe("$30.94");
    expect(runnerSharePct({ platform_fee_pct: 10 })).toBe(90);
  });
});
