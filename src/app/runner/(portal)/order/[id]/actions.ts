import "server-only";
import { requireApprovedRunner } from "@/lib/auth/session";
import { runnerAdvanceOrder, runnerReleaseOrder, runnerReportNoShow, type OrderStatus } from "@/lib/orders";
import { SPECIALTY_KINDS, type SpecialtyKind } from "@/lib/pricing";

const STEPS: OrderStatus[] = ["picked_up", "washing", "out_for_delivery", "delivered"];
const DONE: Record<string, string> = {
  picked_up: "Marked picked up. The customer was emailed the final total and a link to pay.",
  washing: "Marked washing.",
  out_for_delivery: "Marked out for delivery. The customer was emailed.",
  delivered: "Marked delivered. The customer was emailed. Your share is sent to your Stripe account once the customer has paid.",
};

/**
 * These actions run from plain HTML form posts to /runner/act (see src/app/runner/act/route.ts) and
 * return the address to send the browser to (no Next.js redirect or path revalidation).
 */
function back(orderId: string, q: { notice?: string; error?: string }): string {
  const key = q.error ? "error" : "notice";
  return `/runner/order/${orderId}?${key}=${encodeURIComponent((q.error ?? q.notice) as string)}`;
}

export async function advanceAction(formData: FormData): Promise<string> {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const to = String(formData.get("to") ?? "") as OrderStatus;
  if (!STEPS.includes(to)) return back(orderId, { error: "That step is not available." });
  const bagsRaw = formData.get("actual_bags");
  const specialtyCounts: Partial<Record<SpecialtyKind, unknown>> = {};
  for (const k of SPECIALTY_KINDS) specialtyCounts[k.kind] = formData.get(`specialty_${k.kind}`);
  const result = await runnerAdvanceOrder({
    orderId,
    runnerId: runner.id,
    actorId: userId,
    to,
    actualBags: bagsRaw === null || bagsRaw === "" ? null : Number(bagsRaw),
    specialtyCounts,
  });
  return back(orderId, result.ok ? { notice: DONE[to] } : { error: result.message });
}

export async function releaseAction(formData: FormData): Promise<string> {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const result = await runnerReleaseOrder({ orderId, runnerId: runner.id, actorId: userId, reason });
  if (!result.ok) return back(orderId, { error: result.message });
  return "/runner/my-orders?released=1";
}

export async function noShowAction(formData: FormData): Promise<string> {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const note = String(formData.get("note") ?? "").trim() || null;
  const result = await runnerReportNoShow({ orderId, runnerId: runner.id, actorId: userId, note });
  return back(orderId, result.ok ? { notice: "Reported. The customer was emailed the fee; your share is sent to your Stripe account once they pay." } : { error: result.message });
}
