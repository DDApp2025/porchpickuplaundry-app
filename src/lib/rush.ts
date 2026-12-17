// Rush service rules (LAUNCH_PLAN.md item 14, Robert, 2026-12-17). Pure, covered by rush.test.ts.
//
// Rush means same day: the order is picked up in the morning window (8am to 12pm) and returned the same
// day by 8 PM, Las Vegas time. Rush is offered only on the morning window, and only when booked by 8 PM
// the evening before the pickup date, so Linen Concierges have the evening and early morning to see and accept it.

import { addDays, laMidnightUtc } from "@/lib/payouts";
import { formatDate } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

const TZ = "America/Los_Angeles";

/** Hour (Las Vegas time, 24 hour clock) a Rush order is due back on its pickup date. 20 = 8 PM. */
export const RUSH_RETURN_HOUR = 20;
/** Hour (Las Vegas time) on the evening before the pickup date after which Rush can no longer be booked. */
export const RUSH_BOOKING_CUTOFF_HOUR = 20;

/** Shown next to the Rush choice on booking forms and in booking errors (English; translations in namespace rush). */
export const RUSH_MORNING_ONLY = "Rush is available for morning pickups.";
export const RUSH_CUTOFF_RULE = "Rush must be booked by 8 PM the evening before pickup.";

/** The booking error for a Rush problem, in the customer's language. */
export function rushProblemText(problem: string, locale: Locale = "en"): string {
  const t = translator(locale, "rush");
  return problem === RUSH_MORNING_ONLY ? t("morningOnly") : t("cutoff");
}

/** Statuses after which an order can no longer be late. */
const FINISHED = ["delivered", "completed", "canceled", "no_show"];

/** Today's date in Las Vegas as YYYY-MM-DD. */
export function vegasDate(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: TZ });
}

/** The hour of the day (0 to 23) in Las Vegas. */
function vegasHour(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(now));
}

/**
 * The UTC instant of 8 PM Las Vegas time on a YYYY-MM-DD date. Counted back 4 hours from the next midnight,
 * which stays right on daylight saving days (the clocks change at 2 AM).
 */
export function rushDeadline(pickupDate: string): Date {
  const nextMidnight = laMidnightUtc(addDays(pickupDate, 1));
  return new Date(nextMidnight.getTime() - (24 - RUSH_RETURN_HOUR) * 3_600_000);
}

/**
 * Why Rush cannot be booked for this pickup, or null when it can. Rush needs the morning window and a booking
 * made by 8 PM Las Vegas time the evening before the pickup date.
 */
export function rushBookingProblem(input: { window: "am" | "pm"; pickupDate: string }, now: Date): string | null {
  if (input.window !== "am") return RUSH_MORNING_ONLY;
  const today = vegasDate(now);
  const tomorrow = addDays(today, 1);
  if (input.pickupDate <= today) return RUSH_CUTOFF_RULE;
  if (input.pickupDate === tomorrow && vegasHour(now) >= RUSH_BOOKING_CUTOFF_HOUR) return RUSH_CUTOFF_RULE;
  return null;
}

/**
 * When a Rush order is due back, for customers and Linen Concierges: "today by 8 PM" on the pickup day, otherwise
 * "by 8 PM on Thu, Dec 17, 2026" (an email sent the day before cannot say today).
 */
export function rushReturnLabel(pickupDate: string, now: Date, locale: Locale = "en"): string {
  const t = translator(locale, "rush");
  return pickupDate === vegasDate(now) ? t("todayBy8") : t("by8On", { date: formatDate(pickupDate, locale) });
}

/** The Linen Concierge's Rush line, for example "RUSH: return today by 8 PM". */
export function rushRunnerLine(pickupDate: string, now: Date, locale: Locale = "en"): string {
  return translator(locale, "rush")("runnerLine", { when: rushReturnLabel(pickupDate, now, locale) });
}

/** True when a Rush order is not finished and its 8 PM deadline on the pickup date has passed. */
export function isRushLate(order: { rush: boolean; status: string; pickup_date: string }, now: Date): boolean {
  if (!order.rush || FINISHED.includes(order.status)) return false;
  return now.getTime() >= rushDeadline(order.pickup_date).getTime();
}
