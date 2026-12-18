import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { OPEN_ORDER_STATUSES } from "@/lib/admin-stats";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate, formatPhone, statusLabel, windowLabel } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
import { isRushLate } from "@/lib/rush";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

type OrderStatus = Database["public"]["Enums"]["order_status"];
const ALL_STATUSES: OrderStatus[] = [
  "awaiting_payment", "pending", "pending_out_of_area", "waiting_for_runners", "accepted", "picked_up", "washing",
  "out_for_delivery", "delivered", "completed", "canceled", "no_show",
];

/** Keeps search text safe for a PostgREST or() filter (no commas, parentheses or wildcards). */
function cleanSearch(q: string) {
  return q.replace(/[^a-zA-Z0-9@.+\- ]/g, "").trim().slice(0, 60);
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; from?: string; to?: string; runner?: string; q?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp.status ?? "all";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? sp.from : undefined;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? sp.to : undefined;
  const runner = sp.runner ?? "";
  const q = cleanSearch(sp.q ?? "");

  const supabase = createServiceClient();
  let query = supabase
    .from("orders")
    .select("id, name, email, phone, city, zip, pickup_date, window, status, estimated_bags, actual_bags, total_cents, runner_id, rush, created_at")
    .order("pickup_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (status === "open") query = query.in("status", [...OPEN_ORDER_STATUSES]);
  else if (ALL_STATUSES.includes(status as OrderStatus)) query = query.eq("status", status as OrderStatus);
  if (from) query = query.gte("pickup_date", from);
  if (to) query = query.lte("pickup_date", to);
  if (runner === "none") query = query.is("runner_id", null);
  else if (/^[0-9a-f-]{36}$/i.test(runner)) query = query.eq("runner_id", runner);
  if (q) {
    const digits = q.replace(/\D/g, "");
    const parts = [`name.ilike.%${q}%`, `email.ilike.%${q}%`];
    if (digits.length >= 3) parts.push(`phone.ilike.%${digits}%`);
    query = query.or(parts.join(","));
  }

  const [{ data: orders, error }, { data: runners }] = await Promise.all([
    query,
    supabase.from("runners").select("id, name, status").in("status", ["approved", "suspended"]).order("name"),
  ]);
  const runnerName = new Map((runners ?? []).map((r) => [r.id, r.name]));
  const now = new Date();
  // Unpaid balances after a declined card (unpaid invoice with card payments on it): what is still due.
  const ids = (orders ?? []).map((o) => o.id);
  const [{ data: unpaidInvoices }, { data: paid }] = ids.length
    ? await Promise.all([
        supabase.from("invoices").select("order_id, amount_cents").eq("status", "unpaid").in("order_id", ids),
        supabase.from("payments").select("order_id, amount_cents, refunded_cents").eq("status", "succeeded").in("order_id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  const balanceDue = new Map<string, number>();
  for (const inv of unpaidInvoices ?? []) {
    const rows = (paid ?? []).filter((p) => p.order_id === inv.order_id);
    if (!rows.length) continue;
    const due = inv.amount_cents - rows.reduce((sum, p) => sum + p.amount_cents - p.refunded_cents, 0);
    if (due > 0) balanceDue.set(inv.order_id, due);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl text-navy">Orders</h1>

      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end" method="get">
        <label className="block lg:col-span-1">
          <span className="field-label">Status</span>
          <select name="status" className="field" defaultValue={status}>
            <option value="all">All</option>
            <option value="open">Open (not finished)</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Pickup from</span>
          <input type="date" name="from" className="field" defaultValue={from} />
        </label>
        <label className="block">
          <span className="field-label">Pickup to</span>
          <input type="date" name="to" className="field" defaultValue={to} />
        </label>
        <label className="block">
          <span className="field-label">Linen Concierge</span>
          <select name="runner" className="field" defaultValue={runner}>
            <option value="">Any</option>
            <option value="none">No Linen Concierge yet</option>
            {(runners ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Customer</span>
          <input name="q" className="field" defaultValue={q} placeholder="Name, email or phone" />
        </label>
        <button className="btn btn-primary">Filter</button>
      </form>

      {error ? <p className="text-red-800">Could not load orders: {error.message}</p> : null}

      {!orders?.length ? (
        <div className="card text-muted">No orders match.</div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]" data-testid="orders-table">
            <thead className="bg-cream-2 text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Pickup</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Area</th>
                <th className="px-3 py-2 font-medium">Bags</th>
                <th className="px-3 py-2 font-medium">Total</th>
                <th className="px-3 py-2 font-medium">Linen Concierge</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-cream-2 hover:bg-cream">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/admin/orders/${o.id}`} className="text-navy underline">
                      {formatDate(o.pickup_date)}
                    </Link>
                    <span className="block text-xs text-muted">{windowLabel(o.window)}</span>
                  </td>
                  <td className="px-3 py-2">
                    {o.name}
                    <span className="block text-xs text-muted">{o.email || formatPhone(o.phone)}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {o.city} {o.zip}
                  </td>
                  <td className="px-3 py-2">{o.actual_bags ?? o.estimated_bags}</td>
                  <td className="px-3 py-2">{formatCents(o.total_cents)}</td>
                  <td className="px-3 py-2">{o.runner_id ? runnerName.get(o.runner_id) ?? "Linen Concierge" : <span className="text-muted">None</span>}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={o.status} />
                    {o.rush ? <span className="ml-1 rounded-full bg-gold px-2 py-0.5 text-[0.6rem] font-semibold tracking-[0.1em] text-white">RUSH</span> : null}
                    {isRushLate(o, now) ? (
                      <span className="mt-1 block text-xs font-semibold text-red-800" data-testid="rush-late">
                        Late: not delivered by 8 PM
                      </span>
                    ) : null}
                    {balanceDue.has(o.id) ? (
                      <span className="mt-1 block text-xs font-semibold text-red-800" data-testid="balance-due">
                        Balance due {formatCents(balanceDue.get(o.id)!)} (card declined)
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {orders?.length === 200 ? <p className="text-xs text-muted">Showing the first 200. Narrow the filters to see more.</p> : null}
    </div>
  );
}
