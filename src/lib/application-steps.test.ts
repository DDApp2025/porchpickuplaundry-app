import { describe, expect, it } from "vitest";
import { finishReminderDue, finishRemindersSent, isApplicationStarted } from "./application-steps";

const at = (h: number) => new Date(Date.parse("2026-12-23T12:00:00Z") + h * 3600_000);
const created_at = "2026-12-23T12:00:00Z";

describe("two-step application", () => {
  it("knows a started application from a finished or older one", () => {
    expect(isApplicationStarted({ application_step: "started" })).toBe(true);
    expect(isApplicationStarted({ application_step: "complete" })).toBe(false);
    expect(isApplicationStarted({})).toBe(false);
    expect(isApplicationStarted(null)).toBe(false);
    expect(isApplicationStarted("started")).toBe(false);
  });

  it("reads how many reminders went out", () => {
    expect(finishRemindersSent({})).toBe(0);
    expect(finishRemindersSent({ finish_reminders: 1 })).toBe(1);
    expect(finishRemindersSent({ finish_reminders: "2" })).toBe(2);
    expect(finishRemindersSent({ finish_reminders: -1 })).toBe(0);
  });

  it("reminds at 24 hours and 72 hours, then stops", () => {
    const started = { application_step: "started" };
    expect(finishReminderDue({ created_at, agreements: started }, at(23))).toBeNull();
    expect(finishReminderDue({ created_at, agreements: started }, at(24))).toBe(1);
    expect(finishReminderDue({ created_at, agreements: { ...started, finish_reminders: 1 } }, at(30))).toBeNull();
    expect(finishReminderDue({ created_at, agreements: { ...started, finish_reminders: 1 } }, at(72))).toBe(2);
    expect(finishReminderDue({ created_at, agreements: { ...started, finish_reminders: 2 } }, at(500))).toBeNull();
  });

  it("sends reminder 1 first even when the job was late", () => {
    expect(finishReminderDue({ created_at, agreements: { application_step: "started" } }, at(200))).toBe(1);
  });

  it("never reminds a finished application", () => {
    expect(finishReminderDue({ created_at, agreements: { application_step: "complete" } }, at(200))).toBeNull();
    expect(finishReminderDue({ created_at, agreements: {} }, at(200))).toBeNull();
  });
});
