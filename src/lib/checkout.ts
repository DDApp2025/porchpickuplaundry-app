import "server-only";
import { toLocale, type Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { env } from "@/lib/env";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { storedSessionUsable } from "@/lib/stripe-logic";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

type InvoiceRow = Database["public"]["Tables"]["invoices"]["Row"];

const invoiceLabel = (orderId: string) => `PPL-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/** The language Stripe Checkout shows its page in: Spanish or English, never Stripe's browser guess. */
export function stripeCheckoutLocale(locale: Locale): "es" | "en" {
  return locale === "es" ? "es" : "en";
}

/** The stable Pay link used in emails and on the order page. It opens (or makes) a Checkout session. */
export function payUrl(orderId: string) {
  return `${env.appUrl}/order/${orderId}/pay`;
}

/**
 * Creates a Stripe Checkout session for an unpaid invoice (full amount, paid to the platform account by card or
 * US bank account (ACH); a bank payment is confirmed by Stripe a few business days later)
 * and stores its id, URL and expiry on the invoice. Metadata carries order_id and invoice_id so the webhook
 * can mark the right invoice paid; the PaymentIntent gets transfer_group = order id for the Linen Concierge transfer.
 * The page opens in `locale` (the language of the person pressing Pay), or else the language stored on the order.
 */
export async function createCheckoutSession(
  invoice: Pick<InvoiceRow, "id" | "order_id" | "amount_cents">,
  locale?: Locale,
): Promise<{ id: string; url: string }> {
  const supabase = createServiceClient();
  const { data: order } = await supabase.from("orders").select("id, email, language").eq("id", invoice.order_id).single();
  if (!order) throw new Error("Order not found");
  const lang = locale ?? toLocale(order.language);
  const t = translator(lang, "order");

  const session = await getStripe().checkout.sessions.create({
    mode: "payment",
    locale: stripeCheckoutLocale(lang),
    // Card and US bank account (ACH). This filters the payment methods turned on in the Stripe Dashboard
    // (Settings, Payment methods), so both must also be on there (DEPLOYMENT.md step 2b).
    allowed_payment_method_types: ["card", "us_bank_account"],
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: invoice.amount_cents,
          product_data: { name: t("checkoutProduct", { number: invoiceLabel(order.id) }) },
        },
      },
    ],
    ...(order.email ? { customer_email: order.email } : {}),
    client_reference_id: invoice.id,
    metadata: { order_id: order.id, invoice_id: invoice.id },
    payment_intent_data: {
      transfer_group: order.id,
      description: t("checkoutDescription", { number: invoiceLabel(order.id) }),
      metadata: { order_id: order.id, invoice_id: invoice.id },
    },
    success_url: `${env.appUrl}/order/${order.id}/pay/done?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.appUrl}/order/${order.id}`,
  });
  if (!session.url) throw new Error("Stripe did not return a Checkout URL");

  await supabase
    .from("invoices")
    .update({
      stripe_checkout_session_id: session.id,
      stripe_checkout_url: session.url,
      stripe_checkout_expires_at: new Date(session.expires_at * 1000).toISOString(),
    })
    .eq("id", invoice.id)
    .eq("status", "unpaid");
  return { id: session.id, url: session.url };
}

/**
 * Makes sure an unpaid invoice has a usable Checkout session, without failing the caller: used right after the
 * invoice is created (at pickup or for a late fee). If Stripe is unreachable now, the Pay link makes one later.
 */
export async function prepareCheckout(invoice: Pick<InvoiceRow, "id" | "order_id" | "amount_cents" | "status" | "stripe_checkout_session_id" | "stripe_checkout_url" | "stripe_checkout_expires_at">) {
  if (invoice.status !== "unpaid" || !isStripeConfigured()) return;
  if (storedSessionUsable(invoice)) return;
  try {
    await createCheckoutSession(invoice);
  } catch (e) {
    console.error(`[checkout] could not create a session for invoice ${invoice.id}:`, e instanceof Error ? e.message : e);
  }
}

export type CheckoutTarget =
  | { kind: "redirect"; url: string }
  | { kind: "already_paid" }
  | { kind: "not_payable"; message: string };

/**
 * Where the Pay button should send the customer: the stored Checkout session while it is still open,
 * otherwise a fresh one (sessions expire after 24 hours). If the stored session was paid but the webhook has
 * not arrived yet, the payment is recorded now instead. `locale` is the language of the person pressing Pay:
 * messages come back in it, and a new session opens in it. A stored open session is reused even if it was made
 * in the other language, so a customer never has two open Checkout pages for one invoice (no double payment).
 */
export async function checkoutTargetForOrder(orderId: string, locale: Locale = "en"): Promise<CheckoutTarget> {
  const t = translator(locale, "order");
  const supabase = createServiceClient();
  const { data: invoice } = await supabase.from("invoices").select("*").eq("order_id", orderId).maybeSingle();
  if (!invoice) return { kind: "not_payable", message: t("nothingToPay") };
  if (invoice.status === "paid") return { kind: "already_paid" };
  if (invoice.status !== "unpaid") return { kind: "not_payable", message: t("noNeedToPay") };
  if (invoice.bank_payment_pending_since) {
    return { kind: "not_payable", message: t("bankOnItsWay") };
  }
  if (!isStripeConfigured()) return { kind: "not_payable", message: t("payUnavailable") };

  if (storedSessionUsable(invoice)) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(invoice.stripe_checkout_session_id!);
      if (session.status === "open" && session.url && session.amount_total === invoice.amount_cents) {
        return { kind: "redirect", url: session.url };
      }
      if (session.status === "complete") {
        // Paid, or a bank payment the webhook has not reported yet: record it now instead of charging twice.
        const { syncCheckoutSession } = await import("@/lib/stripe-webhook");
        const state = await syncCheckoutSession(session.id);
        if (state === "paid") return { kind: "already_paid" };
        if (state === "processing") {
          return { kind: "not_payable", message: t("bankOnItsWay") };
        }
      }
    } catch (e) {
      console.error(`[checkout] stored session ${invoice.stripe_checkout_session_id} unusable:`, e instanceof Error ? e.message : e);
    }
  }
  const created = await createCheckoutSession(invoice, locale);
  return { kind: "redirect", url: created.url };
}
