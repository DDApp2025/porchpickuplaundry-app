"use server";

import { revalidatePath } from "next/cache";
import { requireApprovedRunner } from "@/lib/auth/session";
import { notifyOrderStatus } from "@/lib/order-notifications";
import { createClient } from "@/lib/supabase/server";

export type AcceptResult = { ok: true; orderId: string } | { ok: false; message: string };

/**
 * First accept wins. claim_order runs as the signed-in Runner (auth.uid()) and only updates the order
 * while it is still pending and in the Runner's area, so two Runners can never both get it.
 */
export async function acceptOrder(orderId: string): Promise<AcceptResult> {
  await requireApprovedRunner();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_order", { p_order_id: orderId });
  if (error) return { ok: false, message: "We could not accept this order. Please try again." };
  const order = Array.isArray(data) ? data[0] : data;
  if (!order) return { ok: false, message: "Another Runner just took this one." };

  await notifyOrderStatus(order, "accepted");
  revalidatePath("/runner");
  revalidatePath("/runner/my-orders");
  return { ok: true, orderId: order.id };
}
