import type { APIRequestContext, Page } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { service } from "./helpers";
import { bookAndPay } from "./payment-helpers";

// Shared by the tip specs (s15, s16).

export const CRON_SECRET = "e2e-cron-secret";
export const cron = (request: APIRequestContext) => request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });


export async function orderRow(orderId: string) {
  const { data } = await service().from("orders").select("*").eq("id", orderId).single();
  return data!;
}

export async function tipsOf(orderId: string) {
  const { data } = await service().from("tips").select("*").eq("order_id", orderId);
  return data ?? [];
}

export async function transfersOf(orderId: string) {
  const { data } = await service().from("transfers").select("part, amount_cents, status").eq("order_id", orderId).order("part");
  return data ?? [];
}

/** Marks a paid order delivered by the Linen Concierge (directly in the database: the tip box only needs that). */
export async function deliverInDb(orderId: string, runnerId: string, deliveredAt = new Date()) {
  const at = deliveredAt.toISOString();
  const { error } = await service()
    .from("orders")
    .update({ status: "delivered", runner_id: runnerId, accepted_at: at, picked_up_at: at, delivered_at: at, actual_bags: 2 })
    .eq("id", orderId);
  if (error) throw new Error(error.message);
}

/** A paid booking whose customer is back on the receipt page Stripe returned them to (no sign-in needed). */
export async function paidOrder(page: Page, request: APIRequestContext, prefix: string, overrides: Record<string, string> = {}) {
  const runner = await seedApprovedRunner(prefix, ["89101"]);
  const b = await bookAndPay(page, request, overrides);
  return { runner, b, receiptUrl: page.url() };
}

/** The hidden tipping access (payment id and expiring tipping code) the receipt page's tip box carries. */
export async function receiptAccess(page: Page) {
  const box = page.getByTestId("tip-box");
  return {
    payment: (await box.locator('input[name="payment"]').getAttribute("value"))!,
    k: (await box.locator('input[name="k"]').getAttribute("value"))!,
  };
}

export type Access = { payment: string; k: string };

export function postTip(request: APIRequestContext, origin: string, orderId: string, amountCents: string, access: Access) {
  return request.post(`/order/${orderId}/tip/charge`, { form: { amount_cents: amountCents, ...access }, headers: { Origin: origin }, maxRedirects: 0 });
}

/** "Pay the tip with a different card" (a form post): answers 303 to the Stripe page, or back to the tip page. */
export function postCard(request: APIRequestContext, origin: string, orderId: string, amountCents: string, access: Access) {
  return request.post(`/order/${orderId}/tip/card`, { form: { amount_cents: amountCents, ...access }, headers: { Origin: origin }, maxRedirects: 0 });
}
