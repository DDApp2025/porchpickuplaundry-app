import Link from "next/link";
import { loadAvailableOrders } from "@/app/runner/available-data";
import { getT } from "@/i18n/server";
import { requireRunner } from "@/lib/auth/session";
import { firstName } from "@/lib/runners";
import { runnerSharePct } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { AvailableOrders } from "./available-orders";
import { RunnerStatusNotice } from "./runner-status-notice";

export async function generateMetadata() {
  const t = await getT("runner");
  return { title: t("metaAvailable") };
}

export default async function RunnerDashboard() {
  const { runner } = await requireRunner();
  if (runner.status !== "approved") return <RunnerStatusNotice runner={runner} />;
  const t = await getT("runner");

  const service = createServiceClient();
  const [available, { count: activeCount }, settings] = await Promise.all([
    loadAvailableOrders(),
    service
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("runner_id", runner.id)
      .in("status", ["accepted", "picked_up", "washing", "out_for_delivery"]),
    getSettings(),
  ]);

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl text-navy mb-1">{t("hi", { name: firstName(runner.name) })}</h1>
      <p className="text-muted mb-4">{t("intro")}</p>
      {!runner.stripe_ready ? (
        <div className="card mb-4 border-gold bg-gold-light space-y-2" data-testid="stripe-setup-needed">
          <p className="font-medium text-navy">{t("stripeNeededTitle")}</p>
          <p className="text-sm">{t("stripeNeededBody")}</p>
          {/* Plain link to a route that redirects to Stripe (not a server action). */}
          <a className="btn btn-gold" href="/runner/profile/stripe/start">
            {runner.stripe_account_id ? t("continueStripeSetup") : t("setUpStripe")}
          </a>
        </div>
      ) : null}
      {activeCount ? (
        <Link href="/runner/my-orders" className="card mb-4 flex items-center justify-between hover:border-gold">
          <span>
            {t("activePrefix")} <strong>{activeCount}</strong> {activeCount === 1 ? t("activeSuffixOne") : t("activeSuffixOther")}
          </span>
          <span className="text-navy underline text-sm">{t("view")}</span>
        </Link>
      ) : null}
      {!runner.service_zips.length ? (
        <div className="card text-muted">
          {t("noAreaBefore")}{" "}
          <Link className="text-navy underline" href="/runner/profile">
            {t("pickAreas")}
          </Link>{" "}
          {t("noAreaAfter")}
        </div>
      ) : (
        <AvailableOrders initial={available.ok ? available.orders : []} canAccept={Boolean(runner.stripe_ready)} runnerPct={runnerSharePct(settings)} />
      )}
    </div>
  );
}
