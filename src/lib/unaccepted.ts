// Paid orders that no Linen Concierge accepts (Robert, 2026-12-19). Pure, covered by unaccepted.test.ts.
//
// 1. Admins are emailed once when an order is still unaccepted 12 hours after it opened to Linen Concierges
//    (paid, or released back by a Linen Concierge), or at 6 PM Las Vegas time the evening before its pickup date,
//    whichever comes first.
// 2. If it is still unaccepted 2 hours before its pickup window starts, it is canceled and refunded in full.

import { addDays, laMidnightUtc } from "@/lib/payouts";

/** Hours an order may stay open to Linen Concierges before admins are emailed (unless 6 PM the evening before comes first). */
export const UNACCEPTED_ALERT_HOURS = 12;
/** Hour (Las Vegas time) on the evening before the pickup date when admins are emailed at the latest. 18 = 6 PM. */
export const UNACCEPTED_EVENING_HOUR = 18;
/** Hours before the pickup window starts when an order still unaccepted is canceled and refunded. */
export const UNACCEPTED_CANCEL_HOURS_BEFORE = 2;
/** When each pickup window starts (Las Vegas time, 24 hour clock): AM 8am to 12pm, PM 12pm to 8pm. */
export const WINDOW_START_HOUR: Record<string, number> = { am: 8, pm: 12 };

export type UnacceptedCheck = {
  status: string;
  runner_id: string | null;
  /** When the order last became open to Linen Concierges (status pending). */
  pending_since: string | null;
  /** When admins were last alerted about it. */
  unaccepted_alert_at: string | null;
  pickup_date: string;
  window: string;
};

/**
 * The UTC instant of `hour` o'clock Las Vegas time on a YYYY-MM-DD date. Counted back from the next midnight, which
 * stays right on daylight saving days for any hour from 3 AM on (the clocks change at 2 AM).
 */
export function vegasTime(date: string, hour: number): Date {
  return new Date(laMidnightUtc(addDays(date, 1)).getTime() - (24 - hour) * 3_600_000);
}

/** When the order's pickup window starts. */
export function windowStart(order: Pick<UnacceptedCheck, "pickup_date" | "window">): Date {
  return vegasTime(order.pickup_date, WINDOW_START_HOUR[order.window] ?? WINDOW_START_HOUR.am);
}

/** When admins are emailed about an order open since `since`: 12 hours later, or 6 PM the evening before pickup if sooner. */
export function unacceptedAlertTime(order: Pick<UnacceptedCheck, "pickup_date">, since: Date): Date {
  const twelve = since.getTime() + UNACCEPTED_ALERT_HOURS * 3_600_000;
  const evening = vegasTime(addDays(order.pickup_date, -1), UNACCEPTED_EVENING_HOUR).getTime();
  return new Date(Math.min(twelve, evening));
}

/** When an order still unaccepted is canceled and refunded: 2 hours before its pickup window starts. */
export function unacceptedCancelTime(order: Pick<UnacceptedCheck, "pickup_date" | "window">): Date {
  return new Date(windowStart(order).getTime() - UNACCEPTED_CANCEL_HOURS_BEFORE * 3_600_000);
}

function isOpen(order: Pick<UnacceptedCheck, "status" | "runner_id">): boolean {
  return order.status === "pending" && !order.runner_id;
}

/**
 * True when the order is open to Linen Concierges (pending, no Linen Concierge), its alert time has come, and admins
 * have not been alerted since it last opened (an order released by a Linen Concierge and reopened gets a fresh alert).
 */
export function isUnacceptedAlertDue(order: UnacceptedCheck, now: Date): boolean {
  if (!isOpen(order) || !order.pending_since) return false;
  const since = new Date(order.pending_since);
  if (Number.isNaN(since.getTime())) return false;
  if (now.getTime() < unacceptedAlertTime(order, since).getTime()) return false;
  if (order.unaccepted_alert_at && new Date(order.unaccepted_alert_at).getTime() >= since.getTime()) return false;
  return true;
}

/** True when the order is still open to Linen Concierges 2 hours (or less) before its pickup window starts. */
export function isUnacceptedCancelDue(order: Pick<UnacceptedCheck, "status" | "runner_id" | "pickup_date" | "window">, now: Date): boolean {
  return isOpen(order) && now.getTime() >= unacceptedCancelTime(order).getTime();
}
