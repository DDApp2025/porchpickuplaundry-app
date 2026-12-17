import { describe, expect, it } from "vitest";
import { bankReminderDue, needsBankAccount } from "./bank-step";

const approved = new Date("2026-12-10T12:00:00Z");
const at = (hours: number) => new Date(approved.getTime() + hours * 3600_000);
const base = { status: "approved", stripe_ready: false, approved_at: approved.toISOString(), bank_reminders_sent: 0, bank_reminder_at: null };

describe("bank account step", () => {
  it("only approved Linen Concierges without a bank account need the step", () => {
    expect(needsBankAccount({ status: "approved", stripe_ready: false })).toBe(true);
    expect(needsBankAccount({ status: "approved", stripe_ready: null })).toBe(true);
    expect(needsBankAccount({ status: "approved", stripe_ready: true })).toBe(false);
    expect(needsBankAccount({ status: "pending", stripe_ready: false })).toBe(false);
  });

  it("sends reminder 1 at 24 hours and reminder 2 at 72 hours, then stops", () => {
    expect(bankReminderDue(base, at(23.9))).toBeNull();
    expect(bankReminderDue(base, at(24))).toBe(1);
    const one = { ...base, bank_reminders_sent: 1, bank_reminder_at: at(24).toISOString() };
    expect(bankReminderDue(one, at(71.9))).toBeNull();
    expect(bankReminderDue(one, at(72))).toBe(2);
    const two = { ...base, bank_reminders_sent: 2, bank_reminder_at: at(72).toISOString() };
    expect(bankReminderDue(two, at(500))).toBeNull();
  });

  it("never reminds a Linen Concierge whose bank account is added, or who is not approved", () => {
    expect(bankReminderDue({ ...base, stripe_ready: true }, at(30))).toBeNull();
    expect(bankReminderDue({ ...base, status: "suspended" }, at(30))).toBeNull();
    expect(bankReminderDue({ ...base, approved_at: null }, at(30))).toBeNull();
  });

  it("spaces the two reminders 48 hours apart for a Linen Concierge approved long ago", () => {
    expect(bankReminderDue(base, at(200))).toBe(1);
    const justSent = { ...base, bank_reminders_sent: 1, bank_reminder_at: at(200).toISOString() };
    expect(bankReminderDue(justSent, at(200.25))).toBeNull();
    expect(bankReminderDue(justSent, at(248))).toBe(2);
  });
});
