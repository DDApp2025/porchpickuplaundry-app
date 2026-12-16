"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminAssignRunner, adminUnassignRunner } from "@/lib/admin-orders";
import { requireAdmin } from "@/lib/auth/session";
import { adminSetOrderStatus, cancelOrder, logOrderEvent, type OrderStatus } from "@/lib/orders";

const STATUSES: OrderStatus[] = [
  "pending", "pending_out_of_area", "waiting_for_runners", "accepted", "picked_up", "washing",
  "out_for_delivery", "delivered", "completed", "canceled", "no_show",
];

function done(orderId: string, result: { ok: boolean; message?: string }, notice: string): never {
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin");
  const q = result.ok ? `notice=${encodeURIComponent(notice)}` : `error=${encodeURIComponent(result.message ?? "Something went wrong.")}`;
  redirect(`/admin/orders/${orderId}?${q}`);
}

export async function overrideStatusAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const orderId = String(formData.get("order_id"));
  const to = String(formData.get("status")) as OrderStatus;
  if (!STATUSES.includes(to)) done(orderId, { ok: false, message: "Choose a valid status." }, "");
  const note = String(formData.get("note") ?? "").trim() || null;
  done(orderId, await adminSetOrderStatus({ orderId, actorId: profileId, to, note }), "Status updated.");
}

export async function cancelOrderAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const orderId = String(formData.get("order_id"));
  const reason = String(formData.get("reason") ?? "").trim() || null;
  done(orderId, await cancelOrder({ orderId, actorId: profileId, reason, by: "admin" }), "Order canceled.");
}

export async function assignRunnerAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const orderId = String(formData.get("order_id"));
  const runnerId = String(formData.get("runner_id") ?? "");
  if (!runnerId) done(orderId, { ok: false, message: "Pick a Runner first." }, "");
  done(orderId, await adminAssignRunner({ orderId, runnerId, actorId: profileId }), "Runner assigned.");
}

export async function unassignRunnerAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const orderId = String(formData.get("order_id"));
  done(orderId, await adminUnassignRunner({ orderId, actorId: profileId }), "Runner removed. The order is back in the pending pool.");
}

export async function addNoteAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const orderId = String(formData.get("order_id"));
  const note = String(formData.get("note") ?? "").trim();
  if (!note) done(orderId, { ok: false, message: "Write a note first." }, "");
  await logOrderEvent({ orderId, eventType: "note", note: note.slice(0, 2000), actorId: profileId });
  done(orderId, { ok: true }, "Note added.");
}
