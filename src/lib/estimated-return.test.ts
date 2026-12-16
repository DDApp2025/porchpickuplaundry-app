import { describe, expect, it } from "vitest";
import { RETURN_HOURS, estimatedReturnAt } from "./estimated-return";

describe("estimatedReturnAt", () => {
  it("is 24 hours after pickup", () => {
    expect(RETURN_HOURS).toBe(24);
    const at = estimatedReturnAt({ status: "washing", picked_up_at: "2027-01-10T18:00:00Z", pickup_date: "2027-01-10" });
    expect(at?.toISOString()).toBe("2027-01-11T18:00:00.000Z");
  });

  it("is not shown once the order is delivered, completed, canceled or a no show", () => {
    for (const status of ["delivered", "completed", "canceled", "no_show"]) {
      expect(estimatedReturnAt({ status, picked_up_at: "2027-01-10T18:00:00Z", pickup_date: "2027-01-10" })).toBeNull();
    }
  });
});
