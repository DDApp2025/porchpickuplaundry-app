import { StatusBadge } from "@/components/status-badge";
import { getLocale } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { requireRunner } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { orderNumber } from "@/lib/orders";
import { formatCents } from "@/lib/pricing";
import { runnerSharePct } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { payoutWeek, sumEarnings } from "@/lib/runner-portal";
import { loadSentInYear } from "@/lib/year-sent";
import { createServiceClient } from "@/lib/supabase/service";
import { RunnerStatusNotice } from "../runner-status-notice";

export async function generateMetadata() {
  const t = await getLocale().then((l) => translator(l, "runner"));
  return { title: t("metaEarnings") };
}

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

  const locale = await getLocale();
  const t = translator(locale, "runner");
  const service = createServiceClient();
  const thisWeek = payoutWeek();

  const [{ data: orders }, { data: transfers }, { data: sent }, { data: tips }] = await Promise.all([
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
    // Tips: 100% theirs, shown on their own line (never mixed into order pay).
    service.from("tips").select("order_id, amount_cents, refunded_cents, paid_at, transfer_status, transferred_at").eq("runner_id", runner.id).eq("status", "succeeded").order("paid_at", { ascending: false }),
  ]);

  const earned = orders ?? [];
  const thisWeekCents = sumEarnings(earned, thisWeek);
  const lifetimeCents = sumEarnings(earned);
  const sentCents = (sent ?? []).reduce((sum, t) => sum + t.amount_cents, 0);
  const allTips = tips ?? [];
  const inRange = (iso: string | null, r: { start: Date; end: Date }) => Boolean(iso) && new Date(iso!) >= r.start && new Date(iso!) < r.end;
  // A tip refunded to the customer counts only for what the customer kept paid.
  const kept = (tp: { amount_cents: number; refunded_cents: number }) => tp.amount_cents - tp.refunded_cents;
  const tipsCents = allTips.reduce((sum, tp) => sum + kept(tp), 0);
  const tipsThisWeekCents = allTips.filter((tp) => inRange(tp.paid_at, thisWeek)).reduce((sum, tp) => sum + kept(tp), 0);
  // The calendar year in Las Vegas: order pay earned and tips paid this year (both count for tax forms).
  const year = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }).slice(0, 4));
  // The same yearly basis as the admin's CSV for tax forms: sent through Stripe this year, by the date sent.
  const sentThisYear = (await loadSentInYear(year, runner.id)).get(runner.id) ?? { orderPayCents: 0, tipsCents: 0 };
  const yearPayCents = sentThisYear.orderPayCents;
  const yearTipsCents = sentThisYear.tipsCents;

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl text-navy mb-1">{t("earningsTitle")}</h1>
      <p className="text-muted mb-5">
        {t("earningsIntro", { pct: runnerPct })}{" "}
        {runner.stripe_ready ? (
          <a className="text-navy underline" href="/concierge/profile/stripe/dashboard">
            {t("openYourDashboard")}
          </a>
        ) : (
          <a className="text-navy underline" href="/concierge/profile/stripe/start">
            {t("setUpStripe")}
          </a>
        )}
        .
      </p>
      <div className="grid gap-3 sm:grid-cols-2 mb-3">
        <Stat
          label={t("statThisWeek")}
          value={formatCents(thisWeekCents)}
          note={t("weekRange", { start: formatDate(thisWeek.startDate, locale), end: formatDate(thisWeek.endDate, locale) })}
          testId="earnings-this-week"
        />
        <Stat label={t("statSent")} value={formatCents(sentCents)} note={t("statSentNote")} testId="earnings-transferred" />
        <Stat label={t("statLifetime")} value={formatCents(lifetimeCents)} note={t("statLifetimeNote")} testId="earnings-lifetime" />
        <Stat label={t("statTips")} value={formatCents(tipsCents)} note={t("statTipsNote", { week: formatCents(tipsThisWeekCents) })} testId="earnings-tips" />
      </div>
      <p className="text-sm text-muted mb-6" data-testid="earnings-year">
        {t("yearTotals", { pay: formatCents(yearPayCents), tips: formatCents(yearTipsCents), total: formatCents(yearPayCents + yearTipsCents) })}
      </p>

      {allTips.length ? (
        <>
          <h2 className="text-xl text-navy mb-3">{t("tipsTitle")}</h2>
          <ul className="space-y-2 mb-6" data-testid="runner-tips">
            {allTips.slice(0, 30).map((tp) => (
              <li key={tp.order_id} className="card flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-navy">{formatCents(kept(tp))}</p>
                  <p className="text-xs text-muted">
                    {t("tipFromOrder", { number: orderNumber(tp.order_id) })}
                    {tp.paid_at ? `, ${formatDate(tp.paid_at, locale)}` : ""}
                  </p>
                </div>
                <span className="text-xs text-muted">
                  {tp.transfer_status === "transferred"
                    ? t("tipTransferSent")
                    : tp.transfer_status === "canceled"
                      ? t("tipRefundedToCustomer")
                      : tp.transfer_status === "processing"
                        ? t("tipTransferSending")
                        : t("tipTransferWaiting")}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <h2 className="text-xl text-navy mb-3">{t("transfersTitle")}</h2>
      {!transfers?.length ? (
        <div className="card text-muted">{t("noTransfers")}</div>
      ) : (
        <ul className="space-y-2" data-testid="runner-transfers">
          {transfers.map((tr) => (
            <li key={tr.id} className="card flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-navy">{formatCents(tr.amount_cents)}</p>
                <p className="text-xs text-muted">
                  {t("transferOrder", { number: orderNumber(tr.order_id) })}
                  {tr.transferred_at ? t("transferSentOn", { date: formatDate(tr.transferred_at, locale) }) : ""}
                  {tr.status === "pending" || tr.status === "failed" ? t("transferWaiting") : ""}
                </p>
              </div>
              <StatusBadge status={tr.status === "failed" ? "pending" : tr.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
