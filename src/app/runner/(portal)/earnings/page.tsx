import { StatusBadge } from "@/components/status-badge";
import { requireRunner } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { orderNumber } from "@/lib/orders";
import { formatCents } from "@/lib/pricing";
import { runnerSharePct } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { payoutWeek, sumEarnings } from "@/lib/runner-portal";
import { createServiceClient } from "@/lib/supabase/service";
import { RunnerStatusNotice } from "../runner-status-notice";

export const metadata = { title: "Earnings" };

function Stat({ label, value, note, testId }: { label: string; value: string; note: string; testId: string }) {
  return (
    <div className="card">
      <p className="text-xs uppercase tracking-[0.15em] text-muted">{label}</p>
      <p className="text-3xl text-navy font-semibold my-1" data-testid={testId}>
        {value}
      </p>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}

export default async function EarningsPage() {
  const { runner } = await requireRunner();
  const runnerPct = runnerSharePct(await getSettings());
  if (runner.status === "pending" || runner.status === "needs_info" || runner.status === "rejected") {
    return <RunnerStatusNotice runner={runner} />;
  }

  const service = createServiceClient();
  const thisWeek = payoutWeek();

  const [{ data: orders }, { data: transfers }, { data: sent }] = await Promise.all([
    service
      .from("orders")
      .select("status, runner_payout_cents, late_cancel_fee_cents, delivered_at, canceled_at")
      .eq("runner_id", runner.id)
      .in("status", ["delivered", "completed", "canceled", "no_show"]),
    service
      .from("transfers")
      .select("id, order_id, amount_cents, status, stripe_transfer_id, transferred_at, created_at")
      .eq("runner_id", runner.id)
      .order("created_at", { ascending: false })
      .limit(30),
    service.from("transfers").select("amount_cents").eq("runner_id", runner.id).eq("status", "transferred"),
  ]);

  const earned = orders ?? [];
  const thisWeekCents = sumEarnings(earned, thisWeek);
  const lifetimeCents = sumEarnings(earned);
  const sentCents = (sent ?? []).reduce((sum, t) => sum + t.amount_cents, 0);

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl text-navy mb-1">Earnings</h1>
      <p className="text-muted mb-5">
        You keep {runnerPct} percent of each order. When an order is delivered and the customer has paid, we send your share to your Stripe account right
        away; Stripe then pays it out to your bank on your Stripe payout schedule.{" "}
        {runner.stripe_ready ? (
          <a className="text-navy underline" href="/runner/profile/stripe/dashboard">
            Open your Stripe Express dashboard
          </a>
        ) : (
          <a className="text-navy underline" href="/runner/profile/stripe/start">
            Set up payouts with Stripe
          </a>
        )}
        .
      </p>
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        <Stat
          label="This week"
          value={formatCents(thisWeekCents)}
          note={`${formatDate(thisWeek.startDate)} to ${formatDate(thisWeek.endDate)}`}
          testId="earnings-this-week"
        />
        <Stat label="Sent to your Stripe" value={formatCents(sentCents)} note="All transfers so far" testId="earnings-transferred" />
        <Stat label="Lifetime" value={formatCents(lifetimeCents)} note="All delivered orders and late fees" testId="earnings-lifetime" />
      </div>

      <h2 className="text-xl text-navy mb-3">Transfers</h2>
      {!transfers?.length ? (
        <div className="card text-muted">No transfers yet. Your first one is sent when your first delivered order is paid.</div>
      ) : (
        <ul className="space-y-2" data-testid="runner-transfers">
          {transfers.map((t) => (
            <li key={t.id} className="card flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-navy">{formatCents(t.amount_cents)}</p>
                <p className="text-xs text-muted">
                  Order {orderNumber(t.order_id)}
                  {t.transferred_at ? `, sent ${formatDate(t.transferred_at)}` : ""}
                  {t.status === "pending" || t.status === "failed" ? ", waiting: we will send it as soon as Stripe can accept it" : ""}
                </p>
              </div>
              <StatusBadge status={t.status === "failed" ? "pending" : t.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
