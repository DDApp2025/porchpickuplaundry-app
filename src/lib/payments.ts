import "server-only";
import { customerOrderUrl } from "@/lib/order-access";
import { createHmac, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { toLocale, type Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { env } from "@/lib/env";
import { logOrderEvent, markInvoicePaid, type OrderRow } from "@/lib/orders";
import { orderRushPct, priceOrder } from "@/lib/pricing";
import { getSettings, type AppSettings } from "@/lib/settings";
import { getStripe, isDefiniteStripeRefusal, isStripeConfigured } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

// Upfront card payments (docs/UPFRONT_PAYMENTS.md). Every card charge of an order is a row in payments:
//   booking       the 2-bag minimum (plus Rush), charged at booking through Stripe Checkout; the card is saved
//   pickup_extra  the difference charged to the saved card at pickup (off-session)
//   balance       an unpaid balance paid through the Pay link (Checkout; the new card is saved)
// Refunds are recorded on the payment they came from (refunded_cents).

export type PaymentRow = Database["public"]["Tables"]["payments"]["Row"];
export type PaymentKind = "booking" | "pickup_extra" | "balance";

/** What a payment still holds after refunds (0 unless it succeeded). */
export function paymentNet(p: Pick<PaymentRow, "status" | "amount_cents" | "refunded_cents">): number {
  return p.status === "succeeded" ? p.amount_cents - p.refunded_cents : 0;
}

/** Net paid across payments: succeeded charges minus refunds. */
export function netPaid(payments: Pick<PaymentRow, "status" | "amount_cents" | "refunded_cents">[]): number {
  return payments.reduce((sum, p) => sum + paymentNet(p), 0);
}

export async function loadPayments(orderId: string): Promise<PaymentRow[]> {
  const { data } = await createServiceClient().from("payments").select("*").eq("order_id", orderId).order("created_at");
  return data ?? [];
}

export async function netPaidCents(orderId: string): Promise<number> {
  return netPaid(await loadPayments(orderId));
}

/**
 * The charge at booking: the 2-bag minimum at the booked per-bag price, plus Rush at the booked Rush percent
 * (rounded to the nearest cent). Pass the order, or nothing for a new booking at today's settings.
 */
export function bookingChargeCents(
  settings: Pick<AppSettings, "min_bags" | "per_bag_cents" | "platform_fee_pct" | "rush_pct">,
  rush: boolean,
  order?: { per_bag_cents: number; rush_pct?: number | null },
) {
  return priceOrder({
    bags: settings.min_bags,
    perBagCents: order?.per_bag_cents ?? settings.per_bag_cents,
    minBags: settings.min_bags,
    platformFeePct: settings.platform_fee_pct,
    rush,
    rushPct: order ? orderRushPct(order) : settings.rush_pct,
  }).totalCents;
}

const orderLabel = (orderId: string) => `PPL-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/** The language Stripe Checkout shows its page in: Spanish or English, never Stripe's browser guess. */
export function stripeCheckoutLocale(locale: Locale): "es" | "en" {
  return locale === "es" ? "es" : "en";
}

// ---------------------------------------------------------------------------
// Receipt links
// ---------------------------------------------------------------------------

/**
 * A token that lets whoever holds a receipt link (the customer, from the receipt email or the order page) open
 * that one receipt without signing in. HMAC of the payment id with a server-only secret.
 */
export function receiptToken(paymentId: string): string {
  return createHmac("sha256", env.supabaseServiceRoleKey).update(`receipt:${paymentId}`).digest("hex").slice(0, 32);
}

export function receiptTokenValid(paymentId: string, token: string | null | undefined): boolean {
  if (!token || token.length !== 32) return false;
  const a = Buffer.from(receiptToken(paymentId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The receipt page of one payment. */
export function receiptPageUrl(orderId: string, paymentId: string) {
  return `${env.appUrl}/order/${orderId}/receipt?payment=${paymentId}&t=${receiptToken(paymentId)}`;
}

/** The PDF of one payment's receipt (the Download receipt button). */
export function receiptPdfUrl(orderId: string, paymentId: string) {
  return `${env.appUrl}/order/${orderId}/receipt/pdf?payment=${paymentId}&t=${receiptToken(paymentId)}`;
}

// ---------------------------------------------------------------------------
// Stripe Customer and Checkout
// ---------------------------------------------------------------------------

/** The order's Stripe Customer (the saved card belongs to it), created on first use. */
export async function ensureStripeCustomer(order: Pick<OrderRow, "id" | "email" | "name" | "phone" | "stripe_customer_id">): Promise<string> {
  if (order.stripe_customer_id) return order.stripe_customer_id;
  const customer = await getStripe().customers.create(
    {
      ...(order.email ? { email: order.email } : {}),
      name: order.name,
      ...(order.phone ? { phone: order.phone } : {}),
      metadata: { order_id: order.id },
    },
    { idempotencyKey: `customer-${order.id}` },
  );
  const supabase = createServiceClient();
  await supabase.from("orders").update({ stripe_customer_id: customer.id }).eq("id", order.id).is("stripe_customer_id", null);
  const { data } = await supabase.from("orders").select("stripe_customer_id").eq("id", order.id).single();
  return data?.stripe_customer_id ?? customer.id;
}

export type CheckoutResult =
  | { kind: "redirect"; url: string }
  | { kind: "already_paid"; paymentId: string }
  /** A booking whose 24 hours to pay are (nearly) over: no payment page is opened. */
  | { kind: "expired" };

/** Stripe's shortest Checkout session: a booking with less time left than this cannot get a new payment page. */
const MIN_SESSION_MS = 31 * 60_000;

/**
 * Opens Stripe Checkout for a card payment of `amountCents` (card only). The card is saved to the order's
 * Stripe Customer (setup_future_usage off_session) so a later difference can be charged automatically.
 * A still-open session for the same kind and amount is reused, so a customer never has two open payment pages
 * for one charge; a pending payment whose session was paid (webhook not here yet) is recorded instead.
 * Any other open payment page of the order is closed first (expireOpenSessions), so nobody can pay twice.
 * A booking is paid at most once (a paid one is confirmed instead), and its payment page closes when its
 * 24 hours to pay are over (expires_at), when the cron cancels it.
 * Success lands on the receipt page; leaving Checkout goes to `cancelUrl`.
 */
export async function openCardCheckout(order: OrderRow, kind: "booking" | "balance", amountCents: number, locale: Locale): Promise<CheckoutResult> {
  const supabase = createServiceClient();
  const stripe = getStripe();
  if (kind === "booking") {
    const { data: paid } = await supabase.from("payments").select("id").eq("order_id", order.id).eq("kind", "booking").eq("status", "succeeded").limit(1);
    if (paid?.length) {
      // Paid, but the order may not have been confirmed (an error part way): finish it now.
      await recordSucceeded(paid[0].id, { paymentIntentId: null, chargeId: null });
      return { kind: "already_paid", paymentId: paid[0].id };
    }
  }
  const deadline = new Date(order.created_at).getTime() + UNPAID_BOOKING_HOURS * 3600_000;
  const { data: pending } = await supabase
    .from("payments")
    .select("*")
    .eq("order_id", order.id)
    .eq("kind", kind)
    .eq("status", "pending")
    .not("stripe_checkout_session_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(3);
  for (const p of pending ?? []) {
    try {
      const session = await stripe.checkout.sessions.retrieve(p.stripe_checkout_session_id!);
      if (session.status === "complete") {
        const state = await syncPaymentSession(session.id);
        if (state === "paid") return { kind: "already_paid", paymentId: p.id };
      }
      const minutesLeft = (session.expires_at * 1000 - Date.now()) / 60_000;
      // A booking's page must also close by the booking's deadline (pages opened before that cap are replaced).
      const withinDeadline = kind !== "booking" || session.expires_at * 1000 <= deadline + 60_000;
      if (session.status === "open" && session.url && p.amount_cents === amountCents && minutesLeft > 10 && withinDeadline) {
        return { kind: "redirect", url: session.url };
      }
    } catch (e) {
      console.error(`[payments] stored session ${p.stripe_checkout_session_id} unusable:`, e instanceof Error ? e.message : e);
    }
  }

  // Close every other open payment page first; one of them may turn out to be paid already.
  const alreadyPaid = await expireOpenSessions(order.id);
  if (alreadyPaid) return { kind: "already_paid", paymentId: alreadyPaid };
  if (kind === "booking" && deadline - Date.now() < MIN_SESSION_MS) return { kind: "expired" };

  const customer = await ensureStripeCustomer(order);
  const { data: payment, error } = await supabase
    .from("payments")
    .insert({ order_id: order.id, kind, amount_cents: amountCents, status: "pending" })
    .select("*")
    .single();
  if (error || !payment) throw new Error(`Could not record the payment: ${error?.message ?? "unknown error"}`);

  const t = translator(locale, "order");
  const name = kind === "booking" ? t("checkoutBookingProduct", { number: orderLabel(order.id) }) : t("checkoutProduct", { number: orderLabel(order.id) });
  // channel: the advertising tag the order was booked with (LAUNCH_PLAN.md section 13 B), so Stripe shows it too.
  const metadata = { order_id: order.id, payment_id: payment.id, kind, channel: order.channel };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    locale: stripeCheckoutLocale(locale),
    // Card only (Robert, 2026-12-17).
    allowed_payment_method_types: ["card"],
    customer,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amountCents, product_data: { name } } }],
    client_reference_id: payment.id,
    metadata,
    payment_intent_data: {
      transfer_group: order.id,
      // Saves the card so the difference at pickup can be charged without the customer.
      setup_future_usage: "off_session",
      description: name,
      metadata,
    },
    // A booking's page closes when its 24 hours to pay are over (Stripe allows 30 minutes to 24 hours from now).
    ...(kind === "booking" ? { expires_at: Math.floor(Math.min(deadline, Date.now() + 24 * 3600_000 - 60_000) / 1000) } : {}),
    success_url: `${env.appUrl}/order/${order.id}/receipt?session_id={CHECKOUT_SESSION_ID}`,
    // Back from Checkout without paying: the customer's own pages, with their access (c). A Checkout session for an
    // order is only made from the order's own links (its random id), which only the customer receives.
    cancel_url: customerOrderUrl(order.id, kind === "booking" ? "/checkout-canceled" : ""),
  });
  if (!session.url) throw new Error("Stripe did not return a Checkout URL");
  await supabase.from("payments").update({ stripe_checkout_session_id: session.id }).eq("id", payment.id);
  return { kind: "redirect", url: session.url };
}

// ---------------------------------------------------------------------------
// Recording payments
// ---------------------------------------------------------------------------

/** Card brand, last four and Stripe's receipt link, read from the charge. Missing details stay null. */
export async function chargeDetails(chargeId: string | null) {
  if (!chargeId) return { card_brand: null, card_last4: null, receipt_url: null };
  try {
    const charge = await getStripe().charges.retrieve(chargeId);
    const card = charge.payment_method_details?.card;
    return { card_brand: card?.brand ?? null, card_last4: card?.last4 ?? null, receipt_url: charge.receipt_url ?? null };
  } catch (e) {
    console.error(`[payments] charge ${chargeId}:`, e instanceof Error ? e.message : e);
    return { card_brand: null, card_last4: null, receipt_url: null };
  }
}

/**
 * Marks a payment succeeded and does what follows: the saved card is kept on the order, a paid booking is
 * confirmed, the invoice is settled, anything paid above what is owed is refunded, and the receipt is emailed.
 * Re-entrant: the status update is conditional (first caller logs it), and every later step is safe to repeat,
 * so a second call (the webhook after the receipt page, or a retry after an error part way) finishes the work.
 * A payment that lands on a canceled order is refunded (above any fee kept) and the customer gets the
 * cancellation notice instead of a receipt.
 */
async function recordSucceeded(
  paymentId: string,
  stripe: { sessionId?: string | null; paymentIntentId: string | null; chargeId: string | null; paymentMethodId?: string | null; customerId?: string | null },
): Promise<void> {
  const supabase = createServiceClient();
  const details = await chargeDetails(stripe.chargeId);
  const { data: updated, error: updateError } = await supabase
    .from("payments")
    .update({
      status: "succeeded",
      paid_at: new Date().toISOString(),
      stripe_payment_intent_id: stripe.paymentIntentId,
      stripe_charge_id: stripe.chargeId,
      failure_message: null,
      ...(stripe.sessionId ? { stripe_checkout_session_id: stripe.sessionId } : {}),
      ...details,
    })
    .eq("id", paymentId)
    .neq("status", "succeeded")
    .select("*")
    .maybeSingle();
  // A write that failed must not pass for "already recorded": throw, so the webhook answers 500 and Stripe retries.
  if (updateError) throw new Error(`Could not record payment ${paymentId}: ${updateError.message}`);
  let payment = updated;
  if (!payment) {
    // Already recorded: finish whatever a first call may not have done.
    const { data } = await supabase.from("payments").select("*").eq("id", paymentId).eq("status", "succeeded").maybeSingle();
    if (!data) return;
    payment = data;
  }

  // The card the customer paid with is the one charged at pickup and on retries. Saved whenever a caller knows it,
  // not only on the first call: Stripe often sends payment_intent.succeeded (which also carries it) before
  // checkout.session.completed, and a balance paid with a new card replaces a declined one.
  if (stripe.paymentMethodId) {
    await supabase
      .from("orders")
      .update({ stripe_payment_method_id: stripe.paymentMethodId, ...(stripe.customerId ? { stripe_customer_id: stripe.customerId } : {}) })
      .eq("id", payment.order_id);
  }
  if (updated) {
    const card = details.card_last4 ? ` (card ending ${details.card_last4})` : "";
    await logOrderEvent({
      orderId: payment.order_id,
      eventType: "note",
      note: `Card payment of $${(payment.amount_cents / 100).toFixed(2)} received${card}, ${payment.kind.replace("_", " ")} (${stripe.paymentIntentId ?? stripe.sessionId ?? payment.id})`,
    });
  }

  if (payment.kind === "booking") {
    const { confirmPaidBooking } = await import("@/lib/bookings");
    await confirmPaidBooking(payment.order_id);
  }
  const notifications = await import("@/lib/payment-notifications");
  // Paid after the order was canceled (for example a payment page that went through as it was closed, or an
  // unclear pickup charge that resolved after an admin cancel): this payment goes straight back, with the
  // cancellation notice. Only this payment: what the cancel itself kept (a fee, or what an admin chose to keep
  // after pickup) stays as it was decided.
  const { data: order } = await supabase.from("orders").select("*").eq("id", payment.order_id).single();
  if (order && (order.status === "canceled" || order.status === "no_show")) {
    const refunded = await refundPayment(payment, "paid_after_cancel", null);
    if (refunded > 0) {
      const fee = order.late_cancel_fee_cents;
      await notifications.notifyCanceledRefund(order, order.status === "no_show" ? "no_show" : fee > 0 ? "late_cancel" : "free", refunded, fee);
    }
    return;
  }
  await settleInvoice(payment.order_id);
  const overpaid = await refundOverpayment(payment.order_id);
  if (overpaid.refunded > 0 && order) await notifications.notifyOverpaymentRefund(order, overpaid.refunded, overpaid.owed);
  await notifications.sendPaymentReceipt(payment.id);
}

/**
 * What the order owes now: its invoice (after pickup), or the charge at booking before that. Null when nothing
 * can be said (no invoice after pickup, a waived invoice, or a canceled order, handled by its own rules).
 */
async function owedCents(order: OrderRow): Promise<number | null> {
  const { data: invoice } = await createServiceClient().from("invoices").select("status, amount_cents").eq("order_id", order.id).maybeSingle();
  if (invoice) return invoice.status === "waived" ? null : invoice.amount_cents;
  if (["awaiting_payment", "pending", "waiting_for_runners", "pending_out_of_area", "accepted"].includes(order.status)) {
    // The amount actually charged at booking (settings may have changed since), else what it would be now.
    const { data: booking } = await createServiceClient()
      .from("payments")
      .select("amount_cents")
      .eq("order_id", order.id)
      .eq("kind", "booking")
      .eq("status", "succeeded")
      .order("created_at")
      .limit(1);
    return booking?.[0]?.amount_cents ?? bookingChargeCents(await getSettings(), order.rush, order);
  }
  return null;
}

/**
 * Refunds what was paid above what the order owes (for example the Pay link and the daily card retry both went
 * through, or two booking payment pages were paid). Newest payment first; idempotent (see refundAbove).
 * Returns the cents refunded now and what the order owes.
 */
export async function refundOverpayment(orderId: string): Promise<{ refunded: number; owed: number }> {
  const { data: order } = await createServiceClient().from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order || order.status === "canceled" || order.status === "no_show") return { refunded: 0, owed: 0 };
  const owed = await owedCents(order);
  if (owed === null || (await netPaidCents(orderId)) <= owed) return { refunded: 0, owed: owed ?? 0 };
  return { refunded: await refundAbove(orderId, owed, "overpaid", null), owed };
}

/**
 * Closes the order's open Checkout pages (pending payments with a session) so nobody can pay twice: before the
 * daily card retry, before a new payment page, and before an unpaid booking is canceled. A session that turns out
 * to be paid already is recorded instead. Returns the id of a payment found paid, or null.
 */
export async function expireOpenSessions(orderId: string): Promise<string | null> {
  const supabase = createServiceClient();
  const stripe = getStripe();
  const { data: pending } = await supabase.from("payments").select("id, stripe_checkout_session_id").eq("order_id", orderId).eq("status", "pending").not("stripe_checkout_session_id", "is", null);
  let paid: string | null = null;
  for (const p of pending ?? []) {
    const sessionId = p.stripe_checkout_session_id!;
    try {
      let session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.status === "open") {
        try {
          session = await stripe.checkout.sessions.expire(sessionId);
        } catch {
          // Paid in the meantime (Stripe refuses to expire a complete session): read it again.
          session = await stripe.checkout.sessions.retrieve(sessionId);
        }
      }
      if (session.status === "complete") {
        if ((await syncPaymentSession(sessionId)) === "paid") paid = p.id;
      } else {
        await supabase.from("payments").update({ status: "failed", failure_message: "Payment page closed" }).eq("id", p.id).eq("status", "pending");
      }
    } catch (e) {
      // Unknown at Stripe (for example the test fake after a restart): nothing can be paid on it.
      console.error(`[payments] session ${sessionId}:`, e instanceof Error ? e.message : e);
      if (isDefiniteStripeRefusal(e)) await supabase.from("payments").update({ status: "failed", failure_message: "Payment page unknown at Stripe" }).eq("id", p.id).eq("status", "pending");
    }
  }
  return paid;
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const idOf = (v: unknown) => str(v) ?? (v && typeof v === "object" ? str((v as { id?: unknown }).id) : null);

/**
 * Records a Checkout session made by openCardCheckout (metadata payment_id). Used by the webhook and by the
 * receipt page (the customer may arrive before the webhook). Returns "paid" once the payment is recorded.
 */
export async function syncPaymentSession(sessionId: string): Promise<"paid" | "open" | "none"> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  const supabase = createServiceClient();
  let paymentId = str(session.metadata?.payment_id);
  if (!paymentId) {
    const { data } = await supabase.from("payments").select("id").eq("stripe_checkout_session_id", sessionId).maybeSingle();
    paymentId = data?.id ?? null;
  }
  if (!paymentId) return "none";
  if (session.payment_status !== "paid") return session.status === "open" ? "open" : "none";
  const pi = session.payment_intent;
  const piObj = pi && typeof pi === "object" ? (pi as { id: string; latest_charge?: unknown; payment_method?: unknown; customer?: unknown }) : null;
  await recordSucceeded(paymentId, {
    sessionId,
    paymentIntentId: idOf(pi),
    chargeId: piObj ? idOf(piObj.latest_charge) : null,
    paymentMethodId: piObj ? idOf(piObj.payment_method) : null,
    customerId: idOf(session.customer) ?? (piObj ? idOf(piObj.customer) : null),
  });
  return "paid";
}

/** True for a Checkout session event that belongs to a payments row (made by openCardCheckout). */
export function isPaymentSessionEvent(event: { type: string; data?: { object?: unknown } }): string | null {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return null;
  const s = (event.data?.object ?? {}) as { id?: unknown; metadata?: Record<string, unknown> | null };
  return str(s.metadata?.payment_id) ? str(s.id) : null;
}

/**
 * Settles the order's invoice from its payments: when what was paid (net of refunds) covers the invoice, it is
 * marked paid through Stripe, which completes a delivered order and sends the Linen Concierge's share.
 */
export async function settleInvoice(orderId: string): Promise<boolean> {
  const supabase = createServiceClient();
  const { data: invoice } = await supabase.from("invoices").select("id, status, amount_cents").eq("order_id", orderId).maybeSingle();
  if (!invoice || invoice.status !== "unpaid") return invoice?.status === "paid";
  const payments = await loadPayments(orderId);
  if (netPaid(payments) < invoice.amount_cents) return false;
  const last = [...payments].reverse().find((p) => p.status === "succeeded");
  const result = await markInvoicePaid({
    invoiceId: invoice.id,
    actorId: null,
    method: "stripe",
    reference: last?.stripe_payment_intent_id ?? last?.id ?? null,
    // No session id on the invoice: the session belongs to the payment (the invoice session index stays legacy only).
    stripe: last ? { sessionId: null, paymentIntentId: last.stripe_payment_intent_id, chargeId: last.stripe_charge_id } : undefined,
  });
  return result.ok;
}

/**
 * An invoice paid through its own Stripe Checkout (an order booked before upfront payments, or a fee on one):
 * records the charge as a payment too, so it gets the same receipt page, PDF and receipt email as every other
 * charge. Safe to repeat: the unique session index keeps one row.
 */
export async function recordLegacyInvoicePayment(
  invoice: { order_id: string; amount_cents: number },
  stripe: { sessionId: string; paymentIntentId: string | null; chargeId: string | null },
): Promise<void> {
  const supabase = createServiceClient();
  const details = await chargeDetails(stripe.chargeId);
  const { data: payment, error } = await supabase
    .from("payments")
    .insert({
      order_id: invoice.order_id,
      kind: "balance",
      amount_cents: invoice.amount_cents,
      status: "succeeded",
      paid_at: new Date().toISOString(),
      stripe_checkout_session_id: stripe.sessionId,
      stripe_payment_intent_id: stripe.paymentIntentId,
      stripe_charge_id: stripe.chargeId,
      ...details,
    })
    .select("id")
    .maybeSingle();
  if (error || !payment) {
    if (error && error.code !== "23505") console.error(`[payments] legacy invoice payment for order ${invoice.order_id}:`, error.message);
    return;
  }
  const { sendPaymentReceipt } = await import("@/lib/payment-notifications");
  await sendPaymentReceipt(payment.id);
}

export type ExtraChargeOutcome =
  | { status: "none" }
  | { status: "charged"; amountCents: number; paymentId: string }
  /**
   * alreadyHandled: the payment was no longer pending (for example the payment_intent.payment_failed webhook
   * recorded the decline and emailed the customer first), so the caller must not email again.
   */
  | { status: "failed"; amountCents: number; message: string; alreadyHandled?: boolean }
  /** Stripe's answer was lost (network): the charge is looked up later (reconcilePendingCharges), never made again. */
  | { status: "unclear"; amountCents: number };

/** Stripe idempotency key of an off-session charge: the order, the try, and the amount (a new amount is a new charge). */
export function extraChargeKey(orderId: string, amountCents: number, retry = 0): string {
  return retry > 0 ? `pickup-extra-${orderId}-retry-${retry}-${amountCents}` : `pickup-extra-${orderId}-${amountCents}`;
}

/**
 * At pickup: charges the saved card for what the final total is above what was paid. Off-session and
 * confirmed at once, so the Linen Concierge sees the result before leaving. A decline (or a card that needs the
 * customer) is recorded as failed; the caller emails the customer the Pay link. An unclear outcome stays pending.
 */
export async function chargeExtraAtPickup(order: OrderRow): Promise<ExtraChargeOutcome> {
  const payments = await loadPayments(order.id);
  const extra = order.total_cents - netPaid(payments);
  if (extra <= 0) return { status: "none" };
  // The pickup attempt starts the retry clock (retryDeclinedExtraCharges).
  await createServiceClient().from("orders").update({ extra_charge_last_attempt_at: new Date().toISOString(), extra_charge_retries: 0 }).eq("id", order.id);
  const outcome = await chargeSavedCard(order, extra, extraChargeKey(order.id, extra), "at pickup");
  // Charged: nothing to retry, so the order leaves the retry list (retryDeclinedExtraCharges).
  if (outcome.status === "charged") await stopCardRetries(order.id);
  return outcome;
}

/**
 * Charges the order's saved card off-session for `extra` cents (a pickup_extra payment), once per idempotency key.
 * Only a definite refusal (a card error, or a request Stripe refused) marks the payment failed. A lost answer
 * keeps it pending for reconcilePendingCharges, which looks the PaymentIntent up by metadata.payment_id. An
 * error after the charge succeeded (recording, emails) never turns it into a failure.
 */
async function chargeSavedCard(order: OrderRow, extra: number, idempotencyKey: string, when: string): Promise<ExtraChargeOutcome> {
  const supabase = createServiceClient();

  const { data: payment, error } = await supabase
    .from("payments")
    .insert({ order_id: order.id, kind: "pickup_extra", amount_cents: extra, status: "pending" })
    .select("*")
    .single();
  if (error || !payment) return { status: "failed", amountCents: extra, message: error?.message ?? "Could not record the charge." };

  const fail = async (message: string): Promise<ExtraChargeOutcome> => {
    // Only a pending payment can fail: a payment recorded as succeeded meanwhile stays succeeded, and one the
    // webhook already marked failed (and emailed about) is reported as handled.
    const { data: changed } = await supabase.from("payments").update({ status: "failed", failure_message: message.slice(0, 500) }).eq("id", payment.id).eq("status", "pending").select("id").maybeSingle();
    if (!changed) return { status: "failed", amountCents: extra, message, alreadyHandled: true };
    await logOrderEvent({ orderId: order.id, eventType: "note", note: `Extra charge of $${(extra / 100).toFixed(2)} ${when} failed: ${message}`.slice(0, 2000) });
    return { status: "failed", amountCents: extra, message };
  };

  if (!isStripeConfigured()) return fail("Stripe is not configured on this server.");
  if (!order.stripe_customer_id || !order.stripe_payment_method_id) return fail("No saved card on this order.");
  const t = translator(toLocale(order.language), "order");
  const metadata = { order_id: order.id, payment_id: payment.id, kind: "pickup_extra" };
  let pi: Awaited<ReturnType<ReturnType<typeof getStripe>["paymentIntents"]["create"]>>;
  try {
    pi = await getStripe().paymentIntents.create(
      {
        amount: extra,
        currency: "usd",
        customer: order.stripe_customer_id,
        payment_method: order.stripe_payment_method_id,
        off_session: true,
        confirm: true,
        transfer_group: order.id,
        description: t("checkoutExtraProduct", { number: orderLabel(order.id) }),
        metadata,
      },
      { idempotencyKey },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (isDefiniteStripeRefusal(e)) return fail(message);
    await supabase.from("payments").update({ failure_message: `Outcome unclear, checking with Stripe: ${message}`.slice(0, 500) }).eq("id", payment.id).eq("status", "pending");
    await logOrderEvent({ orderId: order.id, eventType: "note", note: `Extra charge of $${(extra / 100).toFixed(2)} ${when}: no answer from Stripe (${message}). It is checked automatically.`.slice(0, 2000) });
    return { status: "unclear", amountCents: extra };
  }
  return settleIntent(payment.id, extra, pi, fail);
}

type IntentLike = { id: string; status: string; latest_charge?: unknown; last_payment_error?: { message?: string } | null };

/** Records what a PaymentIntent of a pickup_extra payment says: succeeded, refused, or still in progress. */
async function settleIntent(paymentId: string, amountCents: number, pi: IntentLike, fail: (message: string) => Promise<ExtraChargeOutcome>): Promise<ExtraChargeOutcome> {
  if (pi.status === "succeeded") {
    await createServiceClient().from("payments").update({ stripe_payment_intent_id: pi.id }).eq("id", paymentId);
    try {
      await recordSucceeded(paymentId, { paymentIntentId: pi.id, chargeId: idOf(pi.latest_charge) });
    } catch (e) {
      // The card was charged; finishing the follow-up again is safe (recordSucceeded is re-entrant).
      console.error(`[payments] after charging payment ${paymentId}:`, e instanceof Error ? e.message : e);
    }
    return { status: "charged", amountCents, paymentId };
  }
  if (pi.status === "requires_payment_method" || pi.status === "requires_action" || pi.status === "canceled") {
    return fail(pi.last_payment_error?.message ?? `Payment status ${pi.status}`);
  }
  return { status: "unclear", amountCents };
}

/**
 * Looks up off-session charges whose outcome was unclear (pending pickup_extra payments older than a minute) at
 * Stripe, by the payment id in the PaymentIntent's metadata, and records them: succeeded (receipt), refused
 * (the customer is emailed as for a decline), or, when Stripe never got the request (no PaymentIntent after
 * 10 minutes), failed so the daily retry can try again. Run by the cron before the card retries.
 */
export async function reconcilePendingCharges(now = new Date()): Promise<{ paymentId: string; status: string }[]> {
  const supabase = createServiceClient();
  const { data: rows } = await supabase
    .from("payments")
    .select("*")
    .eq("kind", "pickup_extra")
    .eq("status", "pending")
    .is("stripe_checkout_session_id", null)
    .lte("created_at", new Date(now.getTime() - 60_000).toISOString())
    .limit(50);
  const out: { paymentId: string; status: string }[] = [];
  for (const p of rows ?? []) {
    const { data: order } = await supabase.from("orders").select("*").eq("id", p.order_id).single();
    if (!order?.stripe_customer_id) continue;
    const fail = async (message: string): Promise<ExtraChargeOutcome> => {
      const { data: failed } = await supabase.from("payments").update({ status: "failed", failure_message: message.slice(0, 500) }).eq("id", p.id).eq("status", "pending").select("id").maybeSingle();
      if (!failed) return { status: "failed", amountCents: p.amount_cents, message, alreadyHandled: true };
      await logOrderEvent({ orderId: p.order_id, eventType: "note", note: `Extra charge of $${(p.amount_cents / 100).toFixed(2)} failed: ${message}`.slice(0, 2000) });
      return { status: "failed", amountCents: p.amount_cents, message };
    };
    try {
      const { data: intents } = await getStripe().paymentIntents.list({ customer: order.stripe_customer_id, limit: 100 });
      const pi = intents.find((i) => i.metadata?.payment_id === p.id);
      if (!pi) {
        if (new Date(p.created_at).getTime() < now.getTime() - 10 * 60_000) {
          await fail("The charge never reached Stripe.");
          out.push({ paymentId: p.id, status: "never_charged" });
        }
        continue;
      }
      const result = await settleIntent(p.id, p.amount_cents, pi as IntentLike, fail);
      if (result.status === "failed" && !result.alreadyHandled) await notifyDeclinedAgain(order, p.amount_cents);
      out.push({ paymentId: p.id, status: result.status });
    } catch (e) {
      console.error(`[payments] reconcile ${p.id}:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}

/** The customer's saved card was refused: the update-card email, with how many daily retries remain. */
async function notifyDeclinedAgain(order: OrderRow, dueCents: number) {
  const supabase = createServiceClient();
  const { notifyCardDeclined } = await import("@/lib/payment-notifications");
  const { data: runner } = order.runner_id ? await supabase.from("runners").select("name").eq("id", order.runner_id).maybeSingle() : { data: null };
  await notifyCardDeclined(order, dueCents, (runner?.name ?? "").split(" ")[0] || "", Math.max(0, EXTRA_CHARGE_RETRIES - order.extra_charge_retries));
}

/**
 * Stripe's payment_intent.succeeded and payment_intent.payment_failed events for a payment of ours
 * (metadata.payment_id): the backup for an off-session charge whose answer was lost. Succeeded is recorded
 * (re-entrant); a failure is recorded only for a still pending pickup_extra payment (Checkout payments stay open
 * after a failed try). Returns what was done, or null when the event is not ours.
 */
export async function handlePaymentIntentEvent(event: { type: string; data?: { object?: unknown } }): Promise<string | null> {
  if (event.type !== "payment_intent.succeeded" && event.type !== "payment_intent.payment_failed") return null;
  const pi = (event.data?.object ?? {}) as IntentLike & { metadata?: Record<string, unknown> | null; payment_method?: unknown; customer?: unknown };
  const paymentId = str(pi.metadata?.payment_id);
  if (!paymentId || !str(pi.id)) return null;
  const supabase = createServiceClient();
  const { data: payment } = await supabase.from("payments").select("*").eq("id", paymentId).maybeSingle();
  if (!payment) return "unknown payment";
  if (event.type === "payment_intent.succeeded") {
    // The card and customer too: this event often comes before checkout.session.completed.
    await recordSucceeded(paymentId, { paymentIntentId: pi.id, chargeId: idOf(pi.latest_charge), paymentMethodId: idOf(pi.payment_method), customerId: idOf(pi.customer) });
    return "payment recorded";
  }
  if (payment.kind !== "pickup_extra" || payment.status !== "pending") return "ignored";
  const { data: order } = await supabase.from("orders").select("*").eq("id", payment.order_id).single();
  const { data: failed } = await supabase
    .from("payments")
    .update({ status: "failed", failure_message: (pi.last_payment_error?.message ?? "Payment failed").slice(0, 500) })
    .eq("id", paymentId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (failed && order) await notifyDeclinedAgain(order, payment.amount_cents);
  return "payment failed";
}

/** Takes an order off the daily card retry list (its balance is paid). */
async function stopCardRetries(orderId: string) {
  await createServiceClient().from("orders").update({ extra_charge_last_attempt_at: null }).eq("id", orderId);
}

/** After a decline at pickup the saved card is tried again once a day, this many times. */
export const EXTRA_CHARGE_RETRIES = 3;
const RETRY_EVERY_MS = 24 * 3600_000;

/**
 * Retries the saved card of orders whose extra charge at pickup was declined: once a day (24 hours or more after
 * the last try), at most EXTRA_CHARGE_RETRIES times, while the balance is unpaid. First the order's charges with
 * an unclear outcome are looked up (an order with one still unclear is skipped), and its open Pay link pages are
 * closed so the customer cannot pay at the same time (a page found paid ends it). Each try is claimed (a
 * conditional update of the retry count), so two cron runs cannot charge twice, and has its own idempotency key.
 * Charged: the receipt is emailed (recordSucceeded). Declined: the customer gets the update-card email with the
 * Pay link and how many tries remain. Run by the 15 minute cron.
 */
export async function retryDeclinedExtraCharges(now = new Date()): Promise<{ orderId: string; status: "charged" | "failed" }[]> {
  const supabase = createServiceClient();
  await reconcilePendingCharges(now);
  const { data: orders } = await supabase
    .from("orders")
    .select("*")
    .in("status", ["picked_up", "washing", "out_for_delivery", "delivered"])
    .lt("extra_charge_retries", EXTRA_CHARGE_RETRIES)
    .lte("extra_charge_last_attempt_at", new Date(now.getTime() - RETRY_EVERY_MS).toISOString())
    // Oldest try first, so a busy list cannot starve an order.
    .order("extra_charge_last_attempt_at", { ascending: true })
    .limit(50);
  const out: { orderId: string; status: "charged" | "failed" }[] = [];
  for (const order of orders ?? []) {
    const { data: unclear } = await supabase.from("payments").select("id").eq("order_id", order.id).eq("kind", "pickup_extra").eq("status", "pending").is("stripe_checkout_session_id", null).limit(1);
    if (unclear?.length) continue;
    const { data: invoice } = await supabase.from("invoices").select("status, amount_cents").eq("order_id", order.id).maybeSingle();
    // Paid (or waived) another way: off the retry list for good.
    if (!invoice || invoice.status !== "unpaid") {
      await stopCardRetries(order.id);
      continue;
    }
    if ((await expireOpenSessions(order.id)) !== null) continue;
    const due = invoice.amount_cents - (await netPaidCents(order.id));
    if (due <= 0) {
      await stopCardRetries(order.id);
      continue;
    }
    const attempt = order.extra_charge_retries + 1;
    const { data: claimed } = await supabase
      .from("orders")
      .update({ extra_charge_retries: attempt, extra_charge_last_attempt_at: now.toISOString() })
      .eq("id", order.id)
      .eq("extra_charge_retries", order.extra_charge_retries)
      .select("*")
      .maybeSingle();
    if (!claimed) continue;
    const result = await chargeSavedCard(claimed, due, extraChargeKey(order.id, due, attempt), `on retry ${attempt} of ${EXTRA_CHARGE_RETRIES}`);
    if (result.status === "failed") {
      if (!result.alreadyHandled) await notifyDeclinedAgain(claimed, due);
      out.push({ orderId: order.id, status: "failed" });
    } else if (result.status === "charged") {
      out.push({ orderId: order.id, status: "charged" });
    }
  }
  return out;
}

/** Statuses at or after pickup: a balance owed on one of these orders blocks new bookings. */
const PICKED_UP_OR_LATER = ["picked_up", "washing", "out_for_delivery", "delivered", "completed"] as const;

/**
 * The unpaid balance that blocks a customer from booking again: an order of theirs (matched by email, case
 * ignored) that was paid upfront, was picked up (or later, not canceled), and has an unpaid invoice larger than
 * what was paid on it. Orders booked before upfront payments, with their ordinary unpaid invoice, and canceled or
 * waived orders never block. Returns the oldest such order, or null.
 */
export async function unpaidBalanceFor(email: string): Promise<{ orderId: string; dueCents: number; order: OrderRow } | null> {
  const supabase = createServiceClient();
  const { data: orders } = await supabase
    .from("orders")
    .select("*")
    .ilike("email", email.replace(/[%_\\]/g, "\\$&"))
    .in("status", [...PICKED_UP_OR_LATER])
    .order("created_at");
  const ids = (orders ?? []).map((o) => o.id);
  if (!ids.length) return null;
  const [{ data: invoices }, { data: paid }] = await Promise.all([
    supabase.from("invoices").select("order_id, amount_cents").eq("status", "unpaid").in("order_id", ids),
    supabase.from("payments").select("order_id, amount_cents, refunded_cents").eq("status", "succeeded").in("order_id", ids),
  ]);
  for (const o of orders ?? []) {
    const inv = (invoices ?? []).find((i) => i.order_id === o.id);
    const rows = (paid ?? []).filter((p) => p.order_id === o.id);
    if (!inv || !rows.length) continue;
    const due = inv.amount_cents - rows.reduce((sum, p) => sum + p.amount_cents - p.refunded_cents, 0);
    if (due > 0) return { orderId: o.id, dueCents: due, order: o };
  }
  return null;
}

/**
 * An order left in awaiting_payment although its booking payment went through (an error part way through
 * recording it): finishes it (confirms the booking, emails) and returns true. Used before reminding or canceling.
 */
async function finishPaidBooking(orderId: string): Promise<boolean> {
  const { data: paid } = await createServiceClient().from("payments").select("id").eq("order_id", orderId).eq("kind", "booking").eq("status", "succeeded").limit(1);
  if (!paid?.length) return false;
  await recordSucceeded(paid[0].id, { paymentIntentId: null, chargeId: null });
  return true;
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

/**
 * Refunds what was paid above `keepCents` (newest payment first), through Stripe. Each refund carries an
 * idempotency key, and refunded_cents is only raised from the value it was read at, so a repeat never refunds
 * twice. Returns the cents refunded now. A refund Stripe refuses is logged on the order for the admin.
 */
export async function refundAbove(orderId: string, keepCents: number, reason: string, actorId: string | null): Promise<number> {
  const payments = (await loadPayments(orderId)).filter((p) => paymentNet(p) > 0 && p.stripe_payment_intent_id).reverse();
  let toRefund = netPaid(payments) - Math.max(0, keepCents);
  let refunded = 0;
  for (const p of payments) {
    if (toRefund <= 0) break;
    const take = await refundOne(p, Math.min(toRefund, paymentNet(p)), reason, actorId);
    refunded += take;
    toRefund -= take;
  }
  if (refunded > 0) {
    await logOrderEvent({ orderId, eventType: "note", note: `Refunded $${(refunded / 100).toFixed(2)} to the customer's card (${reason.replace(/_/g, " ")})`, actorId });
    await flagTipIfFullyRefunded(orderId);
  }
  return refunded;
}

/** Refunds what is left of one payment (net of earlier refunds). Returns the cents refunded now. */
export async function refundPayment(payment: PaymentRow, reason: string, actorId: string | null): Promise<number> {
  const { data: fresh } = await createServiceClient().from("payments").select("*").eq("id", payment.id).single();
  if (!fresh || fresh.status !== "succeeded" || !fresh.stripe_payment_intent_id || paymentNet(fresh) <= 0) return 0;
  const refunded = await refundOne(fresh, paymentNet(fresh), reason, actorId);
  if (refunded > 0) {
    await logOrderEvent({ orderId: fresh.order_id, eventType: "note", note: `Refunded $${(refunded / 100).toFixed(2)} to the customer's card (${reason.replace(/_/g, " ")})`, actorId });
    await flagTipIfFullyRefunded(fresh.order_id);
  }
  return refunded;
}

/**
 * After a refund: an order refunded in full after a tip was paid is flagged for the admin (the tip is never pulled
 * back automatically). Never throws, so a flag problem cannot undo the refund's bookkeeping.
 */
async function flagTipIfFullyRefunded(orderId: string) {
  try {
    const { flagTipAfterFullRefund } = await import("@/lib/tips");
    await flagTipAfterFullRefund(orderId);
  } catch (e) {
    console.error(`[payments] tip refund flag for order ${orderId}:`, e instanceof Error ? e.message : e);
  }
}

/**
 * One Stripe refund of `take` cents from payment `p`. The idempotency key is the payment and what was refunded
 * on it so far (never the reason), so two callers at once (a cancel racing a late payment) cannot both refund:
 * the second gets Stripe's idempotency error, or loses the conditional update, and counts nothing. A refund that
 * Stripe made but could not be recorded throws, so the webhook answers 500 and the work is retried.
 */
async function refundOne(p: PaymentRow, take: number, reason: string, actorId: string | null): Promise<number> {
  const supabase = createServiceClient();
  try {
    await getStripe().refunds.create(
      { payment_intent: p.stripe_payment_intent_id!, amount: take, metadata: { order_id: p.order_id, payment_id: p.id, reason } },
      { idempotencyKey: `refund-${p.id}-${p.refunded_cents}` },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof Stripe.errors.StripeIdempotencyError) {
      // Another caller is refunding this payment right now (same key, other amount): it records its own refund.
      console.error(`[payments] refund of payment ${p.id} already under way: ${message}`);
      return 0;
    }
    console.error(`[payments] refund of payment ${p.id} failed: ${message}`);
    await logOrderEvent({ orderId: p.order_id, eventType: "note", note: `Refund of $${(take / 100).toFixed(2)} failed: ${message}. Refund it in the Stripe dashboard.`.slice(0, 2000), actorId });
    return 0;
  }
  const { data: recorded, error } = await supabase
    .from("payments")
    .update({ refunded_cents: p.refunded_cents + take })
    .eq("id", p.id)
    .eq("refunded_cents", p.refunded_cents)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Refunded ${take} cents on payment ${p.id} at Stripe but could not record it: ${error.message}`);
  // No row: another caller with the same key (so the same Stripe refund) recorded it first.
  return recorded ? take : 0;
}

/** One reminder to finish paying goes out this long after a booking that was never paid. */
export const UNPAID_REMINDER_HOURS = 1;

/**
 * Emails the one reminder (with the Pay link) for bookings still waiting for their card payment
 * UNPAID_REMINDER_HOURS after booking and not yet canceled. payment_reminder_sent_at is claimed first, so the
 * reminder goes out once. Run by the 15 minute cron.
 */
export async function remindUnpaidBookings(now = new Date()): Promise<string[]> {
  const supabase = createServiceClient();
  const { data: orders } = await supabase
    .from("orders")
    .select("*")
    .eq("status", "awaiting_payment")
    .is("payment_reminder_sent_at", null)
    .not("email", "is", null)
    .lte("created_at", new Date(now.getTime() - UNPAID_REMINDER_HOURS * 3600_000).toISOString())
    .gt("created_at", new Date(now.getTime() - UNPAID_BOOKING_HOURS * 3600_000).toISOString())
    .limit(100);
  const settings = await getSettings();
  const sent: string[] = [];
  const { notifyFinishBooking } = await import("@/lib/payment-notifications");
  for (const o of orders ?? []) {
    const { data: claimed } = await supabase
      .from("orders")
      .update({ payment_reminder_sent_at: now.toISOString() })
      .eq("id", o.id)
      .is("payment_reminder_sent_at", null)
      .eq("status", "awaiting_payment")
      .select("*")
      .maybeSingle();
    if (!claimed) continue;
    // Paid after all (recorded part way): finish the booking instead of asking to pay again.
    if (await finishPaidBooking(o.id)) continue;
    await notifyFinishBooking(claimed, bookingChargeCents(settings, claimed.rush, claimed));
    await logOrderEvent({ orderId: o.id, eventType: "note", note: "Reminder emailed to finish paying the booking" });
    sent.push(o.id);
  }
  return sent;
}

/** A booking still waiting for its card payment this long is canceled (nothing was charged). */
export const UNPAID_BOOKING_HOURS = 24;

/**
 * Cancels bookings that were never paid (the customer left Stripe Checkout) after UNPAID_BOOKING_HOURS.
 * A booking whose payment did go through is confirmed instead, and the open payment page is closed first (one
 * found paid confirms the booking). Linen Concierges never saw these bookings, so only the reminder went out.
 * Run by the 15 minute cron.
 */
export async function cancelUnpaidBookings(now = new Date()): Promise<string[]> {
  const supabase = createServiceClient();
  const before = new Date(now.getTime() - UNPAID_BOOKING_HOURS * 3600_000).toISOString();
  const { data: due } = await supabase.from("orders").select("id").eq("status", "awaiting_payment").lt("created_at", before).limit(100);
  const canceled: string[] = [];
  for (const o of due ?? []) {
    if (await finishPaidBooking(o.id)) continue;
    if ((await expireOpenSessions(o.id)) !== null) continue;
    const { data } = await supabase
      .from("orders")
      .update({ status: "canceled", canceled_at: now.toISOString(), canceled_reason: "Booking never paid", total_cents: 0, platform_fee_cents: 0, runner_payout_cents: 0, rush_fee_cents: 0 })
      .eq("id", o.id)
      .eq("status", "awaiting_payment")
      .select("id")
      .maybeSingle();
    if (!data) continue;
    await logOrderEvent({ orderId: o.id, eventType: "status_change", from: "awaiting_payment", to: "canceled", note: `Booking never paid; canceled after ${UNPAID_BOOKING_HOURS} hours` });
    canceled.push(o.id);
  }
  return canceled;
}
