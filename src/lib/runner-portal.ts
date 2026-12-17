// Linen Concierge portal helpers: payout weeks (Sunday through Saturday, Las Vegas time) and earnings math.
// The functions in this file are pure and covered by runner-portal.test.ts.

export const PAYOUT_TZ = "America/Los_Angeles";

/** Offset in ms between Las Vegas wall-clock time and UTC at a given instant. */
function tzOffsetMs(instant: Date, timeZone = PAYOUT_TZ): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wall - Math.floor(instant.getTime() / 1000) * 1000;
}

/** UTC instant of midnight at the start of a Las Vegas calendar day. */
export function laMidnight(y: number, m: number, d: number): Date {
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const first = guess - tzOffsetMs(new Date(guess));
  return new Date(guess - tzOffsetMs(new Date(first)));
}

/** Las Vegas calendar date (year, month 1-12, day) of an instant. */
export function laDate(instant: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: PAYOUT_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

function ymd(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export type PayoutWeek = {
  /** First instant of Sunday (inclusive). */
  start: Date;
  /** First instant of the next Sunday (exclusive). */
  end: Date;
  /** Sunday as YYYY-MM-DD (same week as /admin/payouts). */
  startDate: string;
  /** Saturday as YYYY-MM-DD (same week as /admin/payouts). */
  endDate: string;
};

/** The Sunday-to-Saturday payout week containing `now`, shifted by `weeksBack` weeks. */
export function payoutWeek(now: Date = new Date(), weeksBack = 0): PayoutWeek {
  const { y, m, d } = laDate(now);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const sunday = new Date(Date.UTC(y, m - 1, d - weekday - weeksBack * 7));
  const nextSunday = new Date(Date.UTC(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate() + 7));
  const saturday = new Date(Date.UTC(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate() + 6));
  return {
    start: laMidnight(sunday.getUTCFullYear(), sunday.getUTCMonth() + 1, sunday.getUTCDate()),
    end: laMidnight(nextSunday.getUTCFullYear(), nextSunday.getUTCMonth() + 1, nextSunday.getUTCDate()),
    startDate: ymd(sunday.getUTCFullYear(), sunday.getUTCMonth() + 1, sunday.getUTCDate()),
    endDate: ymd(saturday.getUTCFullYear(), saturday.getUTCMonth() + 1, saturday.getUTCDate()),
  };
}

export type EarningOrder = {
  status: string;
  runner_payout_cents: number;
  late_cancel_fee_cents: number;
  delivered_at: string | null;
  canceled_at: string | null;
};

/**
 * When an order counts as earned, or null if it does not pay the Linen Concierge:
 * delivered and completed orders by delivered_at; canceled and no-show orders only when a late fee
 * was charged (the Linen Concierge's share of it), by canceled_at.
 */
export function earnedAt(o: EarningOrder): Date | null {
  if (o.runner_payout_cents <= 0) return null;
  if (o.status === "delivered" || o.status === "completed") return o.delivered_at ? new Date(o.delivered_at) : null;
  if ((o.status === "canceled" || o.status === "no_show") && o.late_cancel_fee_cents > 0) {
    return o.canceled_at ? new Date(o.canceled_at) : null;
  }
  return null;
}

/** Sums the Linen Concierge's share of orders earned in [start, end). Omit the range for lifetime. */
export function sumEarnings(orders: EarningOrder[], range?: { start: Date; end: Date }): number {
  let total = 0;
  for (const o of orders) {
    const at = earnedAt(o);
    if (!at) continue;
    if (range && (at < range.start || at >= range.end)) continue;
    total += o.runner_payout_cents;
  }
  return total;
}
