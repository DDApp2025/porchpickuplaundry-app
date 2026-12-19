import { describe, expect, it } from "vitest";
import { isUnacceptedAlertDue, isUnacceptedCancelDue, unacceptedCancelTime, vegasTime, windowStart } from "./unaccepted";

// 2026-12-17 20:00 UTC is 12:00 PM (noon) Thursday in Las Vegas (PST, UTC-8).
const now = new Date("2026-12-17T20:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
// Picked up Saturday: 6 PM the evening before is Friday 6 PM, more than 12 hours away, so the 12 hours come first.
const open = { status: "pending", runner_id: null, pending_since: hoursAgo(12), unaccepted_alert_at: null, pickup_date: "2026-12-19", window: "am" };

describe("Las Vegas times", () => {
  it("finds the window start in Las Vegas time", () => {
    expect(windowStart({ pickup_date: "2026-12-19", window: "am" }).toISOString()).toBe("2026-12-19T16:00:00.000Z");
    expect(windowStart({ pickup_date: "2026-12-19", window: "pm" }).toISOString()).toBe("2026-12-19T20:00:00.000Z");
    // Summer (PDT, UTC-7).
    expect(vegasTime("2026-07-04", 18).toISOString()).toBe("2026-07-05T01:00:00.000Z");
  });

  it("cancels 2 hours before the window", () => {
    expect(unacceptedCancelTime({ pickup_date: "2026-12-19", window: "am" }).toISOString()).toBe("2026-12-19T14:00:00.000Z");
  });
});

describe("isUnacceptedAlertDue", () => {
  it("is due 12 hours after the order opened", () => {
    expect(isUnacceptedAlertDue(open, now)).toBe(true);
    expect(isUnacceptedAlertDue({ ...open, pending_since: hoursAgo(11.9) }, now)).toBe(false);
  });

  it("is due at 6 PM the evening before pickup when that comes first", () => {
    // Picked up Friday morning: 6 PM Thursday is 6 hours away.
    const friday = { ...open, pickup_date: "2026-12-18", pending_since: hoursAgo(1) };
    expect(isUnacceptedAlertDue(friday, now)).toBe(false);
    expect(isUnacceptedAlertDue(friday, new Date("2026-12-18T02:00:00Z"))).toBe(true);
  });

  it("is not due once accepted or not pending", () => {
    expect(isUnacceptedAlertDue({ ...open, status: "accepted", runner_id: "r1" }, now)).toBe(false);
    expect(isUnacceptedAlertDue({ ...open, status: "waiting_for_runners" }, now)).toBe(false);
    expect(isUnacceptedAlertDue({ ...open, pending_since: null }, now)).toBe(false);
  });

  it("is sent once per time the order is open", () => {
    expect(isUnacceptedAlertDue({ ...open, unaccepted_alert_at: hoursAgo(0.5) }, now)).toBe(false);
    // Alerted during an earlier open stretch, then released and open again for 13 hours: due again.
    expect(isUnacceptedAlertDue({ ...open, pending_since: hoursAgo(13), unaccepted_alert_at: hoursAgo(20) }, now)).toBe(true);
  });
});

describe("isUnacceptedCancelDue", () => {
  it("is due from 2 hours before the window while nobody accepted", () => {
    const order = { status: "pending", runner_id: null, pickup_date: "2026-12-18", window: "am" };
    expect(isUnacceptedCancelDue(order, new Date("2026-12-18T13:59:00Z"))).toBe(false);
    expect(isUnacceptedCancelDue(order, new Date("2026-12-18T14:00:00Z"))).toBe(true);
    expect(isUnacceptedCancelDue({ ...order, status: "accepted", runner_id: "r1" }, new Date("2026-12-18T15:00:00Z"))).toBe(false);
  });
});
