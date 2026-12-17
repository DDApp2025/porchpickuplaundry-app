"use server";

import { revalidatePath } from "next/cache";
import { getT } from "@/i18n/server";
import { requireApprovedRunner } from "@/lib/auth/session";
import { notifyOrderStatus } from "@/lib/order-notifications";
import { createClient } from "@/lib/supabase/server";

/** taken: another Linen Concierge got the order first (the list does not put it back). */
export type AcceptResult = { ok: true; orderId: string } | { ok: false; message: string; taken?: boolean };

/**
 * First accept wins. claim_order runs as the signed-in Linen Concierge (auth.uid()) and only updates the order
 * while it is still pending and in the Linen Concierge's area, so two Linen Concierges can never both get it.
 * Linen Concierges who have not finished Stripe payout setup cannot accept (checked here for a clear message,
 * and enforced again inside claim_order).
 */
export async function acceptOrder(orderId: string): Promise<AcceptResult> {
  const { runner } = await requireApprovedRunner();
  const t = await getT("runner");
  if (!runner.stripe_ready) return { ok: false, message: t("stripeNotReady") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_order", { p_order_id: orderId });
  if (error) return { ok: false, message: t("acceptFailed") };
  const order = Array.isArray(data) ? data[0] : data;
  if (!order) return { ok: false, message: t("acceptTaken"), taken: true };

  await notifyOrderStatus(order, "accepted");
  revalidatePath("/concierge");
  revalidatePath("/concierge/my-orders");
  return { ok: true, orderId: order.id };
}
