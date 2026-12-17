/**
 * Item 17: the "Add your bank account" step. Pure rules, shared by the Linen Concierge portal, the reminder job and tests.
 * No bank details live in this app: the Linen Concierge enters them only on Stripe's secure form.
 */

export const BANK_REMINDER_HOURS = [24, 72] as const;
const HOUR = 60 * 60 * 1000;

export type BankStepRunner = {
  status: string;
  stripe_ready: boolean | null;
  approved_at: string | null;
  bank_reminders_sent?: number | null;
  bank_reminder_at?: string | null;
};

/** An approved Linen Concierge who cannot accept orders yet because the bank account is missing. */
export function needsBankAccount(r: Pick<BankStepRunner, "status" | "stripe_ready">): boolean {
  return r.status === "approved" && !r.stripe_ready;
}

/**
 * Which reminder (1 or 2) is due now, or null. Reminder 1 goes 24 hours after approval, reminder 2 at 72 hours,
 * then no more. Reminder 2 also waits 48 hours after reminder 1, so a Linen Concierge approved long before this feature
 * existed does not get both emails 15 minutes apart.
 */
export function bankReminderDue(r: BankStepRunner, now: Date): 1 | 2 | null {
  if (!needsBankAccount(r) || !r.approved_at) return null;
  const sent = r.bank_reminders_sent ?? 0;
  if (sent >= BANK_REMINDER_HOURS.length) return null;
  const sinceApproval = now.getTime() - new Date(r.approved_at).getTime();
  if (sent === 0) return sinceApproval >= BANK_REMINDER_HOURS[0] * HOUR ? 1 : null;
  const gap = (BANK_REMINDER_HOURS[1] - BANK_REMINDER_HOURS[0]) * HOUR;
  const sinceLast = r.bank_reminder_at ? now.getTime() - new Date(r.bank_reminder_at).getTime() : Infinity;
  return sinceApproval >= BANK_REMINDER_HOURS[1] * HOUR && sinceLast >= gap ? 2 : null;
}
