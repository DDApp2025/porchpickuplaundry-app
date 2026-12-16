import Link from "next/link";
import { loadAvailableOrders } from "@/app/runner/available-data";
import { requireRunner } from "@/lib/auth/session";
import { firstName } from "@/lib/runners";
import { createServiceClient } from "@/lib/supabase/service";
import { AvailableOrders } from "./available-orders";
import { RunnerStatusNotice } from "./runner-status-notice";

export const metadata = { title: "Available orders" };

export default async function RunnerDashboard() {
  const { runner } = await requireRunner();
  if (runner.status !== "approved") return <RunnerStatusNotice runner={runner} />;

  const service = createServiceClient();
  const [available, { count: activeCount }] = await Promise.all([
    loadAvailableOrders(),
    service
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("runner_id", runner.id)
      .in("status", ["accepted", "picked_up", "washing", "out_for_delivery"]),
  ]);

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl text-navy mb-1">Hi {firstName(runner.name)}</h1>
      <p className="text-muted mb-4">Open pickups in your area. First to accept gets the order.</p>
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
        <AvailableOrders initial={available.ok ? available.orders : []} />
      )}
    </div>
  );
}
