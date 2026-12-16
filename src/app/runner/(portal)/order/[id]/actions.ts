"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireApprovedRunner } from "@/lib/auth/session";
import { runnerAdvanceOrder, runnerReleaseOrder, runnerReportNoShow, type OrderStatus } from "@/lib/orders";

const STEPS: OrderStatus[] = ["picked_up", "washing", "out_for_delivery", "delivered"];
const DONE: Record<string, string> = {
  picked_up: "Marked picked up. The customer was emailed.",
  washing: "Marked washing.",
  out_for_delivery: "Marked out for delivery. The customer was emailed.",
  delivered: "Marked delivered. The customer was emailed their invoice.",
};

function back(orderId: string, q: { notice?: string; error?: string }) {
  revalidatePath(`/runner/order/${orderId}`);
  revalidatePath("/runner/my-orders");
  revalidatePath("/runner/earnings");
  const key = q.error ? "error" : "notice";
  redirect(`/runner/order/${orderId}?${key}=${encodeURIComponent((q.error ?? q.notice) as string)}`);
}

export async function advanceAction(formData: FormData) {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const to = String(formData.get("to") ?? "") as OrderStatus;
  if (!STEPS.includes(to)) back(orderId, { error: "That step is not available." });
  const bagsRaw = formData.get("actual_bags");
  const result = await runnerAdvanceOrder({
    orderId,
    runnerId: runner.id,
    actorId: userId,
    to,
    actualBags: bagsRaw === null || bagsRaw === "" ? null : Number(bagsRaw),
  });
  back(orderId, result.ok ? { notice: DONE[to] } : { error: result.message });
}

export async function releaseAction(formData: FormData) {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const result = await runnerReleaseOrder({ orderId, runnerId: runner.id, actorId: userId, reason });
  if (!result.ok) back(orderId, { error: result.message });
  revalidatePath("/runner");
  revalidatePath("/runner/my-orders");
  redirect(`/runner/my-orders?released=1`);
}

export async function noShowAction(formData: FormData) {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const note = String(formData.get("note") ?? "").trim() || null;
  const result = await runnerReportNoShow({ orderId, runnerId: runner.id, actorId: userId, note });
  back(orderId, result.ok ? { notice: "Reported. The late cancel fee was applied and your share is added to your earnings." } : { error: result.message });
}
