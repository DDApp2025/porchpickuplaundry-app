import type { Locale } from "@/i18n/config";
import { formatDate } from "@/lib/format";
import { rushDeadline, rushReturnLabel } from "@/lib/rush";

/** Hours after pickup that customers are told to expect their laundry back. */
export const RETURN_HOURS = 24;

type ReturnInput = { status: string; picked_up_at: string | null; pickup_date: string; rush?: boolean };

/** The moment laundry is expected back, or null once the order is finished or stopped. */
export function estimatedReturnAt(order: ReturnInput): Date | null {
  if (["canceled", "no_show", "delivered", "completed"].includes(order.status)) return null;
  // Rush is same day: back by 8 PM on the pickup date.
  if (order.rush) return rushDeadline(order.pickup_date);
  const base = order.picked_up_at ? new Date(order.picked_up_at) : new Date(`${order.pickup_date}T12:00:00`);
  return new Date(base.getTime() + RETURN_HOURS * 3600_000);
}

/**
 * Return estimate for customers: about 24 hours after pickup (or after the scheduled pickup date before pickup).
 * A Rush order reads "today by 8 PM" on its pickup day, or "by 8 PM on <pickup date>" before it.
 */
export function estimatedReturn(order: ReturnInput, now = new Date(), locale: Locale = "en"): string | null {
  const at = estimatedReturnAt(order);
  if (at && order.rush) return rushReturnLabel(order.pickup_date, now, locale);
  return at ? formatDate(at, locale) : null;
}
