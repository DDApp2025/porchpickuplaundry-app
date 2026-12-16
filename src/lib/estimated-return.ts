import { formatDate } from "@/lib/format";

/** Hours after pickup that customers are told to expect their laundry back. */
export const RETURN_HOURS = 24;

type ReturnInput = { status: string; picked_up_at: string | null; pickup_date: string };

/** The moment laundry is expected back, or null once the order is finished or stopped. */
export function estimatedReturnAt(order: ReturnInput): Date | null {
  if (["canceled", "no_show", "delivered", "completed"].includes(order.status)) return null;
  const base = order.picked_up_at ? new Date(order.picked_up_at) : new Date(`${order.pickup_date}T12:00:00`);
  return new Date(base.getTime() + RETURN_HOURS * 3600_000);
}

/** Return estimate for customers: about 24 hours after pickup (or after the scheduled pickup date before pickup). */
export function estimatedReturn(order: ReturnInput): string | null {
  const at = estimatedReturnAt(order);
  return at ? formatDate(at) : null;
}
