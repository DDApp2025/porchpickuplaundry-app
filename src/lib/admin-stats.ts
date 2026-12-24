import "server-only";
import { isApplicationStarted } from "@/lib/application-steps";
import { currentPeriod } from "@/lib/payouts";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";

export const OPEN_ORDER_STATUSES = [
  "pending",
  "waiting_for_runners",
  "pending_out_of_area",
  "accepted",
  "picked_up",
  "washing",
  "out_for_delivery",
] as const;

export type AdminStats = {
  openOrders: number;
  pendingApplications: number;
  activeRunners: number;
  /** Approved Linen Concierges who finished Stripe payout setup (they can accept orders; launch gating counts these). */
  readyRunners: number;
  launchThreshold: number;
  launchReady: boolean;
  week: { start: string; end: string };
  weekRevenueCents: number;
  weekGrossCents: number;
  weekPayoutsCents: number;
  weekEarnedOrders: number;
  /** Tips paid this week: 100% to the Linen Concierges, never platform income. */
  weekTipsCents: number;
  weekTips: number;
  unpaidInvoices: number;
  unpaidInvoicesCents: number;
};

/**
 * Admin home numbers. "This week" is Sunday 00:00 to Saturday 23:59 Las Vegas time.
 * Earned work in the week: delivered or completed orders delivered this week, plus late-cancel and
 * no-show fees charged this week. Revenue is the platform share; payouts owed is the Linen Concierge share.
 */
export async function getAdminStats(now: Date = new Date()): Promise<AdminStats> {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const period = currentPeriod(now);
  const from = period.startUtc.toISOString();
  const to = period.endUtc.toISOString();

  const [open, apps, runners, ready, delivered, fees, invoices, tips] = await Promise.all([
    supabase.from("orders").select("id", { count: "exact", head: true }).in("status", [...OPEN_ORDER_STATUSES]),
    // Applications to review. Step 1 only sign-ups (two-step application, section 18) are not counted: there is nothing to review yet.
    supabase.from("runners").select("id, agreements").in("status", ["pending", "needs_info"]),
    supabase.from("runners").select("id", { count: "exact", head: true }).eq("status", "approved"),
    supabase.from("runners").select("id", { count: "exact", head: true }).eq("status", "approved").eq("stripe_ready", true),
    supabase
      .from("orders")
      .select("total_cents, platform_fee_cents, runner_payout_cents")
      .in("status", ["delivered", "completed"])
      .gte("delivered_at", from)
      .lt("delivered_at", to),
    supabase
      .from("orders")
      .select("total_cents, platform_fee_cents, runner_payout_cents")
      .in("status", ["canceled", "no_show"])
      .gt("total_cents", 0)
      .gte("canceled_at", from)
      .lt("canceled_at", to),
    supabase.from("invoices").select("amount_cents").eq("status", "unpaid"),
    supabase.from("tips").select("amount_cents").eq("status", "succeeded").gte("paid_at", from).lt("paid_at", to),
  ]);

  const earned = [...(delivered.data ?? []), ...(fees.data ?? [])];
  const sum = (key: "total_cents" | "platform_fee_cents" | "runner_payout_cents") =>
    earned.reduce((acc, o) => acc + (o[key] ?? 0), 0);
  const activeRunners = runners.count ?? 0;
  const readyRunners = ready.count ?? 0;

  return {
    openOrders: open.count ?? 0,
    pendingApplications: (apps.data ?? []).filter((r) => !isApplicationStarted(r.agreements)).length,
    activeRunners,
    readyRunners,
    launchThreshold: settings.launch_runner_threshold,
    launchReady: readyRunners >= settings.launch_runner_threshold,
    week: { start: period.start, end: period.end },
    weekRevenueCents: sum("platform_fee_cents"),
    weekGrossCents: sum("total_cents"),
    weekPayoutsCents: sum("runner_payout_cents"),
    weekEarnedOrders: earned.length,
    weekTipsCents: (tips.data ?? []).reduce((acc, t) => acc + t.amount_cents, 0),
    weekTips: tips.data?.length ?? 0,
    unpaidInvoices: invoices.data?.length ?? 0,
    unpaidInvoicesCents: (invoices.data ?? []).reduce((acc, i) => acc + i.amount_cents, 0),
  };
}
