import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { toLocale, type Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { env } from "@/lib/env";
import { logOrderEvent, type OrderRow } from "@/lib/orders";
import { chargeDetails, ensureStripeCustomer, receiptTokenValid, stripeCheckoutLocale } from "@/lib/payments";
import { formatCents } from "@/lib/pricing";
import { getStripe, isDefiniteStripeRefusal, isStripeConfigured } from "@/lib/stripe";
import { isStripeReady, STALE_PROCESSING_MS } from "@/lib/stripe-logic";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import { isValidTipCents, tipChargeKey, tipTransferAmount, tipTransferGroup, tipTransferKey, tipWindow } from "@/lib/tip-logic";

// Tips for Linen Concierges (LAUNCH_PLAN.md section 12, migration 20261217000011_tips.sql).
//   - One tip per order (unique index on tips.order_id), optional, from delivery for 7 days, $1 to $100.
//   - Charged off-session to the card on file with one idempotency key per order; if that card fails, or there is
//     none, the customer pays the tip with another card through Stripe Checkout (card only).
//   - The whole tip goes to the Linen Concierge in one Stripe transfer (source_transaction = the tip charge,
//     transfer_group tip-<order id>); the platform pays the card fee. Never more than the tip, never twice.
//   - Tips are kept out of payments and transfers on purpose: the order's invoice, 90/10 split, refunds, cancel
//     rules, booking block and transfer parts never see them.
//   - An order refunded in full after a tip was paid keeps the tip; the admin is told and decides.

export type TipRow = Database["public"]["Tables"]["tips"]["Row"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orderLabel = (orderId: string) => `PPL-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const idOf = (v: unknown) => str(v) ?? (v && typeof v === "object" ? str((v as { id?: unknown }).id) : null);
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export async function loadTip(orderId: string): Promise<TipRow | null> {
  const { data } = await createServiceClient().from("tips").select("*").eq("order_id", orderId).maybeSingle();
  return data ?? null;
}

async function tipById(tipId: string): Promise<TipRow | null> {
  const { data } = await createServiceClient().from("tips").select("*").eq("id", tipId).maybeSingle();
  return data ?? null;
}

// ---------------------------------------------------------------------------
// Who may tip, and receipt links
// ---------------------------------------------------------------------------

/** The receipt link of a tip (emails and the order page): HMAC of the tip id with a server-only secret. */
export function tipReceiptToken(tipId: string): string {
  return createHmac("sha256", env.supabaseServiceRoleKey).update(`tip-receipt:${tipId}`).digest("hex").slice(0, 32);
}

export function tipReceiptTokenValid(tipId: string, token: string | null | undefined): boolean {
  if (!token || token.length !== 32) return false;
  const a = Buffer.from(tipReceiptToken(tipId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function tipReceiptPageUrl(orderId: string, tipId: string) {
  return `${env.appUrl}/order/${orderId}/receipt?tip=${tipId}&t=${tipReceiptToken(tipId)}`;
}

export function tipReceiptPdfUrl(orderId: string, tipId: string) {
  return `${env.appUrl}/order/${orderId}/receipt/pdf?tip=${tipId}&t=${tipReceiptToken(tipId)}`;
}

/** The access a customer brings to the tip pages without signing in: a payment receipt link of this order. */
export type TipAccess = { payment?: string | null; t?: string | null };

/** The query string that carries TipAccess from page to page ("" for a signed-in customer). */
export function tipAccessQuery(access: TipAccess | null | undefined): string {
  if (!access?.payment || !access.t) return "";
  return `&payment=${encodeURIComponent(access.payment)}&t=${encodeURIComponent(access.t)}`;
}

/**
 * Only the customer may tip on their card: signed in with the order's email, or holding a receipt link of one of
 * the order's payments (the receipt email and the receipt page Stripe returns to). An admin may look, not tip.
 */
export async function canTip(order: Pick<OrderRow, "id" | "email">, access: TipAccess | null | undefined): Promise<boolean> {
  if (access?.payment && UUID.test(access.payment) && receiptTokenValid(access.payment, access.t)) {
    const { data } = await createServiceClient().from("payments").select("id").eq("id", access.payment).eq("order_id", order.id).eq("status", "succeeded").maybeSingle();
    if (data) return true;
  }
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return Boolean(user?.email && order.email && user.email.toLowerCase() === order.email.toLowerCase());
}

/** The card on file as the customer saw it last: the newest card payment of the order with a last four. */
export async function savedCardOf(order: OrderRow): Promise<{ brand: string | null; last4: string } | null> {
  if (!order.stripe_customer_id || !order.stripe_payment_method_id) return null;
  const { data } = await createServiceClient()
    .from("payments")
    .select("card_brand, card_last4, paid_at")
    .eq("order_id", order.id)
    .eq("status", "succeeded")
    .not("card_last4", "is", null)
    .order("paid_at", { ascending: false })
    .limit(1);
  const p = data?.[0];
  return p?.card_last4 ? { brand: p.card_brand, last4: p.card_last4 } : null;
}

// ---------------------------------------------------------------------------
// Charging the tip
// ---------------------------------------------------------------------------

export type TipResult =
  | { status: "tipped"; tip: TipRow }
  | { status: "already"; tip: TipRow }
  /** A charge is being confirmed (an answer from Stripe was lost, or another tab is paying right now). */
  | { status: "processing" }
  /** The card was refused. The customer may pay the tip with another card (openTipCheckout). */
  | { status: "failed"; message: string }
  | { status: "no_card" }
  | { status: "closed" }
  | { status: "invalid" };

/** What an existing tip row means for a new request: one tip per order. */
function resultOf(tip: TipRow): TipResult {
  if (tip.status === "succeeded") return { status: "already", tip };
  if (tip.status === "pending") return { status: "processing" };
  return { status: "failed", message: tip.failure_message ?? "Your card was not charged." };
}

/** Marks a pending tip failed (only a pending one: a tip recorded as paid meanwhile stays paid). */
async function failTip(tip: Pick<TipRow, "id" | "order_id" | "amount_cents">, message: string): Promise<boolean> {
  const { data } = await createServiceClient()
    .from("tips")
    .update({ status: "failed", failure_message: message.slice(0, 500) })
    .eq("id", tip.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (data) await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `Tip of ${money(tip.amount_cents)} not charged: ${message}`.slice(0, 2000) });
  return Boolean(data);
}

type IntentLike = { id: string; status: string; amount?: number; latest_charge?: unknown; last_payment_error?: { message?: string } | null };

/** Records what a tip's off-session PaymentIntent says: paid, refused, or still in progress. */
async function settleTipIntent(tip: TipRow, pi: IntentLike): Promise<TipResult> {
  if (pi.status === "succeeded") {
    try {
      await recordTipSucceeded(tip.id, { paymentIntentId: pi.id, chargeId: idOf(pi.latest_charge), amountCents: pi.amount ?? null });
    } catch (e) {
      // The card was charged; the follow-up is safe to finish again (webhook or cron).
      console.error(`[tips] after charging tip ${tip.id}:`, e instanceof Error ? e.message : e);
    }
    const fresh = await tipById(tip.id);
    return fresh?.status === "succeeded" ? { status: "tipped", tip: fresh } : { status: "processing" };
  }
  if (pi.status === "requires_payment_method" || pi.status === "requires_action" || pi.status === "canceled") {
    const message = pi.last_payment_error?.message ?? `Payment status ${pi.status}`;
    await failTip(tip, message);
    return { status: "failed", message };
  }
  return { status: "processing" };
}

/**
 * Tips `amountCents` on the order's card on file, off-session. One tip per order: the row is inserted first (the
 * unique index refuses a second one from another tab or a double click), and the charge carries one idempotency key
 * per order. Only a definite refusal fails the tip; a lost answer keeps it pending for reconcilePendingTips.
 */
export async function tipWithSavedCard(order: OrderRow, amountCents: number): Promise<TipResult> {
  if (!isValidTipCents(amountCents)) return { status: "invalid" };
  if (tipWindow(order).state !== "open" || !order.runner_id) return { status: "closed" };
  const existing = await loadTip(order.id);
  if (existing) return resultOf(existing);
  if (!order.stripe_customer_id || !order.stripe_payment_method_id || !isStripeConfigured()) return { status: "no_card" };

  const supabase = createServiceClient();
  const { data: tip, error } = await supabase
    .from("tips")
    .insert({ order_id: order.id, runner_id: order.runner_id, amount_cents: amountCents, status: "pending", method: "saved_card" })
    .select("*")
    .maybeSingle();
  if (!tip) {
    // Another request made the order's tip first.
    if (error?.code === "23505") {
      const again = await loadTip(order.id);
      return again ? resultOf(again) : { status: "processing" };
    }
    throw new Error(`Could not record the tip: ${error?.message ?? "unknown error"}`);
  }

  const t = translator(toLocale(order.language), "order");
  const metadata = { order_id: order.id, tip_id: tip.id, kind: "tip" };
  let pi: Awaited<ReturnType<ReturnType<typeof getStripe>["paymentIntents"]["create"]>>;
  try {
    pi = await getStripe().paymentIntents.create(
      {
        amount: amountCents,
        currency: "usd",
        customer: order.stripe_customer_id,
        payment_method: order.stripe_payment_method_id,
        off_session: true,
        confirm: true,
        transfer_group: tipTransferGroup(order.id),
        description: t("tipProduct", { number: orderLabel(order.id) }),
        metadata,
      },
      { idempotencyKey: tipChargeKey(order.id) },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (isDefiniteStripeRefusal(e)) {
      await failTip(tip, message);
      return { status: "failed", message };
    }
    await supabase.from("tips").update({ failure_message: `Outcome unclear, checking with Stripe: ${message}`.slice(0, 500) }).eq("id", tip.id).eq("status", "pending");
    await logOrderEvent({ orderId: order.id, eventType: "note", note: `Tip of ${money(amountCents)}: no answer from Stripe (${message}). It is checked automatically.`.slice(0, 2000) });
    return { status: "processing" };
  }
  return settleTipIntent(tip, pi as IntentLike);
}

export type TipCheckoutResult = { kind: "redirect"; url: string } | { kind: "already" } | { kind: "processing" } | { kind: "closed" } | { kind: "invalid" };

/**
 * Opens Stripe Checkout (card only) for the order's tip: after the card on file failed, or when the order has no
 * card on file. The same one row per order is used (one tip per order). A still-open page for the same amount is
 * reused; any other open page of the tip is closed first, and one found paid ends it ("already"). Each page is
 * claimed with a conditional update, so two tabs cannot open two pages that could both be paid.
 */
export async function openTipCheckout(order: OrderRow, amountCents: number, locale: Locale, access?: TipAccess | null): Promise<TipCheckoutResult> {
  if (!isValidTipCents(amountCents)) return { kind: "invalid" };
  if (tipWindow(order).state !== "open" || !order.runner_id) return { kind: "closed" };
  const supabase = createServiceClient();
  const stripe = getStripe();

  for (let round = 0; round < 3; round++) {
    const tip = await loadTip(order.id);
    if (tip?.status === "succeeded") return { kind: "already" };
    if (tip?.status === "pending" && !tip.stripe_checkout_session_id) {
      // A card-on-file charge being confirmed never gets a second way to pay.
      if (tip.method === "saved_card") return { kind: "processing" };
      // Another request is opening a page right now (left alone unless it died part way, 2 minutes ago).
      if (Date.now() - new Date(tip.updated_at).getTime() < 120_000) return { kind: "processing" };
    }
    if (tip?.status === "pending" && tip.stripe_checkout_session_id) {
      try {
        let session = await stripe.checkout.sessions.retrieve(tip.stripe_checkout_session_id);
        if (session.status === "complete" && (await syncTipSession(session.id)) === "paid") return { kind: "already" };
        if (session.status === "open") {
          const minutesLeft = (session.expires_at * 1000 - Date.now()) / 60_000;
          if (tip.amount_cents === amountCents && session.url && minutesLeft > 10) return { kind: "redirect", url: session.url };
          try {
            session = await stripe.checkout.sessions.expire(session.id);
          } catch {
            // Paid in the meantime (Stripe refuses to expire a complete session).
            session = await stripe.checkout.sessions.retrieve(session.id);
          }
          if (session.status === "complete" && (await syncTipSession(session.id)) === "paid") return { kind: "already" };
          if (session.status === "open") return { kind: "processing" };
        }
      } catch (e) {
        // A session Stripe does not know (the test fake after a restart) cannot be paid; anything else is unclear.
        if (!isDefiniteStripeRefusal(e)) throw e;
      }
    }

    let claimed: TipRow | null = null;
    if (tip) {
      const { data } = await supabase
        .from("tips")
        .update({ status: "pending", method: "checkout", amount_cents: amountCents, attempts: tip.attempts + 1, stripe_checkout_session_id: null, failure_message: null })
        .eq("id", tip.id)
        .eq("updated_at", tip.updated_at)
        .neq("status", "succeeded")
        .select("*")
        .maybeSingle();
      claimed = data ?? null;
    } else {
      const { data, error } = await supabase
        .from("tips")
        .insert({ order_id: order.id, runner_id: order.runner_id, amount_cents: amountCents, status: "pending", method: "checkout", attempts: 1 })
        .select("*")
        .maybeSingle();
      if (error && error.code !== "23505") throw new Error(`Could not record the tip: ${error.message}`);
      claimed = data ?? null;
    }
    // Someone else changed the tip in between: look again.
    if (!claimed) continue;

    const customer = await ensureStripeCustomer(order);
    const t = translator(locale, "order");
    const name = t("tipProduct", { number: orderLabel(order.id) });
    const metadata = { order_id: order.id, tip_id: claimed.id, kind: "tip" };
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        locale: stripeCheckoutLocale(locale),
        allowed_payment_method_types: ["card"],
        customer,
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amountCents, product_data: { name } } }],
        metadata,
        payment_intent_data: { transfer_group: tipTransferGroup(order.id), description: name, metadata },
        // Stripe's shortest page life (30 minutes) plus room; a page left open is closed by reconcilePendingTips.
        expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
        success_url: `${env.appUrl}/order/${order.id}/receipt?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${env.appUrl}/order/${order.id}/tip?amount=${amountCents}${tipAccessQuery(access)}`,
      },
      { idempotencyKey: `tip-session-${claimed.id}-${claimed.attempts}` },
    );
    if (!session.url) throw new Error("Stripe did not return a Checkout URL");
    await supabase.from("tips").update({ stripe_checkout_session_id: session.id }).eq("id", claimed.id).eq("attempts", claimed.attempts).eq("status", "pending");
    return { kind: "redirect", url: session.url };
  }
  return { kind: "processing" };
}

// ---------------------------------------------------------------------------
// Recording a paid tip
// ---------------------------------------------------------------------------

/**
 * Marks a tip paid and does what follows: the customer's receipt, the Linen Concierge's email, and the transfer of
 * the whole tip. Re-entrant (the status update is conditional; the emails are claimed; the transfer is claimed), so
 * the webhook, the receipt page and the cron can all call it. A second charge for a tip that is already paid (it
 * should never happen) is refunded at once: a customer never pays one tip twice.
 */
export async function recordTipSucceeded(
  tipId: string,
  stripe: { sessionId?: string | null; paymentIntentId: string | null; chargeId: string | null; amountCents?: number | null },
): Promise<void> {
  const supabase = createServiceClient();
  const current = await tipById(tipId);
  if (!current) return;
  if (current.status === "succeeded" && stripe.paymentIntentId && current.stripe_payment_intent_id && current.stripe_payment_intent_id !== stripe.paymentIntentId) {
    await refundDuplicateTipCharge(current, stripe.paymentIntentId);
    return;
  }
  const details = await chargeDetails(stripe.chargeId);
  // The tip is what Stripe charged (a page reopened for another amount could, in a race, be paid at its old amount):
  // the receipt, the totals and the transfer then all follow the real charge.
  const charged = typeof stripe.amountCents === "number" && isValidTipCents(stripe.amountCents) ? stripe.amountCents : null;
  const { data: updated, error } = await supabase
    .from("tips")
    .update({
      status: "succeeded",
      paid_at: new Date().toISOString(),
      stripe_payment_intent_id: stripe.paymentIntentId,
      stripe_charge_id: stripe.chargeId,
      failure_message: null,
      ...(charged !== null ? { amount_cents: charged } : {}),
      ...(stripe.sessionId ? { stripe_checkout_session_id: stripe.sessionId } : {}),
      ...details,
    })
    .eq("id", tipId)
    .neq("status", "succeeded")
    .select("*")
    .maybeSingle();
  // A write that failed must not pass for "already recorded": the webhook answers 500 and Stripe retries.
  if (error) throw new Error(`Could not record tip ${tipId}: ${error.message}`);
  const tip = updated ?? (await tipById(tipId));
  if (!tip || tip.status !== "succeeded") return;

  if (updated) {
    const card = details.card_last4 ? ` (card ending ${details.card_last4})` : "";
    await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `Tip of ${money(tip.amount_cents)} received${card}, 100% to the Linen Concierge (${stripe.paymentIntentId ?? stripe.sessionId ?? tip.id})` });
    // Paid through a page that was then replaced by another one: close that one so it cannot be paid too.
    if (stripe.sessionId && current.stripe_checkout_session_id && current.stripe_checkout_session_id !== stripe.sessionId) {
      try {
        await getStripe().checkout.sessions.expire(current.stripe_checkout_session_id);
      } catch {
        // Already closed or paid; a paid one is refunded when its event arrives (refundDuplicateTipCharge).
      }
    }
  }
  const notifications = await import("@/lib/tip-notifications");
  await notifications.sendTipReceipt(tip.id);
  await notifications.notifyRunnerTip(tip.id);
  await transferTip(tip.id);
}

/** A second charge for one tip (never expected): refunded in full and noted on the order. */
async function refundDuplicateTipCharge(tip: TipRow, paymentIntentId: string) {
  try {
    await getStripe().refunds.create(
      { payment_intent: paymentIntentId, metadata: { order_id: tip.order_id, tip_id: tip.id, reason: "duplicate_tip" } },
      { idempotencyKey: `tip-duplicate-refund-${paymentIntentId}` },
    );
    await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `A second charge for the tip (${paymentIntentId}) was refunded in full; the tip was already paid (${tip.stripe_payment_intent_id}).` });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[tips] duplicate tip charge ${paymentIntentId}: ${message}`);
    await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `A second charge for the tip (${paymentIntentId}) could not be refunded: ${message}. Refund it in the Stripe dashboard.`.slice(0, 2000) });
  }
}

