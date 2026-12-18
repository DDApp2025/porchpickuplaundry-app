"use server";

import { createElement } from "react";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getLocale, getT } from "@/i18n/server";
import { createLoginLink, LINK_TTL_MINUTES } from "@/lib/auth/links";
import { getCurrentUser } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/send";
import { CONTACT_EMAIL } from "@/lib/contact";
import { orderViewTokenValid, withOrderToken } from "@/lib/order-access";
import { cancelOrder } from "@/lib/orders";
import { createServiceClient } from "@/lib/supabase/service";
import SignInLink from "@/emails/sign-in-link";

export type OrderLinkState = { sent?: boolean; error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Emails a 30 minute sign-in link for this order to the email address on the order (never to an
 * address typed by the visitor). At most one link per address per minute.
 */
export async function requestOrderLink(_prev: OrderLinkState, formData: FormData): Promise<OrderLinkState> {
  const t = await getT("order");
  const orderId = String(formData.get("order_id") ?? "");
  if (!UUID.test(orderId)) return { error: t("linkInvalid") };

  const supabase = createServiceClient();
  const { data: order } = await supabase.from("orders").select("id, email").eq("id", orderId).maybeSingle();
  if (!order) return { error: t("orderNotFound") };
  if (!order.email) return { error: t("noEmail", { email: CONTACT_EMAIL }) };

  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count } = await supabase
    .from("login_links")
    .select("id", { count: "exact", head: true })
    .ilike("email", order.email)
    .gte("created_at", oneMinuteAgo);
  if ((count ?? 0) > 0) return { sent: true };

  const link = await createLoginLink({ email: order.email, purpose: "customer", redirectTo: `/order/${order.id}` });
  await sendEmail({
    to: order.email,
    subject: t("linkSubject"),
    template: "sign-in-link",
    relatedOrderId: order.id,
    react: createElement(SignInLink, { url: link.url, ttlMinutes: LINK_TTL_MINUTES.customer, area: "Customer", locale: await getLocale() }),
  });
  return { sent: true };
}

export async function cancelMyOrder(formData: FormData) {
  const orderId = String(formData.get("order_id") ?? "");
  if (!UUID.test(orderId)) redirect("/");
  // The customer's own link (c) counts as the customer, whoever is signed in on the device; then the cancel is the
  // customer's, not the signed-in person's (an admin or Linen Concierge opening the customer's link).
  const c = String(formData.get("c") ?? "");
  const byLink = orderViewTokenValid(orderId, c);
  const page = (query = "") => (byLink ? withOrderToken(`/order/${orderId}${query}`, orderId) : `/order/${orderId}${query}`);
  const user = await getCurrentUser();
  if (!byLink && !user?.email) redirect(page());

  const supabase = createServiceClient();
  const { data: order } = await supabase.from("orders").select("id, email").eq("id", orderId).maybeSingle();
  const signedInOwner = Boolean(order?.email && user?.email && order.email.toLowerCase() === user.email.toLowerCase());
  if (!order || !order.email || !(byLink || signedInOwner)) redirect(page());

  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300) || null;
  const result = await cancelOrder({ orderId, actorId: signedInOwner ? user!.id : null, reason, by: "customer", locale: await getLocale() });
  revalidatePath(`/order/${orderId}`);
  const q = result.ok ? "notice=canceled" : `error=${encodeURIComponent(result.message)}`;
  redirect(page(`?${q}`));
}
