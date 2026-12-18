"use server";

import { createElement } from "react";
import { z } from "zod";
import { getLocale, getT } from "@/i18n/server";
import { createLoginLink, LINK_TTL_MINUTES } from "@/lib/auth/links";
import { sendEmail } from "@/lib/email/send";
import { ilikeExact } from "@/lib/ilike";
import { createServiceClient } from "@/lib/supabase/service";
import SignInLink from "@/emails/sign-in-link";

export type MyOrdersLinkState = { sent?: boolean; error?: string };

/** At most this many My order sign-in links per email address per hour. */
const MAX_LINKS_PER_HOUR = 3;

/**
 * "My order": emails a 30 minute sign-in link to the address the visitor typed, so they can see their orders.
 * The answer is the same whether or not that email has orders (nothing about a customer is revealed), and the
 * email is only sent when at least one order exists for it. At most 3 links per address per hour.
 */
export async function requestMyOrdersLink(_prev: MyOrdersLinkState, formData: FormData): Promise<MyOrdersLinkState> {
  const t = await getT("myOrders");
  const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(String(formData.get("email") ?? ""));
  if (!parsed.success) return { error: t("emailInvalid") };
  const email = parsed.data;
  // Spam bots fill the hidden field: answer as usual, send nothing.
  if (String(formData.get("_gotcha") ?? "")) return { sent: true };

  const supabase = createServiceClient();
  const pattern = ilikeExact(email);
  const { count: orders } = await supabase.from("orders").select("id", { count: "exact", head: true }).ilike("email", pattern);
  if (!orders) return { sent: true };

  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count: recent } = await supabase
    .from("login_links")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .eq("purpose", "customer")
    .eq("redirect_to", "/my-orders")
    .gte("created_at", hourAgo);
  if ((recent ?? 0) >= MAX_LINKS_PER_HOUR) return { sent: true };

  const link = await createLoginLink({ email, purpose: "customer", redirectTo: "/my-orders" });
  await sendEmail({
    to: email,
    subject: t("linkSubject"),
    template: "sign-in-link",
    react: createElement(SignInLink, { url: link.url, ttlMinutes: LINK_TTL_MINUTES.customer, area: "Customer", locale: await getLocale() }),
  });
  return { sent: true };
}
