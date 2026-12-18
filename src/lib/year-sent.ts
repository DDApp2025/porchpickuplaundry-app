import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * What was sent to Linen Concierges through Stripe in a calendar year (Las Vegas time), counted by the date each
 * transfer was sent: order pay (transfers) and tips, each less anything reversed at Stripe (transfer.reversed).
 * The one basis for every yearly total: the admin's yearly CSV for tax forms and each Linen Concierge's earnings page.
 */
export async function loadSentInYear(year: number, runnerId?: string): Promise<Map<string, { orderPayCents: number; tipsCents: number }>> {
  const supabase = createServiceClient();
  // January 1 is always on Pacific Standard Time (UTC-8) in Las Vegas.
  const from = new Date(Date.UTC(year, 0, 1, 8)).toISOString();
  const to = new Date(Date.UTC(year + 1, 0, 1, 8)).toISOString();
  let transfers = supabase.from("transfers").select("runner_id, amount_cents, reversed_cents").eq("status", "transferred").gte("transferred_at", from).lt("transferred_at", to);
  let tips = supabase.from("tips").select("runner_id, transferred_cents, reversed_cents").eq("transfer_status", "transferred").gte("transferred_at", from).lt("transferred_at", to);
  if (runnerId) {
    transfers = transfers.eq("runner_id", runnerId);
    tips = tips.eq("runner_id", runnerId);
  }
  const [{ data: t1, error: e1 }, { data: t2, error: e2 }] = await Promise.all([transfers, tips]);
  if (e1) throw new Error(e1.message);
  if (e2) throw new Error(e2.message);
  const totals = new Map<string, { orderPayCents: number; tipsCents: number }>();
  const at = (id: string) => {
    const cur = totals.get(id) ?? { orderPayCents: 0, tipsCents: 0 };
    totals.set(id, cur);
    return cur;
  };
  for (const t of t1 ?? []) at(t.runner_id).orderPayCents += t.amount_cents - t.reversed_cents;
  for (const t of t2 ?? []) if (t.runner_id) at(t.runner_id).tipsCents += t.transferred_cents - t.reversed_cents;
  return totals;
}
