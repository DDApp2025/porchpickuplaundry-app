import "server-only";
import { sortChannels } from "@/lib/channel";
import { createServiceClient } from "@/lib/supabase/service";

// The admin Sources page (LAUNCH_PLAN.md section 13 B 4): for each advertising tag, how many waitlist sign-ups,
// Linen Concierge applications, approved Linen Concierges, first orders and orders it brought, in a date range
// (Las Vegas dates) and all time.

export type SourceCounts = { waitlist: number; applications: number; approved: number; firstOrders: number; orders: number };
export type SourceRow = { channel: string; range: SourceCounts; allTime: SourceCounts };

const ZERO: SourceCounts = { waitlist: 0, applications: 0, approved: 0, firstOrders: 0, orders: 0 };

/** The Las Vegas date (YYYY-MM-DD) of a timestamp. */
export function vegasDate(value: string | Date): string {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

/** The default range: the last 7 days, today included (Las Vegas dates). */
export function defaultRange(now = new Date()): { from: string; to: string } {
  const to = vegasDate(now);
  const d = new Date(`${to}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return { from: d.toISOString().slice(0, 10), to };
}

/** Order statuses that can only be reached after the booking was paid (or, for old orders, accepted as booked). */
const PAID_STATUSES = new Set(["pending", "pending_out_of_area", "waiting_for_runners", "accepted", "picked_up", "washing", "out_for_delivery", "delivered", "completed", "no_show"]);

type Dated = { channel: string; created_at: string };

/**
 * Counts per channel. Waitlist sign-ups and applications count by the day they were made; approved Linen
 * Concierges by the day they were approved (applications with that tag that are approved now); orders by the day
 * they were booked, paid orders only (a succeeded booking payment, or a status only a paid booking reaches); a
 * first order is a customer's (by email) first paid order.
 */
export async function sourceReport(range: { from: string; to: string }): Promise<SourceRow[]> {
  const supabase = createServiceClient();
  const [waitlist, runners, orders, payments] = await Promise.all([
    supabase.from("waitlist").select("channel, created_at"),
    supabase.from("runners").select("channel, created_at, status, approved_at"),
    supabase.from("orders").select("id, channel, created_at, status, email"),
    supabase.from("payments").select("order_id").eq("kind", "booking").eq("status", "succeeded"),
  ]);
  const failed = [waitlist, runners, orders, payments].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);

  const paidIds = new Set((payments.data ?? []).map((p) => p.order_id));
  const paid = (orders.data ?? [])
    .filter((o) => paidIds.has(o.id) || PAID_STATUSES.has(o.status))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  const firstIds = new Set<string>();
  for (const o of paid) {
    const who = o.email?.trim().toLowerCase();
    if (!who) {
      firstIds.add(o.id);
      continue;
    }
    if (!seen.has(who)) firstIds.add(o.id);
    seen.add(who);
  }

  const rows = new Map<string, SourceRow>();
  const row = (channel: string) => {
    let r = rows.get(channel);
    if (!r) rows.set(channel, (r = { channel, range: { ...ZERO }, allTime: { ...ZERO } }));
    return r;
  };
  const inRange = (at: string) => {
    const d = vegasDate(at);
    return d >= range.from && d <= range.to;
  };
  const add = (item: Dated, key: keyof SourceCounts, at = item.created_at) => {
    const r = row(item.channel);
    r.allTime[key] += 1;
    if (inRange(at)) r.range[key] += 1;
  };

  for (const w of waitlist.data ?? []) add(w, "waitlist");
  for (const r of runners.data ?? []) {
    add(r, "applications");
    if (r.status === "approved") add(r, "approved", r.approved_at ?? r.created_at);
  }
  for (const o of paid) {
    add(o, "orders");
    if (firstIds.has(o.id)) add(o, "firstOrders");
  }

  return sortChannels(rows.keys()).map((c) => rows.get(c) ?? { channel: c, range: { ...ZERO }, allTime: { ...ZERO } });
}
