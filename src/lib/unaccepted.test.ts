import { describe, expect, it } from "vitest";
import { isUnacceptedAlertDue } from "./unaccepted";

const now = new Date("2026-12-17T20:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const open = { status: "pending", runner_id: null, pending_since: hoursAgo(2), unaccepted_alert_at: null };

describe("isUnacceptedAlertDue", () => {
  it("is due after 2 hours open with no Linen Concierge", () => {
    expect(isUnacceptedAlertDue(open, now)).toBe(true);
  });

  it("is not due before 2 hours", () => {
    expect(isUnacceptedAlertDue({ ...open, pending_since: hoursAgo(1.9) }, now)).toBe(false);
  });

  it("is not due once accepted or not pending", () => {
    expect(isUnacceptedAlertDue({ ...open, status: "accepted", runner_id: "r1" }, now)).toBe(false);
    expect(isUnacceptedAlertDue({ ...open, status: "waiting_for_runners" }, now)).toBe(false);
    expect(isUnacceptedAlertDue({ ...open, pending_since: null }, now)).toBe(false);
  });

  it("is sent once per time the order is open", () => {
    expect(isUnacceptedAlertDue({ ...open, unaccepted_alert_at: hoursAgo(0.5) }, now)).toBe(false);
    // Alerted during an earlier open stretch, then released and open again for 3 hours: due again.
    expect(isUnacceptedAlertDue({ ...open, pending_since: hoursAgo(3), unaccepted_alert_at: hoursAgo(10) }, now)).toBe(true);
  });
});