/** Records a paid Checkout page of a tip (webhook, or the receipt page Stripe returns to). */
export async function syncTipSession(sessionId: string): Promise<"paid" | "open" | "none"> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  let tipId = str(session.metadata?.tip_id);
  if (!tipId) {
    const { data } = await createServiceClient().from("tips").select("id").eq("stripe_checkout_session_id", sessionId).maybeSingle();
    tipId = data?.id ?? null;
  }
  if (!tipId) return "none";
  if (session.payment_status !== "paid") return session.status === "open" ? "open" : "none";
  const pi = session.payment_intent;
  const piObj = pi && typeof pi === "object" ? (pi as { id: string; latest_charge?: unknown }) : null;
  await recordTipSucceeded(tipId, { sessionId, paymentIntentId: idOf(pi), chargeId: piObj ? idOf(piObj.latest_charge) : null, amountCents: session.amount_total ?? null });
  return "paid";
}

/**
 * Tip events from Stripe's webhook: a paid tip Checkout page, payment_intent.succeeded / payment_failed of a tip
 * charge (metadata.tip_id), and charge.refunded (an order refunded in full at Stripe after a tip). Returns what was
 * done, or null when the event is not about a tip.
 */
export async function handleTipEvent(event: { type: string; data?: { object?: unknown } }): Promise<string | null> {
  const obj = (event.data?.object ?? {}) as { id?: unknown; metadata?: Record<string, unknown> | null };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (!str(obj.metadata?.tip_id) || !str(obj.id)) return null;
    return `tip ${await syncTipSession(str(obj.id)!)}`;
  }
  if (event.type === "payment_intent.succeeded" || event.type === "payment_intent.payment_failed") {
    const tipId = str(obj.metadata?.tip_id);
    if (!tipId || !str(obj.id)) return null;
    const pi = obj as unknown as IntentLike;
    const tip = await tipById(tipId);
    if (!tip) return "unknown tip";
    if (event.type === "payment_intent.succeeded") {
      await recordTipSucceeded(tipId, { paymentIntentId: pi.id, chargeId: idOf(pi.latest_charge), amountCents: pi.amount ?? null });
      return "tip recorded";
    }
    // A Checkout page stays open after a failed try; only an off-session charge fails here.
    if (tip.status !== "pending" || tip.stripe_checkout_session_id) return "ignored";
    await failTip(tip, pi.last_payment_error?.message ?? "Payment failed");
    return "tip failed";
  }
  if (event.type === "charge.refunded") return handleChargeRefunded(obj as ChargeLike);
  return null;
}

