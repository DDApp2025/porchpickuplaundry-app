import Link from "next/link";
import { loadAvailableOrders } from "@/app/runner/available-data";
import { requireRunner } from "@/lib/auth/session";
import { firstName } from "@/lib/runners";
import { runnerSharePct } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { AvailableOrders } from "./available-orders";
import { RunnerStatusNotice } from "./runner-status-notice";

export const metadata = { title: "Available orders" };

export default async function RunnerDashboard() {
  const { runner } = await requireRunner();
  if (runner.status !== "approved") return <RunnerStatusNotice runner={runner} />;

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
      <h1 className="text-3xl text-navy mb-1">Hi {firstName(runner.name)}</h1>
      <p className="text-muted mb-4">Open pickups in your area. First to accept gets the order.</p>
      {!runner.stripe_ready ? (
        <div className="card mb-4 border-gold bg-gold-light space-y-2" data-testid="stripe-setup-needed">
          <p className="font-medium text-navy">Set up payouts with Stripe to start accepting orders</p>
          <p className="text-sm">
            We pay you through Stripe, our payment partner. Stripe asks for your bank account and tax details (about 5 minutes). Until that is done
            you can see open pickups but not accept them.
          </p>
          {/* Plain link to a route that redirects to Stripe (not a server action). */}
          <a className="btn btn-gold" href="/runner/profile/stripe/start">
            {runner.stripe_account_id ? "Continue Stripe setup" : "Set up payouts with Stripe"}
          </a>
        </div>
      ) : null}
      {activeCount ? (
        <Link href="/runner/my-orders" className="card mb-4 flex items-center justify-between hover:border-gold">
          <span>
            You have <strong>{activeCount}</strong> active order{activeCount === 1 ? "" : "s"}.
          </span>
          <span className="text-navy underline text-sm">View</span>
        </Link>
      ) : null}
      {!runner.service_zips.length ? (
        <div className="card text-muted">
          You have no service area set.{" "}
          <Link className="text-navy underline" href="/runner/profile">
            Pick your areas
          </Link>{" "}
          to see orders.
        </div>
      ) : (
        <AvailableOrders initial={available.ok ? available.orders : []} canAccept={Boolean(runner.stripe_ready)} runnerPct={runnerSharePct(settings)} />
      )}
    </div>
  );
}
