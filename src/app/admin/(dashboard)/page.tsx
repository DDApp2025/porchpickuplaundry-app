import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { getAdminStats } from "@/lib/admin-stats";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate, windowLabel } from "@/lib/format";
import { periodLabel } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";

export const metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

function Stat({ label, value, sub, href, testId }: { label: string; value: string; sub?: string; href?: string; testId?: string }) {
  const body = (
    <div className="card h-full hover:border-gold" data-testid={testId}>
      <p className="text-xs uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="font-display text-3xl text-navy mt-1">{value}</p>
      {sub ? <p className="text-xs text-muted mt-1">{sub}</p> : null}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default async function AdminHome() {
  await requireAdmin();
  const stats = await getAdminStats();
  const supabase = createServiceClient();
  const { data: attention } = await supabase
    .from("orders")
    .select("id, name, city, zip, pickup_date, window, status, created_at")
    .in("status", ["pending_out_of_area", "waiting_for_runners"])
    .order("created_at", { ascending: true })
    .limit(20);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl text-navy">Dashboard</h1>

      {stats.launchReady ? (
        <div className="rounded-xl border-2 border-gold bg-gold-light px-5 py-4" data-testid="launch-ready" role="status">
          <p className="font-display text-2xl text-navy">LAUNCH READY</p>
          <p className="text-sm text-muted">
            {stats.readyRunners} Linen Concierges are approved and set up with Stripe (the goal was {stats.launchThreshold}). The booking form takes paid bookings, and they go straight to Linen Concierges.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-stone bg-cream-2 px-5 py-4" data-testid="launch-not-ready" role="status">
          <p className="font-medium text-navy">
            Not launched yet: {stats.readyRunners} of {stats.launchThreshold} Linen Concierges approved and set up with Stripe.
          </p>
          <p className="text-sm text-muted">
            The booking form shows the waitlist and takes no payment until enough Linen Concierges are approved and have finished Stripe payout setup
            {stats.activeRunners > stats.readyRunners ? ` (${stats.activeRunners - stats.readyRunners} approved Linen Concierge${stats.activeRunners - stats.readyRunners === 1 ? " has" : "s have"} not finished it yet)` : ""}.
          </p>
          <p className="text-sm">
            <Link className="underline text-navy" href="/admin/test-booking" data-testid="test-booking-link">
              Make a real paid test booking
            </Link>
          </p>
        </div>
      )}

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-3">
        <Stat label="Open orders" value={String(stats.openOrders)} href="/admin/orders?status=open" testId="stat-open-orders" />
        <Stat label="Applications to review" value={String(stats.pendingApplications)} href="/admin/applications" testId="stat-applications" />
        <Stat
          label="Active Linen Concierges"
          value={String(stats.activeRunners)}
          sub={`${stats.readyRunners} set up with Stripe`}
          href="/admin/concierges?status=approved"
          testId="stat-runners"
        />
        <Stat
          label="Revenue this week"
          value={formatCents(stats.weekRevenueCents)}
          sub={`Platform share of ${formatCents(stats.weekGrossCents)} in orders (${stats.weekEarnedOrders})`}
          testId="stat-revenue"
        />
        <Stat label="Linen Concierge payouts this week" value={formatCents(stats.weekPayoutsCents)} sub="Sent by Stripe once each order is paid" href="/admin/payouts" testId="stat-payouts" />
        <Stat
          label="Tips this week"
          value={formatCents(stats.weekTipsCents)}
          sub={`${stats.weekTips} tips, 100% to the Linen Concierges (not platform income)`}
          href="/admin/payouts"
          testId="stat-tips"
        />
        <Stat
          label="Unpaid invoices"
          value={String(stats.unpaidInvoices)}
          sub={`${formatCents(stats.unpaidInvoicesCents)} outstanding`}
          href="/admin/invoices"
          testId="stat-invoices"
        />
      </div>
      <p className="text-xs text-muted">This week: {periodLabel(stats.week)} (Sunday to Saturday, Las Vegas time).</p>

      <div className="card">
        <h2 className="text-xl text-navy mb-3">Needs attention</h2>
        {!attention?.length ? (
          <p className="text-sm text-muted">Nothing waiting. Orders outside the service area or waiting for Linen Concierges show up here.</p>
        ) : (
          <ul className="divide-y divide-cream-2">
            {attention.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-cream">
                  <span className="text-sm">
                    <span className="font-medium text-navy">{o.name}</span>{" "}
                    <span className="text-muted">
                      {o.city} {o.zip} · {formatDate(o.pickup_date)} {windowLabel(o.window)}
                    </span>
                  </span>
                  <StatusBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
