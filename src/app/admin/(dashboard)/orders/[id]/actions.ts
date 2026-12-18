import "server-only";

import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { adminAssignRunner, adminUnassignRunner } from "@/lib/admin-orders";
import { requireAdmin } from "@/lib/auth/session";
import { adminSetOrderStatus, cancelOrder, logOrderEvent, type OrderStatus } from "@/lib/orders";
import { notifyOrderStatus } from "@/lib/order-notifications";
import { createServiceClient } from "@/lib/supabase/service";

const STATUSES: OrderStatus[] = [
  // Not awaiting_payment: only a booking that has not been paid is in it, never a manual target.
  "pending", "pending_out_of_area", "waiting_for_runners", "accepted", "picked_up", "washing",
  "out_for_delivery", "delivered", "completed", "canceled", "no_show",
];


function finish(result: { ok: boolean; message?: string }, notice: string): never {
  if (result.ok) succeed(notice);
  fail(result.message ?? "Something went wrong.");
}

export async function overrideStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const orderId = String(formData.get("order_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const to = String(formData.get("status")) as OrderStatus;
    if (!STATUSES.includes(to)) fail("Choose a valid status.");
    const note = String(formData.get("note") ?? "").trim() || null;
    finish(await adminSetOrderStatus({ orderId, actorId: profileId, to, note }), "Status updated.");
  });
}

export async function cancelOrderAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const orderId = String(formData.get("order_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const reason = String(formData.get("reason") ?? "").trim() || null;
    finish(await cancelOrder({ orderId, actorId: profileId, reason, by: "admin" }), "Order canceled.");
  });
}

export async function assignRunnerAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const orderId = String(formData.get("order_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const runnerId = String(formData.get("runner_id") ?? "");
    if (!runnerId) fail("Pick a Linen Concierge first.");
    finish(await adminAssignRunner({ orderId, runnerId, actorId: profileId }), "Linen Concierge assigned.");
  });
}

export async function unassignRunnerAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const orderId = String(formData.get("order_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    finish(await adminUnassignRunner({ orderId, actorId: profileId }), "Linen Concierge removed. The order is back in the pending pool.");
  });
}

export async function addNoteAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const orderId = String(formData.get("order_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const note = String(formData.get("note") ?? "").trim();
    if (!note) fail("Write a note first.");
    await logOrderEvent({ orderId, eventType: "note", note: note.slice(0, 2000), actorId: profileId });
    succeed("Note added.");
  });
}

/**
 * Sends the customer the "your laundry is back" email again (with its "Add a tip" button and tipping code), for a
 * delivered or completed order. Logged on the order. Useful when the first email was lost or sent before a fix.
 */
export async function resendDeliveredEmailAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const orderId = String(formData.get("order_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const { data: order } = await createServiceClient().from("orders").select("*").eq("id", orderId).maybeSingle();
    if (!order) fail("Order not found.");
    if (order.status !== "delivered" && order.status !== "completed") fail("Only a delivered order has this email.");
    if (!order.email) fail("This order has no customer email.");
    await notifyOrderStatus(order, "delivered");
    await logOrderEvent({ orderId, eventType: "note", note: "Admin resent the \"your laundry is back\" email", actorId: profileId });
    succeed("Email sent again to the customer.");
  });
}
