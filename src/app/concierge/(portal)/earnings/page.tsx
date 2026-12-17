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
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        <Stat
          label={t("statThisWeek")}
          value={formatCents(thisWeekCents)}
          note={t("weekRange", { start: formatDate(thisWeek.startDate, locale), end: formatDate(thisWeek.endDate, locale) })}
          testId="earnings-this-week"
        />
        <Stat label={t("statSent")} value={formatCents(sentCents)} note={t("statSentNote")} testId="earnings-transferred" />
        <Stat label={t("statLifetime")} value={formatCents(lifetimeCents)} note={t("statLifetimeNote")} testId="earnings-lifetime" />
      </div>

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
