import "server-only";
import { getLocale, getT } from "@/i18n/server";
import { requireApprovedRunner } from "@/lib/auth/session";
import { runnerAdvanceOrder, runnerReleaseOrder, runnerReportNoShow, type OrderStatus } from "@/lib/orders";
import { SPECIALTY_KINDS, type SpecialtyKind } from "@/lib/pricing";

const STEPS: OrderStatus[] = ["picked_up", "washing", "out_for_delivery", "delivered"];
/** Translation key (namespace runner) of the message shown after each step. */
const DONE: Record<string, "donePickedUp" | "doneWashing" | "doneOutForDelivery" | "doneDelivered"> = {
  picked_up: "donePickedUp",
  washing: "doneWashing",
  out_for_delivery: "doneOutForDelivery",
  delivered: "doneDelivered",
};

/**
 * These actions run from plain HTML form posts to /concierge/act (see src/app/concierge/act/route.ts) and
 * return the address to send the browser to (no Next.js redirect or path revalidation).
 */
function back(orderId: string, q: { notice?: string; error?: string }): string {
  const key = q.error ? "error" : "notice";
  return `/concierge/order/${orderId}?${key}=${encodeURIComponent((q.error ?? q.notice) as string)}`;
}

export async function advanceAction(formData: FormData): Promise<string> {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const to = String(formData.get("to") ?? "") as OrderStatus;
  const t = await getT("runner");
  if (!STEPS.includes(to)) return back(orderId, { error: t("stepNotAvailable") });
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
    locale: await getLocale(),
  });
  return back(orderId, result.ok ? { notice: t(DONE[to]) } : { error: result.message });
}

export async function releaseAction(formData: FormData): Promise<string> {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const result = await runnerReleaseOrder({ orderId, runnerId: runner.id, actorId: userId, reason, locale: await getLocale() });
  if (!result.ok) return back(orderId, { error: result.message });
  return "/concierge/my-orders?released=1";
}

export async function noShowAction(formData: FormData): Promise<string> {
  const { userId, runner } = await requireApprovedRunner();
  const orderId = String(formData.get("order_id") ?? "");
  const note = String(formData.get("note") ?? "").trim() || null;
  const t = await getT("runner");
  const result = await runnerReportNoShow({ orderId, runnerId: runner.id, actorId: userId, note, locale: await getLocale() });
  return back(orderId, result.ok ? { notice: t("noShowReported") } : { error: result.message });
}
