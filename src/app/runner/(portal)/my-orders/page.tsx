import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { requireRunner } from "@/lib/auth/session";
import { formatDate, windowLabel } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
import { areaForZip } from "@/lib/service-areas";
import { createServiceClient } from "@/lib/supabase/service";
import { RunnerStatusNotice } from "../runner-status-notice";

export const metadata = { title: "My orders" };

const ACTIVE = ["accepted", "picked_up", "washing", "out_for_delivery"] as const;
const HISTORY = ["delivered", "completed", "canceled", "no_show"] as const;

export default async function MyOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { runner } = await requireRunner();
  if (runner.status !== "approved" && runner.status !== "suspended") return <RunnerStatusNotice runner={runner} />;
  const { tab } = await searchParams;
  const history = tab === "history";

  const service = createServiceClient();
  const { data: orders } = await service
    .from("orders")
    .select("id, status, name, city, zip, pickup_date, window, estimated_bags, actual_bags, runner_payout_cents, late_cancel_fee_cents")
    .eq("runner_id", runner.id)
    .in("status", history ? [...HISTORY] : [...ACTIVE])
    .order(history ? "updated_at" : "pickup_date", { ascending: !history })
    .limit(50);

  const tabClass = (on: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm ${on ? "bg-navy text-cream border-navy" : "border-stone bg-white text-navy"}`;

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl text-navy mb-4">My orders</h1>
      <div className="flex gap-2 mb-4" role="tablist">
        <Link href="/runner/my-orders" className={tabClass(!history)} role="tab" aria-selected={!history}>
          Active
        </Link>
        <Link href="/runner/my-orders?tab=history" className={tabClass(history)} role="tab" aria-selected={history}>
          History
        </Link>
      </div>
      {!orders?.length ? (
        <div className="card text-muted">
          {history ? "No finished orders yet." : "No active orders. Accept one from the Available list."}
        </div>
      ) : (
        <ul className="space-y-3" data-testid={history ? "history-orders" : "active-orders"}>
          {orders.map((o) => {
            const bags = o.actual_bags ?? o.estimated_bags;
            const earns = (o.status === "canceled" || o.status === "no_show") && o.late_cancel_fee_cents === 0 ? 0 : o.runner_payout_cents;
            return (
              <li key={o.id}>
                <Link href={`/runner/order/${o.id}`} className="card block hover:border-gold" data-testid={`my-order-${o.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-navy">{o.name}</p>
                      <p className="text-sm text-muted">
                        {o.city || areaForZip(o.zip)} {o.zip}
                      </p>
                      <p className="text-sm">
                        {formatDate(o.pickup_date)}, {windowLabel(o.window)}
                      </p>
                      <p className="text-sm text-muted">
                        {bags} bag{bags === 1 ? "" : "s"} · {formatCents(earns)}
                      </p>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
