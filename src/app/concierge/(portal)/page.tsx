import Link from "next/link";
import { redirect } from "next/navigation";
import { loadAvailableOrders } from "@/app/concierge/available-data";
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

export default async function RunnerDashboard({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const { runner } = await requireRunner();
  if (runner.status !== "approved") return <RunnerStatusNotice runner={runner} />;
  // Item 17: the first visit after approval goes to the "Get ready to earn" checklist while the bank account is
  // missing. Strict null: if the column is not in the database yet (undefined), never redirect.
  if (!runner.stripe_ready && runner.get_ready_seen_at === null) redirect("/concierge/get-ready");
  const { notice, error } = await searchParams;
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
      {notice ? (
        <div className="mb-4 rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-green-900" role="status" data-testid="runner-notice">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-900" role="alert">
          {error}
        </div>
      ) : null}
      {activeCount ? (
        <Link href="/concierge/my-orders" className="card mb-4 flex items-center justify-between hover:border-gold">
          <span>
            {t("activePrefix")} <strong>{activeCount}</strong> {activeCount === 1 ? t("activeSuffixOne") : t("activeSuffixOther")}
          </span>
          <span className="text-navy underline text-sm">{t("view")}</span>
        </Link>
      ) : null}
      {!runner.service_zips.length ? (
        <div className="card text-muted">
          {t("noAreaBefore")}{" "}
          <Link className="text-navy underline" href="/concierge/profile">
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
