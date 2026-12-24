// Two-step Linen Concierge application (LAUNCH_PLAN.md section 18, 2026-12-23).
// Step 1 (/apply) asks only for name, phone, email and home ZIP and saves the person right away. Step 2
// (/apply/finish) collects the rest: address, vehicle, license, insurance, washer and dryer, reference,
// documents and the agreements. Nobody can be approved until step 2 is done.
//
// No schema change: a step 1 row is a runners row with status "needs_info" whose agreements JSON carries
// application_step "started". Finishing step 2 sets status "pending" and application_step "complete".
// Rows from before this change have no application_step and are treated as complete.

export const APPLICATION_STEP_KEY = "application_step";
export const FINISH_REMINDERS_KEY = "finish_reminders";

/** Hours after step 1 at which an unfinished applicant is emailed a reminder. After the last one we stop. */
export const FINISH_REMINDER_HOURS = [24, 72] as const;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});

/** True for a row saved by step 1 whose step 2 is not done yet. */
export function isApplicationStarted(agreements: unknown): boolean {
  return obj(agreements)[APPLICATION_STEP_KEY] === "started";
}

/** How many finish reminders were already emailed (0 when none or unknown). */
export function finishRemindersSent(agreements: unknown): number {
  const n = Number(obj(agreements)[FINISH_REMINDERS_KEY]);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/**
 * Which reminder is due now for an unfinished application: 1 or 2, or null when none is due. One reminder per
 * call, in order, so a job that was down for days sends reminder 1 first and reminder 2 on a later run.
 */
export function finishReminderDue(row: { created_at: string; agreements: unknown }, now: Date): number | null {
  if (!isApplicationStarted(row.agreements)) return null;
  const sent = finishRemindersSent(row.agreements);
  if (sent >= FINISH_REMINDER_HOURS.length) return null;
  const startedAt = new Date(row.created_at).getTime();
  if (!Number.isFinite(startedAt)) return null;
  const hours = (now.getTime() - startedAt) / 3600_000;
  return hours >= FINISH_REMINDER_HOURS[sent] ? sent + 1 : null;
}
