import { describe, expect, it } from "vitest";
import { isRushLate, rushBookingProblem, rushDeadline, rushReturnLabel, rushRunnerLine, RUSH_CUTOFF_RULE, RUSH_MORNING_ONLY } from "./rush";

// 2027-01-10 is a Sunday in winter (Las Vegas is UTC-8).
const at = (iso: string) => new Date(iso);

describe("rushDeadline", () => {
  it("is 8 PM Las Vegas time on the pickup date", () => {
    expect(rushDeadline("2027-01-10").toISOString()).toBe("2027-01-11T04:00:00.000Z");
    // Summer (UTC-7).
    expect(rushDeadline("2027-07-10").toISOString()).toBe("2027-07-11T03:00:00.000Z");
  });
  it("stays at 8 PM on daylight saving days", () => {
    expect(rushDeadline("2027-03-14").toISOString()).toBe("2027-03-15T03:00:00.000Z");
    expect(rushDeadline("2027-11-07").toISOString()).toBe("2027-11-08T04:00:00.000Z");
  });
});

describe("rushBookingProblem", () => {
  // 2027-01-09 10:00 AM Las Vegas = 18:00 UTC.
  const morning = at("2027-01-09T18:00:00Z");
  it("allows a morning pickup booked the day before, before 8 PM", () => {
    expect(rushBookingProblem({ window: "am", pickupDate: "2027-01-10" }, morning)).toBeNull();
    expect(rushBookingProblem({ window: "am", pickupDate: "2027-01-15" }, morning)).toBeNull();
    // 7:59 PM the evening before.
    expect(rushBookingProblem({ window: "am", pickupDate: "2027-01-10" }, at("2027-01-10T03:59:00Z"))).toBeNull();
  });
  it("refuses the afternoon window", () => {
    expect(rushBookingProblem({ window: "pm", pickupDate: "2027-01-15" }, morning)).toBe(RUSH_MORNING_ONLY);
  });
  it("refuses same-day and after 8 PM the evening before", () => {
    expect(rushBookingProblem({ window: "am", pickupDate: "2027-01-09" }, morning)).toBe(RUSH_CUTOFF_RULE);
    // 8:00 PM the evening before.
    expect(rushBookingProblem({ window: "am", pickupDate: "2027-01-10" }, at("2027-01-10T04:00:00Z"))).toBe(RUSH_CUTOFF_RULE);
  });
});

describe("rushReturnLabel", () => {
  it("says today on the pickup day and the date before it", () => {
    expect(rushReturnLabel("2027-01-10", at("2027-01-10T17:00:00Z"))).toBe("today by 8 PM");
    expect(rushReturnLabel("2027-01-10", at("2027-01-09T17:00:00Z"))).toBe("by 8 PM on Sun, Jan 10, 2027");
    expect(rushRunnerLine("2027-01-10", at("2027-01-10T17:00:00Z"))).toBe("RUSH: return today by 8 PM");
  });
});

describe("isRushLate", () => {
  const order = { rush: true, status: "washing", pickup_date: "2027-01-10" };
  it("is late after 8 PM on the pickup date until delivered", () => {
    expect(isRushLate(order, at("2027-01-11T03:59:00Z"))).toBe(false);
    expect(isRushLate(order, at("2027-01-11T04:00:00Z"))).toBe(true);
    expect(isRushLate({ ...order, status: "delivered" }, at("2027-01-12T00:00:00Z"))).toBe(false);
    expect(isRushLate({ ...order, rush: false }, at("2027-01-12T00:00:00Z"))).toBe(false);
  });
});
