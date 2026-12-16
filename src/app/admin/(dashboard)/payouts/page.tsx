import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/format";
import { addDays, currentPeriod, lastCompletedPeriod, normalizePeriodStart, periodForDate, periodLabel } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { generateReportAction, markPayoutPaidAction } from "./actions";
import { loadPayoutReport, unreportedEarnings } from "./report";

export const metadata = { title: "Payouts" };
export const dynamic = "force-dynamic";

export default async function PayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; notice?: string; error?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const start = normalizePeriodStart(sp.period) ?? lastCompletedPeriod().start;
  const period = periodForDate(start);
  const isCurrentWeek = period.start === currentPeriod().start;
  const isFuture = period.start > currentPeriod().start;

  const [rows, pending] = await Promise.all([loadPayoutReport(period.start), unreportedEarnings(period)]);
  const pendingRunners = new Set(pending.map((o) => o.runner_id)).size;
  const pendingCents = pending.reduce((acc, o) => acc + o.runner_payout_cents, 0);
  const totalCents = rows.reduce((acc, r) => acc + r.amountCents, 0);
  const unpaidCents = rows.filter((r) => r.status === "pending").reduce((acc, r) => acc + r.amountCents, 0);

  return (
    <div className="space-y-5">
      <h1 className="text-3xl text-navy">Runner payouts</h1>
      {sp.notice ? <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">{sp.notice}</div> : null}
      {sp.error ? <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">{sp.error}</div> : null}

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-muted">Week (Sunday to Saturday)</p>
            <p className="font-display text-2xl text-navy" data-testid="payout-period">{periodLabel(period)}</p>
            <p className="text-sm text-muted">Pay by Monday, {formatDate(period.payDate)}. Runners get 89 percent of each order and $7 of each late cancel fee.</p>
          </div>
          <div className="flex gap-2">
            <Link className="btn btn-outline" href={`/admin/payouts?period=${addDays(period.start, -7)}`}>
              Previous week
            </Link>
            {!isFuture ? (
              <Link className="btn btn-outline" href={`/admin/payouts?period=${addDays(period.start, 7)}`}>
                Next week
              </Link>
            ) : null}
          </div>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="field-label">Jump to the week containing</span>
            <input type="date" name="period" className="field" defaultValue={period.start} />
          </label>
          <button className="btn btn-outline">Show week</button>
        </form>
      </div>

      <div className="card space-y-3">
        <h2 className="text-lg text-navy">Build the report</h2>
        <p className="text-sm text-muted">
          {pending.length
            ? `${pending.length} finished order${pending.length === 1 ? "" : "s"} from ${pendingRunners} Runner${pendingRunners === 1 ? "" : "s"} (${formatCents(pendingCents)}) ${pending.length === 1 ? "is" : "are"} not in the report yet.`
            : "Every finished order from this week is already in the report."}
          {isCurrentWeek ? " This week is still in progress, so more orders may finish before Saturday night." : ""}
        </p>
        <form action={generateReportAction}>
          <input type="hidden" name="period" value={period.start} />
          <SubmitButton className="btn btn-gold" pendingLabel="Building..." disabled={!pending.length}>
            Generate payout report
          </SubmitButton>
        </form>
      </div>

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg text-navy">Report</h2>
          {rows.length ? (
            <a className="text-sm text-navy underline" href={`/admin/payouts/csv?period=${period.start}`}>
              Download CSV
            </a>
          ) : null}
        </div>
        {!rows.length ? (
          <p className="text-sm text-muted">No payouts for this week yet.</p>
        ) : (
          <>
            <p className="text-sm text-muted">
              Total {formatCents(totalCents)}, still to pay {formatCents(unpaidCents)}.
            </p>
            <ul className="space-y-3" data-testid="payout-report">
              {rows.map((r) => (
                <li key={r.payoutId} className="rounded-lg border border-stone p-3 space-y-2" data-testid={`payout-${r.runnerEmail}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-navy">{r.runnerName}</p>
                      <p className="text-xs text-muted">
                        {r.orderCount} order{r.orderCount === 1 ? "" : "s"} · Pay to {String(r.payoutMethod ?? "").toUpperCase()} {r.payoutHandle ?? "(no handle on file)"}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-display text-xl text-navy" data-testid="payout-amount">
                        {formatCents(r.amountCents)}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                  </div>
                  {r.status === "paid" ? (
                    <p className="text-xs text-muted">
                      Paid {formatDateTime(r.paidAt)} by {String(r.method ?? "").toUpperCase()}, reference {r.reference}
                    </p>
                  ) : (
                    <form action={markPayoutPaidAction} className="grid gap-2 sm:grid-cols-[auto_1fr_auto] items-end">
                      <input type="hidden" name="payout_id" value={r.payoutId} />
                      <input type="hidden" name="period" value={period.start} />
                      <label className="block">
                        <span className="field-label">Paid by</span>
                        <select name="method" className="field" defaultValue={r.payoutMethod ?? "zelle"}>
                          <option value="zelle">Zelle</option>
                          <option value="venmo">Venmo</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="field-label">Reference or confirmation number</span>
                        <input name="reference" className="field" required />
                      </label>
                      <SubmitButton className="btn btn-primary" pendingLabel="Saving...">
                        Mark paid
                      </SubmitButton>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
