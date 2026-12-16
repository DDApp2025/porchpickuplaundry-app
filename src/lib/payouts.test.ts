import { describe, expect, it } from "vitest";
import {
  addDays,
  ageBucket,
  currentPeriod,
  dayOfWeek,
  laDateString,
  laMidnightUtc,
  lastCompletedPeriod,
  normalizePeriodStart,
  periodForDate,
  periodLabel,
} from "./payouts";

describe("calendar helpers", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("knows the day of week", () => {
    expect(dayOfWeek("2026-12-13")).toBe(0); // Sunday
    expect(dayOfWeek("2026-12-16")).toBe(3); // Wednesday
  });
});

describe("Las Vegas time", () => {
  it("midnight is 08:00 UTC in winter and 07:00 UTC in summer", () => {
    expect(laMidnightUtc("2026-12-13").toISOString()).toBe("2026-12-13T08:00:00.000Z");
    expect(laMidnightUtc("2026-07-05").toISOString()).toBe("2026-07-05T07:00:00.000Z");
  });

  it("handles the daylight saving start day", () => {
    // DST starts 2026-03-08 at 02:00 local, after midnight, so midnight is still PST.
    expect(laMidnightUtc("2026-03-08").toISOString()).toBe("2026-03-08T08:00:00.000Z");
    expect(laMidnightUtc("2026-03-09").toISOString()).toBe("2026-03-09T07:00:00.000Z");
  });

  it("reads the local date of an instant", () => {
    // 2026-12-17 06:00 UTC is still Dec 16 in Las Vegas.
    expect(laDateString(new Date("2026-12-17T06:00:00Z"))).toBe("2026-12-16");
  });
});

describe("payout periods", () => {
  it("runs Sunday to Saturday and pays the next Monday", () => {
    const p = periodForDate("2026-12-16");
    expect(p.start).toBe("2026-12-13");
    expect(p.end).toBe("2026-12-19");
    expect(p.payDate).toBe("2026-12-21");
    expect(p.startUtc.toISOString()).toBe("2026-12-13T08:00:00.000Z");
    expect(p.endUtc.toISOString()).toBe("2026-12-20T08:00:00.000Z");
  });

  it("a Sunday is the start of its own week and a Saturday the end", () => {
    expect(periodForDate("2026-12-13").start).toBe("2026-12-13");
    expect(periodForDate("2026-12-19").start).toBe("2026-12-13");
    expect(periodForDate("2026-12-20").start).toBe("2026-12-20");
  });

  it("Saturday 11pm Las Vegas still belongs to that week", () => {
    const now = new Date("2026-12-20T07:30:00Z"); // Sat Dec 19, 11:30pm PST
    expect(currentPeriod(now).start).toBe("2026-12-13");
  });

  it("last completed week is the one before the current week", () => {
    const now = new Date("2026-12-16T20:00:00Z");
    expect(lastCompletedPeriod(now).start).toBe("2026-12-06");
    expect(lastCompletedPeriod(now).end).toBe("2026-12-12");
  });

  it("normalizes any date to its Sunday", () => {
    expect(normalizePeriodStart("2026-12-18")).toBe("2026-12-13");
    expect(normalizePeriodStart("bad")).toBeNull();
    expect(normalizePeriodStart(undefined)).toBeNull();
  });

  it("labels periods", () => {
    expect(periodLabel({ start: "2026-12-13", end: "2026-12-19" })).toBe("Dec 13, 2026 to Dec 19, 2026");
  });
});

describe("ageBucket", () => {
  it("groups invoice ages", () => {
    expect(ageBucket(0)).toBe("0-7");
    expect(ageBucket(7)).toBe("0-7");
    expect(ageBucket(8)).toBe("8-14");
    expect(ageBucket(30)).toBe("15-30");
    expect(ageBucket(31)).toBe("30+");
  });
});
