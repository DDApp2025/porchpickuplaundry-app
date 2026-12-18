import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { invoiceNumber } from "@/lib/order-notifications";
import { addDays, currentPeriod, normalizePeriodStart, periodForDate, periodLabel } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { runnerSharePct } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { loadTransfersNeedingAttention, loadWeekTips, loadWeekTransfers, STATE_LABEL, type TipLine, type TransferLine, type TransferState } from "./report";

export const metadata = { title: "Payouts" };
export const dynamic = "force-dynamic";

const TONE: Record<TransferState, string> = {
  transferred: "bg-green-50 text-green-900 border-green-300",
  partly_transferred: "bg-gold-light text-navy border-gold",
  processing: "bg-blue-50 text-navy border-navy-mid",
  waiting_payment: "bg-gold-light text-navy border-gold",
  waiting_runner: "bg-gold-light text-navy border-gold",
  failed: "bg-red-50 text-red-900 border-red-300",
  waived: "bg-stone text-muted border-stone",
  not_started: "bg-cream-2 text-navy border-stone",
};

function StateBadge({ state }: { state: TransferState }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE[state]}`} data-testid="transfer-state">
      {STATE_LABEL[state]}
    </span>
  );
}

function TransferItem({ line, period, testPrefix = "transfer" }: { line: TransferLine; period: string; testPrefix?: string }) {
  return (
    <li className="rounded-lg border border-stone p-3 space-y-2" data-testid={`${testPrefix}-${line.orderId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href={`/admin/orders/${line.orderId}`} className="font-medium text-navy underline">
            {invoiceNumber(line.orderId)}
          </Link>
          <p className="text-sm">
            {line.runnerName} <span className="text-muted">{line.runnerEmail}</span>
          </p>
          <p className="text-xs text-muted">
            {line.orderStatus === "canceled" || line.orderStatus === "no_show" ? "Late fee share" : "Order"}
            {line.earnedAt ? `, ${formatDateTime(line.earnedAt)}` : ""}
            {line.stripeTransferId ? ` · Stripe ${line.stripeTransferId}` : ""}
            {line.transferredAt ? ` · sent ${formatDateTime(line.transferredAt)}` : ""}
          </p>
          {line.reason && line.state !== "transferred" ? (
            <p className="text-xs text-red-800" data-testid="transfer-reason">
              {line.reason}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <span className="font-display text-xl text-navy" data-testid="transfer-amount">
            {formatCents(line.amountCents)}
          </span>
          <StateBadge state={line.state} />
        </div>
      </div>
      {line.canRetry ? (
        <ActionForm action="transfer-retry">
          <input type="hidden" name="order_id" value={line.orderId} />
          <input type="hidden" name="period" value={period} />
          <SubmitButton className="btn btn-outline" pendingLabel="Sending...">
            {line.state === "waived" ? "Pay Linen Concierge anyway" : line.state === "not_started" ? "Send transfer" : "Retry transfer"}
          </SubmitButton>
        </ActionForm>
      ) : null}
    </li>
  );
}

const TIP_STATE: Record<string, string> = {
  none: "Not sent yet",
  pending: "Waiting for the Linen Concierge's Stripe account",
  processing: "Sending",
  transferred: "Sent",
  failed: "Failed",
  canceled: "Refunded to the customer, not sent",
};

function TipItem({ line, period }: { line: TipLine; period: string }) {
  return (
    <li className="rounded-lg border border-stone p-3 space-y-2" data-testid={`tip-${line.orderId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href={`/admin/orders/${line.orderId}`} className="font-medium text-navy underline">
            {invoiceNumber(line.orderId)}
          </Link>
          <p className="text-sm">
            {line.runnerName} <span className="text-muted">{line.runnerEmail}</span>
          </p>
          <p className="text-xs text-muted">
            Tip{line.paidAt ? `, paid ${formatDateTime(line.paidAt)}` : ""}
            {line.stripeTransferId ? ` · Stripe ${line.stripeTransferId}` : ""}
          </p>
          {line.reason && line.transferStatus !== "transferred" ? <p className="text-xs text-red-800">{line.reason}</p> : null}
          {line.refundFlagged ? <p className="text-xs text-red-800">The order was refunded in full after this tip. See the order.</p> : null}
        </div>
        <div className="flex items-center gap-3">
          <span className="font-display text-xl text-navy" data-testid="tip-amount">
            {formatCents(line.amountCents)}
          </span>
          <span className="inline-block whitespace-nowrap rounded-full border border-stone px-2.5 py-0.5 text-xs font-medium" data-testid="tip-transfer-state">
            {TIP_STATE[line.transferStatus] ?? line.transferStatus}
          </span>
        </div>
      </div>
      {line.transferStatus !== "transferred" && line.transferStatus !== "canceled" ? (
        <ActionForm action="tip-transfer-retry">
          <input type="hidden" name="tip_id" value={line.tipId} />
          <input type="hidden" name="period" value={period} />
          <SubmitButton className="btn btn-outline" pendingLabel="Sending...">
            {line.transferStatus === "none" ? "Send tip" : "Retry tip transfer"}
          </SubmitButton>
        </ActionForm>
      ) : null}
    </li>
  );
}

export default async function PayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  await requireAdmin();
  const settings = await getSettings();
  const sp = await searchParams;
  const start = normalizePeriodStart(sp.period) ?? currentPeriod().start;
  const period = periodForDate(start);
  const isFuture = period.start >= currentPeriod().start;

  const [lines, attention, tips] = await Promise.all([loadWeekTransfers(period), loadTransfersNeedingAttention(), loadWeekTips(period)]);
  const tipsTotal = tips.reduce((acc, l) => acc + l.amountCents, 0);
  const tipsSent = tips.filter((l) => l.transferStatus === "transferred").reduce((acc, l) => acc + l.amountCents, 0);
  const year = Number(period.start.slice(0, 4));
  const sum = (states: TransferState[]) => lines.filter((l) => states.includes(l.state)).reduce((acc, l) => acc + l.amountCents, 0);

  return (
    <div className="space-y-5">
      <h1 className="text-3xl text-navy">Linen Concierge payouts</h1>
      <p className="text-sm text-muted">
        Linen Concierges are paid through Stripe. When an order is delivered and the customer has paid, the Linen Concierge&apos;s {runnerSharePct(settings)} percent (or{" "}
        {formatCents(settings.late_cancel_runner_cents)} of a late cancel fee) is transferred to their Stripe account automatically; Stripe then pays it
        out to their bank. The platform keeps {settings.platform_fee_pct} percent and pays Stripe&apos;s fees.
      </p>

      {attention.length ? (
        <div className="card space-y-3 border-red-300" data-testid="transfers-attention">
          <h2 className="text-lg text-navy">Needs attention (all weeks)</h2>
          <ul className="space-y-3">
            {attention.map((l) => (
              <TransferItem key={l.orderId} line={l} period={period.start} testPrefix="attention" />
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-muted">Week (Sunday to Saturday)</p>
            <p className="font-display text-2xl text-navy" data-testid="payout-period">{periodLabel(period)}</p>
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg text-navy">Transfers for this week</h2>
          {lines.length ? (
            <a className="text-sm text-navy underline" href={`/admin/payouts/csv?period=${period.start}`}>
              Download CSV
            </a>
          ) : null}
        </div>
        {!lines.length ? (
          <p className="text-sm text-muted">No delivered orders or late fees this week yet.</p>
        ) : (
          <>
            <p className="text-sm text-muted" data-testid="transfer-totals">
              Transferred {formatCents(sum(["transferred"]))}, waiting for customer payment {formatCents(sum(["waiting_payment"]))}, needs attention{" "}
              {formatCents(sum(["failed", "waiting_runner", "not_started", "processing"]))}.
            </p>
            <ul className="space-y-3" data-testid="transfer-list">
              {lines.map((l) => (
                <TransferItem key={l.orderId} line={l} period={period.start} />
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="card space-y-3" data-testid="tips-section">
        <h2 className="text-lg text-navy">Tips paid this week</h2>
        <p className="text-sm text-muted">
          Customers can tip for 7 days after delivery. 100 percent of every tip is sent to the Linen Concierge as its own transfer; the platform pays the
          card fee. Tips are not platform income.
        </p>
        {!tips.length ? (
          <p className="text-sm text-muted">No tips this week.</p>
        ) : (
          <>
            <p className="text-sm text-muted" data-testid="tip-totals">
              Tips {formatCents(tipsTotal)}, sent {formatCents(tipsSent)}, not sent yet {formatCents(tipsTotal - tipsSent)}.
            </p>
            <ul className="space-y-3">
              {tips.map((l) => (
                <TipItem key={l.tipId} line={l} period={period.start} />
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="card space-y-2">
        <h2 className="text-lg text-navy">Yearly totals for tax forms</h2>
        <p className="text-sm text-muted">
          What each Linen Concierge was sent through Stripe in a calendar year, counted by the date each transfer was sent and less any transfer
          reversed at Stripe: order pay and tips on their own columns, and the total. Each Linen Concierge sees the same numbers on their earnings page.
        </p>
        <div className="flex flex-wrap gap-3 text-sm">
          <a className="text-navy underline" href={`/admin/payouts/csv?year=${year}`} data-testid="year-csv">
            Download {year} totals (CSV)
          </a>
          <a className="text-navy underline" href={`/admin/payouts/csv?year=${year - 1}`}>
            Download {year - 1} totals (CSV)
          </a>
        </div>
      </div>
    </div>
  );
}
