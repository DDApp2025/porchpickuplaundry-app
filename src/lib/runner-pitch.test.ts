import { describe, expect, it } from "vitest";
import { runnerPitchNumbers, runnerSharePct } from "./runner-pitch";

const settings = { platform_fee_pct: 14, per_bag_cents: 3499, min_bags: 2 };

describe("runnerPitchNumbers", () => {
  it("computes the Linen Concierge page numbers from settings", () => {
    expect(runnerPitchNumbers(settings)).toEqual({ runnerPct: 86, standardPay: "$60.18", standardBags: 2, rushPct: 25 });
  });

  it("follows a fee change (14 percent platform fee gives 86 percent and $60.18)", () => {
    const n = runnerPitchNumbers({ ...settings, platform_fee_pct: 14 });
    expect(n.runnerPct).toBe(86);
    expect(n.standardPay).toBe("$60.18");
    expect(runnerSharePct({ platform_fee_pct: 14 })).toBe(86);
  });
});
