import "server-only";
import type Stripe from "stripe";
import { logOrderEvent, markInvoicePaid } from "@/lib/orders";
import { getStripe } from "@/lib/stripe";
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
  const action = eventAction(event);
  if (action.kind === "ignore") return `ignored: ${action.reason}`;
  if (action.kind === "account_updated") {
    const result = await applyAccountStatus(action.account);
    return result ? `runner ${result.runnerId} ${result.ready ? "ready" : "not ready"}` : `no Runner has account ${action.account.id}`;
  }
  return recordCheckoutPayment(action.sessionId, action.invoiceId, action.paymentIntentId, action.amountTotal);
}

/** The charge behind a paid Checkout session (needed as source_transaction for the Runner transfer). */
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
 * intent and charge ids. markInvoicePaid then sends the Runner's share when the order is delivered.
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
  return result.ok ? "invoice paid" : result.message;
}

/**
 * Records a Checkout session's payment if Stripe says it is paid (after the customer returns, as a webhook
 * backup). With expectedInvoiceId, only a session made for that invoice is accepted.
 */
export async function syncCheckoutSession(sessionId: string, expectedInvoiceId?: string): Promise<boolean> {
  const { session } = await chargeForSession(sessionId);
  if (session.payment_status !== "paid") return false;
  if (expectedInvoiceId && (session.metadata?.invoice_id ?? session.client_reference_id) !== expectedInvoiceId) return false;
  await handleStripeEvent({ id: `sync_${sessionId}`, type: "checkout.session.completed", data: { object: session } });
  return true;
}
