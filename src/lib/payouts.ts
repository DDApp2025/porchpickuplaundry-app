// Payout week math. Weeks run Sunday through Saturday in Las Vegas time (America/Los_Angeles).
// Pure functions, no I/O, covered by payouts.test.ts.

export const PAYOUT_TZ = "America/Los_Angeles";

/** YYYY-MM-DD of an instant as seen in Las Vegas. */
export function laDateString(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PAYOUT_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Minutes Las Vegas is behind UTC at this instant (480 in winter, 420 in summer). */
function laOffsetMinutes(instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PAYOUT_TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((instant.getTime() - asUtc) / 60000);
}

function parseDate(dateStr: string): { y: number; m: number; d: number } {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`Invalid date ${dateStr}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** Adds days to a YYYY-MM-DD date (calendar math, no time zones involved). */
export function addDays(dateStr: string, days: number): string {
  const { y, m, d } = parseDate(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Day of week of a YYYY-MM-DD date, 0 = Sunday. */
export function dayOfWeek(dateStr: string): number {
  const { y, m, d } = parseDate(dateStr);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The UTC instant of midnight at the start of a Las Vegas calendar date. */
export function laMidnightUtc(dateStr: string): Date {
  const { y, m, d } = parseDate(dateStr);
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  // First pass with the offset at the guess, second pass corrects across a daylight saving change.
  let instant = new Date(guess.getTime() + laOffsetMinutes(guess) * 60000);
  instant = new Date(guess.getTime() + laOffsetMinutes(instant) * 60000);
  return instant;
}

export type PayoutPeriod = {
  /** Sunday, YYYY-MM-DD */
  start: string;
  /** Saturday, YYYY-MM-DD */
  end: string;
  /** Inclusive start instant (Sunday 00:00 Las Vegas). */
  startUtc: Date;
  /** Exclusive end instant (the following Sunday 00:00 Las Vegas). */
  endUtc: Date;
  /** Monday after the period (the old weekly pay day; kept for reference, transfers now go per order). */
  payDate: string;
};

/** The Sunday to Saturday week containing a Las Vegas calendar date. */
export function periodForDate(dateStr: string): PayoutPeriod {
  const start = addDays(dateStr, -dayOfWeek(dateStr));
  const end = addDays(start, 6);
  return {
    start,
    end,
    startUtc: laMidnightUtc(start),
    endUtc: laMidnightUtc(addDays(start, 7)),
    payDate: addDays(start, 8),
  };
}

/** The week containing this instant. */
export function currentPeriod(now: Date = new Date()): PayoutPeriod {
  return periodForDate(laDateString(now));
}

/** The most recent fully finished week. */
export function lastCompletedPeriod(now: Date = new Date()): PayoutPeriod {
  return periodForDate(addDays(currentPeriod(now).start, -7));
}

/** Normalizes any date to the Sunday that starts its week, or null for invalid input. */
export function normalizePeriodStart(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    return periodForDate(value).start;
  } catch {
    return null;
  }
}

export function periodLabel(p: Pick<PayoutPeriod, "start" | "end">): string {
  const fmt = (s: string) => {
    const { y, m, d } = parseDate(s);
    return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  };
  return `${fmt(p.start)} to ${fmt(p.end)}`;
}

/** Whole days between two instants (floored, never negative). */
export function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86_400_000));
}

export type AgeBucket = "0-7" | "8-14" | "15-30" | "30+";

export function ageBucket(days: number): AgeBucket {
  if (days <= 7) return "0-7";
  if (days <= 14) return "8-14";
  if (days <= 30) return "15-30";
  return "30+";
}
