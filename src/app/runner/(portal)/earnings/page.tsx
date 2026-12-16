import { StatusBadge } from "@/components/status-badge";
import { requireRunner } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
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
  if (runner.status === "pending" || runner.status === "needs_info" || runner.status === "rejected") {
    return <RunnerStatusNotice runner={runner} />;
  }

  const service = createServiceClient();
  const thisWeek = payoutWeek();
  const lastWeek = payoutWeek(new Date(), 1);

  const [{ data: orders }, { data: payouts }] = await Promise.all([
    service
      .from("orders")
      .select("status, runner_payout_cents, late_cancel_fee_cents, delivered_at, canceled_at")
      .eq("runner_id", runner.id)
      .in("status", ["delivered", "completed", "canceled", "no_show"]),
    service
      .from("payouts")
      .select("id, period_start, period_end, amount_cents, status, method, reference, paid_at")
      .eq("runner_id", runner.id)
      .order("period_start", { ascending: false })
      .limit(12),
  ]);

  const earned = orders ?? [];
  const thisWeekCents = sumEarnings(earned, thisWeek);
  const lifetimeCents = sumEarnings(earned);
  const lastWeekPaidCents = (payouts ?? [])
    .filter((p) => p.status === "paid" && p.period_start === lastWeek.startDate)
    .reduce((sum, p) => sum + p.amount_cents, 0);

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl text-navy mb-1">Earnings</h1>
      <p className="text-muted mb-5">
        You keep 89 percent of each order. We pay every Monday for the week before (Sunday through Saturday) by{" "}
        {runner.payout_method === "venmo" ? "Venmo" : "Zelle"}.
      </p>
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        <Stat
          label="This week"
          value={formatCents(thisWeekCents)}
          note={`${formatDate(thisWeek.startDate)} to ${formatDate(thisWeek.endDate)}`}
          testId="earnings-this-week"
        />
        <Stat label="Last week, paid" value={formatCents(lastWeekPaidCents)} note={`Week of ${formatDate(lastWeek.startDate)}`} testId="earnings-last-week" />
        <Stat label="Lifetime" value={formatCents(lifetimeCents)} note="All delivered orders and late fees" testId="earnings-lifetime" />
      </div>

      <h2 className="text-xl text-navy mb-3">Payouts</h2>
      {!payouts?.length ? (
        <div className="card text-muted">No payouts yet. Your first one arrives the Monday after your first delivered order.</div>
      ) : (
        <ul className="space-y-2">
          {payouts.map((p) => (
            <li key={p.id} className="card flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-navy">{formatCents(p.amount_cents)}</p>
                <p className="text-xs text-muted">
                  {formatDate(p.period_start)} to {formatDate(p.period_end)}
                  {p.paid_at ? `, paid ${formatDate(p.paid_at)}` : ""}
                  {p.reference ? `, ref ${p.reference}` : ""}
                </p>
              </div>
              <StatusBadge status={p.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