// ---------------------------------------------------------------------------
// Looking up unclear outcomes
// ---------------------------------------------------------------------------

/**
 * Pending tips older than a minute: a card-on-file charge whose answer was lost is looked up at Stripe by
 * metadata.tip_id (no PaymentIntent after 10 minutes: never charged, failed); a Checkout page that was paid is
 * recorded, one that closed (or was left open over 2 hours) is closed and the tip marked failed, so the customer
 * can tip again. Run by the 15 minute cron.
 */
export async function reconcilePendingTips(now = new Date()): Promise<{ tipId: string; status: string }[]> {
  const supabase = createServiceClient();
  const stripe = getStripe();
  const { data: rows } = await supabase
    .from("tips")
    .select("*")
    .eq("status", "pending")
    .lte("updated_at", new Date(now.getTime() - 60_000).toISOString())
    .order("updated_at")
    .limit(50);
  const out: { tipId: string; status: string }[] = [];
  for (const tip of rows ?? []) {
    try {
      if (tip.stripe_checkout_session_id) {
        let session = await stripe.checkout.sessions.retrieve(tip.stripe_checkout_session_id);
        if (session.status === "open" && new Date(tip.updated_at).getTime() < now.getTime() - 2 * 3600_000) {
          try {
            session = await stripe.checkout.sessions.expire(session.id);
          } catch {
            session = await stripe.checkout.sessions.retrieve(session.id);
          }
        }
        if (session.status === "complete") out.push({ tipId: tip.id, status: await syncTipSession(session.id) });
        else if (session.status === "expired") {
          const { data } = await supabase.from("tips").update({ status: "failed", failure_message: "Payment page closed" }).eq("id", tip.id).eq("status", "pending").eq("stripe_checkout_session_id", session.id).select("id").maybeSingle();
          if (data) out.push({ tipId: tip.id, status: "page_closed" });
        }
        continue;
      }
      const old = new Date(tip.created_at).getTime() < now.getTime() - 10 * 60_000;
      if (tip.method === "checkout") {
        // A page that was never opened (a request that died part way).
        if (old && (await failTip(tip, "The payment page was not opened."))) out.push({ tipId: tip.id, status: "never_opened" });
        continue;
      }
      const { data: order } = await supabase.from("orders").select("stripe_customer_id").eq("id", tip.order_id).single();
      if (!order?.stripe_customer_id) continue;
      const { data: intents } = await stripe.paymentIntents.list({ customer: order.stripe_customer_id, limit: 100 });
      const pi = intents.find((i) => i.metadata?.tip_id === tip.id);
      if (!pi) {
        if (old && (await failTip(tip, "The charge never reached Stripe."))) out.push({ tipId: tip.id, status: "never_charged" });
        continue;
      }
      const result = await settleTipIntent(tip, pi as unknown as IntentLike);
      out.push({ tipId: tip.id, status: result.status });
    } catch (e) {
      console.error(`[tips] reconcile ${tip.id}:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sending the tip to the Linen Concierge
// ---------------------------------------------------------------------------

export type TipTransferOutcome = { status: "transferred" | "pending" | "failed" | "skipped" | "busy"; message: string };

/** failure of a transfer try whose outcome is unknown (Stripe may or may not have made it). */
const UNCLEAR_PREFIX = "Could not reach Stripe: ";

type StripeTransferLike = { id: string; amount: number; destination: unknown; reversed: boolean; metadata?: Record<string, string> | null };

/**
 * Sends the whole tip to the Linen Concierge's Stripe account, once. The tip row is claimed ("processing") before
 * Stripe is called; a tip that was tried before is first looked up at Stripe (transfer_group tip-<order id>,
 * metadata.tip_id), so a transfer whose answer was lost is recorded, never sent again; the idempotency key changes
 * only after a definite refusal. Capped: the amount is the tip, and a tip with anything sent is never sent again
 * (the database also refuses transferred_cents above the tip). Nothing here touches the order's own transfer parts
 * or its runner_payout_cents. A Linen Concierge whose Stripe account cannot receive money yet: the tip waits
 * (pending) and is sent when their account becomes ready (retryTipTransfersForRunner) or by the cron.
 */
export async function transferTip(tipId: string, actorId: string | null = null): Promise<TipTransferOutcome> {
  const supabase = createServiceClient();
  const tip = await tipById(tipId);
  if (!tip || tip.status !== "succeeded") return { status: "skipped", message: "The tip is not paid." };
  if (tip.transfer_status === "transferred" || tipTransferAmount(tip) === 0) return { status: "skipped", message: "Already sent." };
  if (!tip.runner_id) return { status: "skipped", message: "The order has no Linen Concierge." };
  const { data: runner } = await supabase.from("runners").select("id, stripe_account_id, stripe_payouts_enabled, stripe_transfers_active").eq("id", tip.runner_id).maybeSingle();

  const wait = async (reason: string): Promise<TipTransferOutcome> => {
    // A try whose outcome is unclear keeps its mark (it is looked up at Stripe before anything is sent again).
    if (!(tip.transfer_failure ?? "").startsWith(UNCLEAR_PREFIX)) {
      await supabase.from("tips").update({ transfer_status: "pending", transfer_failure: reason }).eq("id", tip.id).in("transfer_status", ["none", "pending", "failed"]);
    }
    return { status: "pending", message: reason };
  };
  if (!runner?.stripe_account_id || !isStripeReady(runner)) return wait("The Linen Concierge's Stripe account cannot receive money yet.");
  if (!isStripeConfigured()) return wait("Stripe is not configured on this server.");

  // Claim the tip's transfer, so two callers (the webhook and the receipt page) cannot both send it.
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();
  let claim = supabase.from("tips").update({ transfer_status: "processing" }).eq("id", tip.id).eq("updated_at", tip.updated_at);
  claim = tip.transfer_status === "processing" ? claim.eq("transfer_status", "processing").lt("updated_at", staleBefore) : claim.eq("transfer_status", tip.transfer_status);
  const { data: claimed } = await claim.select("*").maybeSingle();
  if (!claimed) return { status: "busy", message: "The tip is being sent right now." };

  const destination = runner.stripe_account_id;
  const group = tipTransferGroup(tip.order_id);
  const stripe = getStripe();
  const record = async (transferId: string, amount: number): Promise<TipTransferOutcome> => {
    await supabase
      .from("tips")
      .update({ transfer_status: "transferred", stripe_transfer_id: transferId, transferred_cents: amount, transferred_at: new Date().toISOString(), transfer_failure: null })
      .eq("id", tip.id);
    await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `Tip of ${money(amount)} sent to the Linen Concierge through Stripe (${transferId})`, actorId });
    return { status: "transferred", message: `Sent the ${formatCents(amount)} tip to the Linen Concierge through Stripe.` };
  };
  try {
    // Tried before: Stripe is the truth. A transfer for this tip that it already made is recorded, never repeated.
    if (tip.transfer_status !== "none" || tip.transfer_attempts > 0) {
      const { data } = await stripe.transfers.list({ transfer_group: group, limit: 100 });
      const found = (data as unknown as StripeTransferLike[]).find(
        (t) => t.metadata?.tip_id === tip.id && !t.reversed && (typeof t.destination === "string" ? t.destination : (t.destination as { id?: string } | null)?.id) === destination,
      );
      if (found) return await record(found.id, found.amount);
    }
    const amount = tipTransferAmount(claimed);
    const transfer = await stripe.transfers.create(
      {
        amount,
        currency: "usd",
        destination,
        transfer_group: group,
        ...(tip.stripe_charge_id ? { source_transaction: tip.stripe_charge_id } : {}),
        description: `Tip, Porch Pickup Laundry order ${orderLabel(tip.order_id)}`,
        metadata: { order_id: tip.order_id, runner_id: tip.runner_id, tip_id: tip.id, kind: "tip" },
      },
      { idempotencyKey: tipTransferKey(tip.id, claimed.transfer_attempts) },
    );
    return await record(transfer.id, amount);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // An idempotency error is not definite for a transfer: an earlier request with the key may still be running.
    const definite = isDefiniteStripeRefusal(e) && !(e instanceof Stripe.errors.StripeIdempotencyError);
    await supabase
      .from("tips")
      .update({
        transfer_status: "failed",
        transfer_failure: (definite ? message : `${UNCLEAR_PREFIX}${message}`).slice(0, 500),
        transfer_attempts: definite ? claimed.transfer_attempts + 1 : claimed.transfer_attempts,
      })
      .eq("id", tip.id);
    console.error(`[tips] transfer of tip ${tip.id}: ${message}`);
    await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `Stripe transfer of the tip to the Linen Concierge failed: ${message}`.slice(0, 2000), actorId });
    return { status: "failed", message };
  }
}

/** Every waiting or failed tip transfer of one Linen Concierge (for example when their Stripe account becomes ready). */
export async function retryTipTransfersForRunner(runnerId: string): Promise<TipTransferOutcome[]> {
  const { data } = await createServiceClient().from("tips").select("id").eq("runner_id", runnerId).eq("status", "succeeded").in("transfer_status", ["none", "pending", "failed"]);
  const out: TipTransferOutcome[] = [];
  for (const t of data ?? []) out.push(await transferTip(t.id));
  return out;
}

/**
 * The safety net for tips paid but not sent (a call that failed part way, a lost answer, a Linen Concierge whose
 * account became ready): paid tips of the last 30 days not transferred, oldest first, at most 25 a run.
 * Run by the 15 minute cron.
 */
export async function sweepTipTransfers(now = new Date()): Promise<{ tipId: string; status: TipTransferOutcome["status"] }[]> {
  if (!isStripeConfigured()) return [];
  const { data } = await createServiceClient()
    .from("tips")
    .select("id, transfer_status, updated_at")
    .eq("status", "succeeded")
    .in("transfer_status", ["none", "pending", "failed", "processing"])
    .gte("paid_at", new Date(now.getTime() - 30 * 24 * 3600_000).toISOString())
    .order("paid_at", { ascending: true })
    .limit(25);
  const out: { tipId: string; status: TipTransferOutcome["status"] }[] = [];
  for (const t of data ?? []) {
    if (t.transfer_status === "processing" && now.getTime() - new Date(t.updated_at).getTime() < STALE_PROCESSING_MS) continue;
    out.push({ tipId: t.id, status: (await transferTip(t.id)).status });
  }
  return out;
}

// ---------------------------------------------------------------------------
// A full refund after a tip
// ---------------------------------------------------------------------------

type ChargeLike = { id?: unknown; payment_intent?: unknown; amount?: unknown; amount_refunded?: unknown };

/**
 * When everything the customer paid for the order has been refunded and a tip was paid, the tip stays with the
 * Linen Concierge (it is never pulled back automatically) and the admin is told once: a note on the order, the
 * admin order page, and an email. `refundedAtStripe` overrides the recorded refund of one charge (a refund made in
 * the Stripe dashboard, from charge.refunded). Returns true when the tip was flagged now.
 */
export async function flagTipAfterFullRefund(orderId: string, refundedAtStripe?: { chargeId: string | null; paymentIntentId: string | null; refundedCents: number }): Promise<boolean> {
  const supabase = createServiceClient();
  const tip = await loadTip(orderId);
  if (!tip || tip.status !== "succeeded" || tip.refund_flagged_at) return false;
  const { data: payments } = await supabase.from("payments").select("amount_cents, refunded_cents, stripe_charge_id, stripe_payment_intent_id").eq("order_id", orderId).eq("status", "succeeded");
  if (!payments?.length) return false;
  const kept = payments.reduce((sum, p) => {
    const atStripe =
      refundedAtStripe && ((refundedAtStripe.chargeId && p.stripe_charge_id === refundedAtStripe.chargeId) || (refundedAtStripe.paymentIntentId && p.stripe_payment_intent_id === refundedAtStripe.paymentIntentId))
        ? refundedAtStripe.refundedCents
        : 0;
    return sum + p.amount_cents - Math.max(p.refunded_cents, atStripe);
  }, 0);
  if (kept > 0) return false;
  const { data: flagged } = await supabase.from("tips").update({ refund_flagged_at: new Date().toISOString() }).eq("id", tip.id).is("refund_flagged_at", null).select("*").maybeSingle();
  if (!flagged) return false;
  await logOrderEvent({
    orderId,
    eventType: "note",
    note: `The order was refunded in full after a ${money(tip.amount_cents)} tip. The tip was not pulled back from the Linen Concierge: decide in the Stripe dashboard whether to reverse it.`,
  });
  const { alertAdminsTipAfterRefund } = await import("@/lib/admin-alerts");
  await alertAdminsTipAfterRefund(orderId, tip.amount_cents, tip.transfer_status === "transferred");
  return true;
}

/** charge.refunded from Stripe: a refund of one of the order's charges made outside the app (the dashboard). */
async function handleChargeRefunded(charge: ChargeLike): Promise<string | null> {
  const chargeId = str(charge.id);
  const paymentIntentId = idOf(charge.payment_intent);
  if (!chargeId && !paymentIntentId) return null;
  const supabase = createServiceClient();
  // The tip's own charge refunded: the admin did that themselves; just note it.
  const { data: tipCharge } = await supabase
    .from("tips")
    .select("id, order_id, amount_cents")
    .or([chargeId ? `stripe_charge_id.eq.${chargeId}` : null, paymentIntentId ? `stripe_payment_intent_id.eq.${paymentIntentId}` : null].filter(Boolean).join(","))
    .maybeSingle();
  if (tipCharge) {
    await logOrderEvent({ orderId: tipCharge.order_id, eventType: "note", note: `The tip charge (${chargeId ?? paymentIntentId}) was refunded at Stripe.` });
    return "tip charge refunded";
  }
  const { data: payment } = await supabase
    .from("payments")
    .select("order_id")
    .or([chargeId ? `stripe_charge_id.eq.${chargeId}` : null, paymentIntentId ? `stripe_payment_intent_id.eq.${paymentIntentId}` : null].filter(Boolean).join(","))
    .limit(1)
    .maybeSingle();
  if (!payment) return null;
  const refundedCents = typeof charge.amount_refunded === "number" ? charge.amount_refunded : 0;
  const flagged = await flagTipAfterFullRefund(payment.order_id, { chargeId, paymentIntentId, refundedCents });
  return flagged ? "order refunded in full after a tip: flagged for the admin" : "charge refund noted";
}
