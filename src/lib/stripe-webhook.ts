import "server-only";
import { createElement } from "react";
import type Stripe from "stripe";
import CustomerBankPaymentFailed from "@/emails/customer-bank-payment-failed";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { payUrl } from "@/lib/checkout";
import { sendEmail } from "@/lib/email/send";
import { firstNameOf, invoiceNumber, orderUrl } from "@/lib/order-notifications";
import { formatCents } from "@/lib/pricing";
import { logOrderEvent, markInvoicePaid } from "@/lib/orders";
import { handlePaymentIntentEvent, isPaymentSessionEvent, recordLegacyInvoicePayment, syncPaymentSession } from "@/lib/payments";
import { getStripe } from "@/lib/stripe";
import { handleTipEvent } from "@/lib/tips";
import { applyAccountStatus } from "@/lib/stripe-connect";
import { eventAction, type StripeEventLike } from "@/lib/stripe-logic";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Handles one Stripe event. Used by the webhook route (/api/stripe/webhook, after signature checks) and, in
 * mock mode, by the /dev/stripe-* test pages, so both run exactly the same code.
 * Idempotent: Stripe may deliver an event more than once, and a repeat changes nothing.
 * Throws when the event could not be processed, so the webhook answers 500 and Stripe retries it.
 */
export async function handleStripeEvent(event: StripeEventLike): Promise<string> {
  // Tips (metadata.tip_id) first: a tip's Checkout page or charge must never be taken for an order payment or an
  // invoice. charge.refunded is only used to flag an order refunded in full after a tip.
  const tip = await handleTipEvent(event);
  if (tip) return tip;
  if (event.type === "charge.refunded") return "ignored: charge.refunded without a tip";
  // A transfer to a Linen Concierge reversed at Stripe: recorded, and taken off the yearly totals of what was sent.
  if (event.type === "transfer.reversed") {
    const { recordTransferReversal } = await import("@/lib/transfers");
    return (await recordTransferReversal((event.data?.object ?? {}) as Record<string, unknown>)) ?? "ignored: transfer.reversed of an unknown transfer";
  }
  // Card payments made through openCardCheckout (booking, balance) carry payment_id in their metadata.
  const paymentSession = isPaymentSessionEvent(event);
  if (paymentSession) return `payment ${await syncPaymentSession(paymentSession)}`;
  // payment_intent.succeeded / payment_failed for our payments (the backup for an off-session charge whose
  // answer was lost). Other PaymentIntents (old invoice Checkout) fall through and are ignored as before.
  const intent = await handlePaymentIntentEvent(event);
  if (intent) return intent;
  const action = eventAction(event);
  if (action.kind === "ignore") return `ignored: ${action.reason}`;
  if (action.kind === "account_updated") {
    const result = await applyAccountStatus(action.account);
    return result ? `runner ${result.runnerId} ${result.ready ? "ready" : "not ready"}` : `no Linen Concierge has account ${action.account.id}`;
  }
  if (action.kind === "checkout_processing") return recordBankPaymentPending(action.invoiceId, action.paymentIntentId ?? action.sessionId);
  if (action.kind === "checkout_failed") return recordBankPaymentFailed(action.invoiceId, action.paymentIntentId ?? action.sessionId);
  return recordCheckoutPayment(action.sessionId, action.invoiceId, action.paymentIntentId, action.amountTotal);
}

/**
 * A customer paid by US bank account (ACH): Stripe confirms it a few business days later. Until then the invoice
 * stays unpaid but is marked as waiting for the bank, which hides the Pay button so they cannot pay twice.
 */
async function recordBankPaymentPending(invoiceId: string, reference: string): Promise<string> {
  const supabase = createServiceClient();
  const { data: invoice } = await supabase
    .from("invoices")
    .update({ bank_payment_pending_since: new Date().toISOString() })
    .eq("id", invoiceId)
    .eq("status", "unpaid")
    .is("bank_payment_pending_since", null)
    .select("order_id")
    .maybeSingle();
  if (!invoice) return "invoice not waiting (already paid, waived or already marked)";
  await logOrderEvent({ orderId: invoice.order_id, eventType: "note", note: `Customer paid by bank account through Stripe (${reference}); waiting for the bank to clear it.` });
  return "bank payment processing";
}

/** The bank (ACH) payment failed: clear the waiting mark so the Pay button shows again, and email the customer. */
async function recordBankPaymentFailed(invoiceId: string, reference: string): Promise<string> {
  const supabase = createServiceClient();
  const { data: invoice } = await supabase
    .from("invoices")
    // Also drop the used Checkout session so the Pay button starts a fresh one.
    .update({
      bank_payment_pending_since: null,
      bank_payment_failed_at: new Date().toISOString(),
      bank_payment_failure: reference,
      stripe_checkout_session_id: null,
      stripe_checkout_url: null,
      stripe_checkout_expires_at: null,
    })
    .eq("id", invoiceId)
    .eq("status", "unpaid")
    .select("order_id, amount_cents")
    .maybeSingle();
  if (!invoice) return "invoice is not unpaid";
  await logOrderEvent({ orderId: invoice.order_id, eventType: "note", note: `Bank payment failed (${reference}). The customer was emailed to pay again.` });
  const { data: order } = await supabase.from("orders").select("id, name, email, language").eq("id", invoice.order_id).single();
  if (order?.email) {
    // Sent in the language the order was booked in.
    const locale = toLocale(order.language);
    const t = translator(locale, "email");
    await sendEmail({
      to: order.email,
      subject: t("subjBankFailed", { invoice: invoiceNumber(order.id) }),
      template: "customer-bank-payment-failed",
      relatedOrderId: order.id,
      react: createElement(CustomerBankPaymentFailed, {
        firstName: firstNameOf(order.name, t("there")),
        orderUrl: orderUrl(order.id),
        payUrl: payUrl(order.id),
        invoiceNumber: invoiceNumber(order.id),
        totalFormatted: formatCents(invoice.amount_cents),
        locale,
      }),
    });
  }
  return "bank payment failed";
}

