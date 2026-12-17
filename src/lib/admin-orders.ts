import "server-only";
import { logOrderEvent, type OrderStatus } from "@/lib/orders";
import { createServiceClient } from "@/lib/supabase/service";

const ASSIGNABLE: OrderStatus[] = ["pending", "pending_out_of_area", "waiting_for_runners", "accepted"];

/**
 * Admin assigns an order to a specific approved Linen Concierge who has finished Stripe payout setup (for example to
 * dispatch an out-of-area order by hand).
 * The order becomes accepted by that Linen Concierge. Only orders not yet picked up can be assigned.
 */
export async function adminAssignRunner(opts: { orderId: string; runnerId: string; actorId: string }) {
  const supabase = createServiceClient();
  const { data: runner } = await supabase.from("runners").select("id, name, status, stripe_ready").eq("id", opts.runnerId).maybeSingle();
  if (!runner || runner.status !== "approved") return { ok: false as const, message: "Pick an approved Linen Concierge." };
  if (!runner.stripe_ready) {
    return { ok: false as const, message: `${runner.name} has not finished Stripe payout setup, so they cannot take orders yet.` };
  }

  const { data: order } = await supabase.from("orders").select("id, status, runner_id").eq("id", opts.orderId).single();
  if (!order || !ASSIGNABLE.includes(order.status)) {
    return { ok: false as const, message: "Only orders that are not picked up yet can be assigned." };
  }

  const { data: updated, error } = await supabase
    .from("orders")
    .update({ runner_id: runner.id, status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("status", order.status)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false as const, message: error.message };
  if (!updated) return { ok: false as const, message: "This order changed. Refresh and try again." };

  await logOrderEvent({
    orderId: order.id,
    eventType: "status_change",
    from: order.status,
    to: "accepted",
    note: `Admin assigned to ${runner.name}`,
    actorId: opts.actorId,
  });
  return { ok: true as const };
}

/** Admin takes an accepted (not yet picked up) order back from its Linen Concierge and returns it to the pending pool. */
export async function adminUnassignRunner(opts: { orderId: string; actorId: string }) {
  const supabase = createServiceClient();
  const { data: updated, error } = await supabase
    .from("orders")
    .update({ runner_id: null, status: "pending", accepted_at: null })
    .eq("id", opts.orderId)
    .eq("status", "accepted")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false as const, message: error.message };
  if (!updated) return { ok: false as const, message: "Only accepted orders that are not picked up yet can be unassigned." };
  await logOrderEvent({
    orderId: opts.orderId,
    eventType: "status_change",
    from: "accepted",
    to: "pending",
    note: "Admin removed the Linen Concierge",
    actorId: opts.actorId,
  });
  return { ok: true as const };
}
