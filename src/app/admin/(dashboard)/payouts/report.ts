import { combineTransfers } from "@/lib/stripe-logic";
import "server-only";
import { STALE_PROCESSING_MS } from "@/lib/stripe-logic";
import type { PayoutPeriod } from "@/lib/payouts";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

type TransferRow = Database["public"]["Tables"]["transfers"]["Row"];

/** What the admin sees for one order's Linen Concierge share. */
export type TransferState =
  | "transferred"
  /** Some of the share was sent (for example 86 percent of what was collected after a declined card); the rest is due when the balance is paid. */
  | "partly_transferred"
  | "processing"
  | "waiting_payment"
  | "waiting_runner"
  | "failed"
  | "waived"
  | "not_started";

export type TransferLine = {
  orderId: string;
  orderStatus: string;
  earnedAt: string | null;
  runnerId: string;
  runnerName: string;
  runnerEmail: string;
  amountCents: number;
  invoiceStatus: string | null;
  state: TransferState;
  stripeTransferId: string | null;
  reason: string | null;
  transferredAt: string | null;
  /** The admin may press Retry (or Pay Linen Concierge anyway for a waived invoice). */
  canRetry: boolean;
};

export const STATE_LABEL: Record<TransferState, string> = {
  transferred: "Transferred",
  partly_transferred: "Partly transferred",
  processing: "Sending to Stripe",
  waiting_payment: "Waiting for customer payment",
  waiting_runner: "Waiting for the Linen Concierge's Stripe setup",
  failed: "Failed",
  waived: "Invoice waived: not transferred",
  not_started: "Not sent yet",
};

function stateOf(invoiceStatus: string | null, t: TransferRow | undefined, now: number, payoutCents: number): TransferState {
  if (t?.status === "transferred") return t.amount_cents < payoutCents ? "partly_transferred" : "transferred";
  if (t?.status === "processing") return now - new Date(t.updated_at).getTime() < STALE_PROCESSING_MS ? "processing" : "failed";
  if (t?.status === "failed") return "failed";
  if (t?.status === "pending") return "waiting_runner";
  if (invoiceStatus === "waived") return "waived";
  if (invoiceStatus !== "paid") return "waiting_payment";
  return "not_started";
}

type EarnedOrder = {
  id: string;
  status: string;
  runner_id: string | null;
  runner_payout_cents: number;
  delivered_at: string | null;
  canceled_at: string | null;
};

async function linesFor(orders: EarnedOrder[]): Promise<TransferLine[]> {
  const list = orders.filter((o): o is EarnedOrder & { runner_id: string } => Boolean(o.runner_id));
  if (!list.length) return [];
  const supabase = createServiceClient();
  const ids = list.map((o) => o.id);
  const [{ data: transfers }, { data: invoices }, { data: runners }] = await Promise.all([
    supabase.from("transfers").select("*").in("order_id", ids),
    supabase.from("invoices").select("order_id, status").in("order_id", ids),
    supabase.from("runners").select("id, name, email").in("id", Array.from(new Set(list.map((o) => o.runner_id)))),
  ]);
  // An order's share can go out in parts (one per customer charge); each order is one line.
  const partsByOrder = new Map<string, TransferRow[]>();
  for (const t of transfers ?? []) partsByOrder.set(t.order_id, [...(partsByOrder.get(t.order_id) ?? []), t]);
  const tByOrder = new Map([...partsByOrder].map(([orderId, parts]) => [orderId, combineTransfers(parts)!]));
  const invByOrder = new Map((invoices ?? []).map((i) => [i.order_id, i.status]));
  const runnerById = new Map((runners ?? []).map((r) => [r.id, r]));
  const now = Date.now();

  return list
    .map((o) => {
      const t = tByOrder.get(o.id);
      const invoiceStatus = invByOrder.get(o.id) ?? null;
      const state = stateOf(invoiceStatus, t, now, o.runner_payout_cents);
      const r = runnerById.get(o.runner_id);
      return {
        orderId: o.id,
        orderStatus: o.status,
        earnedAt: o.delivered_at ?? o.canceled_at,
        runnerId: o.runner_id,
        runnerName: r?.name ?? "Unknown Linen Concierge",
        runnerEmail: r?.email ?? "",
        amountCents: t?.amount_cents ?? o.runner_payout_cents,
        invoiceStatus,
        state,
        stripeTransferId: t?.stripe_transfer_id ?? null,
        reason: t?.failure_reason ?? null,
        transferredAt: t?.transferred_at ?? null,
        canRetry: (state === "partly_transferred" && invoiceStatus === "paid") || state === "failed" || state === "waiting_runner" || state === "not_started" || state === "waived",
      };
    })
    .sort((a, b) => a.runnerName.localeCompare(b.runnerName) || String(a.earnedAt).localeCompare(String(b.earnedAt)));
}

/**
 * Every order that earned a Linen Concierge money in the week, with its Stripe transfer state: delivered or completed
 * orders by delivery time, plus late cancel and no show fees (Linen Concierge share) by cancel time.
 */
export async function loadWeekTransfers(period: PayoutPeriod): Promise<TransferLine[]> {
  const supabase = createServiceClient();
  const from = period.startUtc.toISOString();
  const to = period.endUtc.toISOString();
  const cols = "id, status, runner_id, runner_payout_cents, delivered_at, canceled_at";
  const [delivered, fees] = await Promise.all([
    supabase.from("orders").select(cols).not("runner_id", "is", null).in("status", ["delivered", "completed"]).gte("delivered_at", from).lt("delivered_at", to),
    supabase
      .from("orders")
      .select(cols)
      .not("runner_id", "is", null)
      .in("status", ["canceled", "no_show"])
      .gt("late_cancel_fee_cents", 0)
      .gt("runner_payout_cents", 0)
      .gte("canceled_at", from)
      .lt("canceled_at", to),
  ]);
  if (delivered.error) throw new Error(delivered.error.message);
  if (fees.error) throw new Error(fees.error.message);
  return linesFor([...(delivered.data ?? []), ...(fees.data ?? [])]);
}

/** Transfers from any week that need the admin: failed, waiting for the Linen Concierge's Stripe setup, or stuck. */
export async function loadTransfersNeedingAttention(): Promise<TransferLine[]> {
  const supabase = createServiceClient();
  const { data: rows, error } = await supabase
    .from("transfers")
    .select("order_id")
    .in("status", ["pending", "failed", "processing"])
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);
  if (!rows?.length) return [];
  const { data: orders } = await supabase
    .from("orders")
    .select("id, status, runner_id, runner_payout_cents, delivered_at, canceled_at")
    .in("id", rows.map((r) => r.order_id));
  return (await linesFor(orders ?? [])).filter((l) => l.state !== "processing");
}