/** The charge behind a paid Checkout session (needed as source_transaction for the Linen Concierge transfer). */
async function chargeForSession(sessionId: string): Promise<{ paymentIntentId: string | null; chargeId: string | null; session: Stripe.Checkout.Session }> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  const pi = session.payment_intent;
  if (!pi) return { paymentIntentId: null, chargeId: null, session };
  if (typeof pi === "string") return { paymentIntentId: pi, chargeId: null, session };
  const charge = pi.latest_charge;
  return { paymentIntentId: pi.id, chargeId: typeof charge === "string" ? charge : charge?.id ?? null, session };
}

/**
 * Marks the invoice paid by Stripe (the order moves to completed if it is delivered) and stores the payment
 * intent and charge ids. markInvoicePaid then sends the Linen Concierge's share when the order is delivered.
 */
async function recordCheckoutPayment(sessionId: string, invoiceId: string, paymentIntentIdFromEvent: string | null, amountTotal: number | null): Promise<string> {
  const supabase = createServiceClient();
  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
  if (!invoice) return `no invoice ${invoiceId}`;

  const { paymentIntentId, chargeId } = await chargeForSession(sessionId);
  const pi = paymentIntentId ?? paymentIntentIdFromEvent;

  if (invoice.status === "paid") {
    if (pi && invoice.stripe_payment_intent_id && invoice.stripe_payment_intent_id !== pi) {
      // A second payment for the same invoice (for example two browser tabs). Flag it for a refund.
      const { data: dup } = await supabase
        .from("order_events")
        .select("id")
        .eq("order_id", invoice.order_id)
        .ilike("note", `%${pi}%`)
        .limit(1);
      if (!dup?.length) {
        await logOrderEvent({
          orderId: invoice.order_id,
          eventType: "note",
          note: `Second Stripe payment received for an invoice that was already paid (${pi}). Refund it in the Stripe dashboard.`,
        });
      }
      return "duplicate payment flagged";
    }
    return "invoice already paid";
  }
  if (invoice.status === "waived") {
    await logOrderEvent({ orderId: invoice.order_id, eventType: "note", note: `Stripe payment ${pi ?? sessionId} received for a waived invoice. Refund it in the Stripe dashboard if needed.` });
    return "invoice was waived";
  }
  if (amountTotal !== null && amountTotal !== invoice.amount_cents) {
    await logOrderEvent({
      orderId: invoice.order_id,
      eventType: "note",
      note: `Stripe payment amount ${amountTotal} cents differs from the invoice amount ${invoice.amount_cents} cents.`,
    });
  }

  const result = await markInvoicePaid({
    invoiceId,
    actorId: null,
    method: "stripe",
    reference: pi ?? sessionId,
    stripe: { sessionId, paymentIntentId: pi, chargeId },
  });
  if (result.ok) await recordLegacyInvoicePayment(invoice, { sessionId, paymentIntentId: pi, chargeId });
  return result.ok ? "invoice paid" : result.message;
}

/**
 * Records a finished Checkout session (after the customer returns, as a webhook backup): paid, or a bank
 * payment that is still clearing. With expectedInvoiceId, only a session made for that invoice is accepted.
 */
export async function syncCheckoutSession(sessionId: string, expectedInvoiceId?: string): Promise<"paid" | "processing" | "none"> {
  const { session } = await chargeForSession(sessionId);
  if (session.status !== "complete") return "none";
  if (expectedInvoiceId && (session.metadata?.invoice_id ?? session.client_reference_id) !== expectedInvoiceId) return "none";
  const invoiceId = session.metadata?.invoice_id ?? session.client_reference_id;
  if (session.payment_status === "unpaid" && invoiceId) {
    // A completed, unpaid session is a bank payment still clearing, unless Stripe already reported it failed.
    const { data: inv } = await createServiceClient().from("invoices").select("bank_payment_failure").eq("id", invoiceId).maybeSingle();
    const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (inv?.bank_payment_failure && (inv.bank_payment_failure === pi || inv.bank_payment_failure === session.id)) return "none";
  }
  const action = await handleStripeEvent({ id: `sync_${sessionId}`, type: "checkout.session.completed", data: { object: session } });
  if (session.payment_status === "paid") return "paid";
  return action === "bank payment processing" || action.startsWith("invoice not waiting") ? "processing" : "none";
}
