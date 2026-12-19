import "server-only";
import { buildSpecialtyItems, orderPlatformFeePct, orderRushPct, priceLateCancel, priceOrder, type SpecialtyItem, type SpecialtyKind } from "@/lib/pricing";
import { getSettings, specialtyPrices, type AppSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import { prepareCheckout } from "@/lib/checkout";
import { firstNameOf, notifyLateFee, notifyOrderStatus } from "@/lib/order-notifications";
import { chargeExtraAtPickup, expireOpenSessions, EXTRA_CHARGE_RETRIES, loadPayments, netPaid, refundAbove, settleInvoice, type ExtraChargeOutcome } from "@/lib/payments";
import { notifyCanceledRefund, notifyCardDeclined } from "@/lib/payment-notifications";
import { transferForOrder } from "@/lib/transfers";
import { CONTACT_EMAIL } from "@/lib/contact";
import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

export type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
export type OrderStatus = Database["public"]["Enums"]["order_status"];

/** Statuses where a Linen Concierge owns the order and it is still moving. */
export const ACTIVE_RUNNER_STATUSES: OrderStatus[] = ["accepted", "picked_up", "washing", "out_for_delivery"];
/** Statuses that count as finished work for payouts and earnings. */
export const EARNED_STATUSES: OrderStatus[] = ["delivered", "completed"];
/** Statuses an order can still be in before a Linen Concierge has it. */
export const OPEN_STATUSES: OrderStatus[] = ["pending", "pending_out_of_area", "waiting_for_runners"];

/** The one next step a Linen Concierge can take from each status, with its button label. */
export const RUNNER_NEXT_STEP: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  accepted: { to: "picked_up", label: "Mark picked up" },
  picked_up: { to: "washing", label: "Start washing" },
  washing: { to: "out_for_delivery", label: "Out for delivery" },
  out_for_delivery: { to: "delivered", label: "Mark delivered" },
};

const TIMESTAMP_FOR: Partial<Record<OrderStatus, keyof OrderRow>> = {
  accepted: "accepted_at",
  picked_up: "picked_up_at",
  delivered: "delivered_at",
  completed: "completed_at",
  canceled: "canceled_at",
  no_show: "canceled_at",
};

export async function logOrderEvent(e: {
  orderId: string;
  eventType: Database["public"]["Enums"]["order_event_type"];
  from?: OrderStatus | null;
  to?: OrderStatus | null;
  note?: string | null;
  actorId?: string | null;
}) {
  const supabase = createServiceClient();
  const { error } = await supabase.from("order_events").insert({
    order_id: e.orderId,
    event_type: e.eventType,
    from_status: e.from ?? null,
    to_status: e.to ?? null,
    note: e.note ?? null,
    actor_id: e.actorId ?? null,
  });
  if (error) console.error("[order_events] insert failed", error.message);
}

export function pricingFor(
  settings: AppSettings,
  bags: number,
  opts: { perBagCents?: number; rush?: boolean; rushPct?: number; platformFeePct?: number; specialtyItems?: SpecialtyItem[] } = {},
) {
  return priceOrder({
    bags,
    perBagCents: opts.perBagCents ?? settings.per_bag_cents,
    minBags: settings.min_bags,
    platformFeePct: opts.platformFeePct ?? settings.platform_fee_pct,
    rush: opts.rush ?? false,
    rushPct: opts.rushPct ?? settings.rush_pct,
    specialtyItems: opts.specialtyItems ?? [],
  });
}

async function loadOrder(orderId: string) {
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("orders").select("*").eq("id", orderId).single();
  if (error || !data) throw new Error("Order not found");
  return data;
}

/**
 * Creates (or reuses) the invoice for an order: at pickup (final total from the real bag count), at delivery
 * (for orders picked up before invoices moved to pickup), and for a late cancel or no show fee.
 * If an unpaid invoice's amount changes, its stored Checkout session is dropped so the Pay link makes a new
 * one for the right amount.
 */
async function ensureInvoice(order: OrderRow) {
  const supabase = createServiceClient();
  const { data: existing } = await supabase.from("invoices").select("*").eq("order_id", order.id).maybeSingle();
  if (existing) {
    if (existing.status === "unpaid" && existing.amount_cents !== order.total_cents) {
      const { data: changed } = await supabase
        .from("invoices")
        .update({ amount_cents: order.total_cents, stripe_checkout_session_id: null, stripe_checkout_url: null, stripe_checkout_expires_at: null })
        .eq("id", existing.id)
        .select("*")
        .single();
      return changed ?? existing;
    }
    return existing;
  }
  const { data, error } = await supabase
    .from("invoices")
    .insert({ order_id: order.id, amount_cents: order.total_cents, status: "unpaid" })
    .select("*")
    .single();
  if (error?.code === "23505") {
    // Created at the same moment by another request.
    const { data: again } = await supabase.from("invoices").select("*").eq("order_id", order.id).maybeSingle();
    return again;
  }
  return data;
}

/** After delivery: an order whose invoice is already paid is complete, and its Linen Concierge is paid through Stripe. */
async function completeIfPaid(order: OrderRow, actorId: string | null): Promise<OrderRow> {
  const supabase = createServiceClient();
  const { data: invoice } = await supabase.from("invoices").select("status").eq("order_id", order.id).maybeSingle();
  let result = order;
  if (invoice?.status === "paid" && order.status === "delivered") {
    const { data: completed } = await supabase
      .from("orders")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("status", "delivered")
      .select("*")
      .maybeSingle();
    if (completed) {
      await logOrderEvent({ orderId: order.id, eventType: "status_change", from: "delivered", to: "completed", note: "Invoice was already paid", actorId });
      result = completed;
    }
  }
  await transferForOrder(order.id, { actorId });
  return result;
}

export type TransitionResult = { ok: true; order: OrderRow; charge?: ExtraChargeOutcome } | { ok: false; message: string };

/**
 * Moves an order forward one step as its Linen Concierge. Only the step in RUNNER_NEXT_STEP is allowed.
 * Picked up requires the real bag count and takes the specialty item counts (comforters, dog beds, large
 * blankets, priced from settings at that moment), reprices the order (keeping the booked per-bag price and
 * the rush choice; fewer than the minimum bags are billed as the minimum, so the price never goes down) and
 * creates the invoice for the final total. Anything above what was paid at booking is charged to the saved
 * card right away (result.charge), so the Linen Concierge sees a decline before leaving; the customer is then
 * emailed the Pay link. Delivered completes the order and pays the Linen Concierge through Stripe when the
 * invoice is paid.
 * The status update is conditional on the current status, so two taps cannot double-apply.
 */
export async function runnerAdvanceOrder(opts: {
  orderId: string;
  runnerId: string;
  actorId: string;
  to: OrderStatus;
  actualBags?: number | null;
  /** Specialty item counts entered at pickup, as typed (blank means 0). */
  specialtyCounts?: Partial<Record<SpecialtyKind, unknown>>;
  /** The Linen Concierge's page language, for the messages. */
  locale?: Locale;
}): Promise<TransitionResult> {
  const tr = translator(opts.locale ?? "en", "runner");
  const order = await loadOrder(opts.orderId);
  if (order.runner_id !== opts.runnerId) return { ok: false, message: tr("errNotYours") };
  const step = RUNNER_NEXT_STEP[order.status];
  if (!step || step.to !== opts.to) return { ok: false, message: tr("errStep") };

  const supabase = createServiceClient();
  const settings = await getSettings();
  const patch: Database["public"]["Tables"]["orders"]["Update"] = { status: opts.to };
  const ts = TIMESTAMP_FOR[opts.to];
  if (ts) (patch as Record<string, unknown>)[ts] = new Date().toISOString();

  let bagNote: string | null = null;
  if (opts.to === "picked_up") {
    const bags = Math.floor(Number(opts.actualBags));
    if (!Number.isFinite(bags) || bags < 1 || bags > 30) return { ok: false, message: tr("errBags") };
    const items = buildSpecialtyItems(opts.specialtyCounts ?? {}, specialtyPrices(settings));
    if (!items) return { ok: false, message: tr("errSpecialty") };
    const p = pricingFor(settings, bags, {
      perBagCents: order.per_bag_cents,
      rush: order.rush,
      // The percents the order was booked at, never today's settings: orders keep the prices they were booked at.
      rushPct: orderRushPct(order),
      platformFeePct: orderPlatformFeePct(order, settings),
      specialtyItems: items,
    });
    patch.actual_bags = bags;
    patch.delivery_fee_cents = p.deliveryFeeCents;
    patch.specialty_items = items;
    patch.specialty_cents = p.specialtyCents;
    patch.rush_fee_cents = p.rushFeeCents;
    patch.total_cents = p.totalCents;
    patch.platform_fee_cents = p.platformFeeCents;
    patch.runner_payout_cents = p.runnerPayoutCents;
    if (bags !== order.estimated_bags) bagNote = `Bag count ${order.estimated_bags} estimated, ${bags} picked up`;
    if (items.length) {
      const added = `Specialty items added: ${items.map((i) => `${i.count} x ${i.label} at $${(i.unit_cents / 100).toFixed(2)}`).join(", ")}`;
      bagNote = bagNote ? `${bagNote}. ${added}` : added;
    }
  }

  const { data: updated, error } = await supabase
    .from("orders")
    .update(patch)
    .eq("id", order.id)
    .eq("status", order.status)
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!updated) return { ok: false, message: tr("errChanged") };

  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to: opts.to, actorId: opts.actorId });
  if (bagNote) await logOrderEvent({ orderId: order.id, eventType: "bag_count_adjusted", note: bagNote, actorId: opts.actorId });
  let result = updated;
  let charge: ExtraChargeOutcome | undefined;
  if (opts.to === "picked_up") {
    const invoice = await ensureInvoice(updated);
    const paidBefore = netPaid(await loadPayments(order.id));
    if (paidBefore > 0) {
      // Upfront payments: charge the difference to the saved card now.
      charge = await chargeExtraAtPickup(updated);
      await settleInvoice(order.id);
    } else if (invoice) {
      // An order booked before upfront payments: the customer pays the whole invoice through the Pay link.
      await prepareCheckout(invoice);
    }
  }
  if (opts.to === "delivered") {
    await ensureInvoice(updated);
    await settleInvoice(order.id);
    result = await completeIfPaid(updated, opts.actorId);
  }

  if (charge?.status === "failed") {
    // The webhook may have recorded the decline and emailed first (alreadyHandled): one email only.
    if (!charge.alreadyHandled) {
      const { data: runnerRow } = await supabase.from("runners").select("name").eq("id", opts.runnerId).maybeSingle();
      await notifyCardDeclined(result, charge.amountCents, firstNameOf(runnerRow?.name), EXTRA_CHARGE_RETRIES);
    }
  } else {
    // An order with nothing paid upfront (booked before upfront payments) still gets the Pay link at pickup.
    // An unclear charge (Stripe's answer lost) is looked up by the cron; the pickup email says nothing extra was charged yet.
    await notifyOrderStatus(result, opts.to, { extraCents: charge?.status === "charged" ? charge.amountCents : 0, payLink: opts.to === "picked_up" && !charge });
  }
  return { ok: true, order: result, charge };
}

/**
 * Linen Concierge gives an accepted order back before pickup (for example a car problem). It returns to the
 * pending pool (the Available list) so another Linen Concierge can accept it. No fee. The other Linen Concierges
 * near it are emailed that it is available, and the admins are emailed (Robert, rule 5). The rules for an order
 * nobody accepts then count from now (pending_since is stamped again): an admin email 12 hours later or at 6 PM the
 * evening before pickup, and a cancel with a full refund 2 hours before the window (src/lib/unaccepted.ts).
 */
export async function runnerReleaseOrder(opts: { orderId: string; runnerId: string; actorId: string; reason?: string | null; locale?: Locale }): Promise<TransitionResult> {
  const tr = translator(opts.locale ?? "en", "runner");
  const supabase = createServiceClient();
  const { data: updated, error } = await supabase
    .from("orders")
    .update({ status: "pending", runner_id: null, accepted_at: null })
    .eq("id", opts.orderId)
    .eq("runner_id", opts.runnerId)
    .eq("status", "accepted")
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!updated) return { ok: false, message: tr("errRelease") };
  await logOrderEvent({
    orderId: opts.orderId,
    eventType: "status_change",
    from: "accepted",
    to: "pending",
    note: `Released by Linen Concierge${opts.reason ? `: ${opts.reason}` : ""}`,
    actorId: opts.actorId,
  });
  // Emails after the release is saved; a problem sending them never undoes it.
  try {
    const { notifyRunnersOfNewOrder } = await import("@/lib/bookings");
    const notified = await notifyRunnersOfNewOrder(updated, { excludeRunnerId: opts.runnerId });
    const { data: runner } = await supabase.from("runners").select("name").eq("id", opts.runnerId).maybeSingle();
    const { alertAdminsOrderReleased } = await import("@/lib/admin-alerts");
    await alertAdminsOrderReleased(updated, { concierge: runner?.name ?? "A Linen Concierge", reason: opts.reason ?? null, notified });
  } catch (e) {
    console.error(`[orders] release emails for order ${opts.orderId}:`, e instanceof Error ? e.message : e);
  }
  return { ok: true, order: updated };
}

/**
 * Linen Concierge reports the customer was not there or the laundry was not out (only before pickup).
 * Charged like a late cancel: $10, split $7 Linen Concierge and $3 platform.
 */
export async function runnerReportNoShow(opts: { orderId: string; runnerId: string; actorId: string; note?: string | null; locale?: Locale }): Promise<TransitionResult> {
  const tr = translator(opts.locale ?? "en", "runner");
  const order = await loadOrder(opts.orderId);
  if (order.runner_id !== opts.runnerId || order.status !== "accepted") {
    return { ok: false, message: tr("errNoShow") };
  }
  return applyLateFee(order, "no_show", opts.actorId, opts.note ? `No show: ${opts.note}` : "No show reported by Linen Concierge");
}

/** `locale` only changes the "order changed" message (the customer cancel flow passes the page's language). */
async function applyLateFee(order: OrderRow, to: "canceled" | "no_show", actorId: string | null, note: string, locale: Locale = "en"): Promise<TransitionResult> {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const fee = priceLateCancel(settings.late_cancel_fee_cents, settings.late_cancel_runner_cents);
  const { data: updated, error } = await supabase
    .from("orders")
    .update({
      status: to,
      canceled_at: new Date().toISOString(),
      canceled_reason: note,
      late_cancel_fee_cents: fee.totalCents,
      delivery_fee_cents: 0,
      rush_fee_cents: 0,
      specialty_items: [],
      specialty_cents: 0,
      total_cents: fee.totalCents,
      platform_fee_cents: fee.platformFeeCents,
      runner_payout_cents: fee.runnerPayoutCents,
    })
    .eq("id", order.id)
    .eq("status", order.status)
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!updated) return { ok: false, message: translator(locale, "order")("orderChanged") };
  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to, note, actorId });
  const invoice = await ensureInvoice(updated);
  const paid = netPaid(await loadPayments(order.id));
  if (paid > 0) {
    // Paid upfront: keep the fee and refund the rest to the card. The fee invoice is then paid from the
    // booking payment, which sends the Linen Concierge their share.
    const refunded = await refundAbove(order.id, fee.totalCents, to === "no_show" ? "no_show" : "late_cancel", actorId);
    await settleInvoice(order.id);
    await notifyCanceledRefund(updated, to === "no_show" ? "no_show" : "late_cancel", refunded, fee.totalCents);
  } else if (invoice) {
    // An order booked before upfront payments: the customer pays the fee through the Pay link.
    await prepareCheckout(invoice);
    await notifyLateFee(updated, to);
  }
  return { ok: true, order: updated };
}

export type CancelQuote = { allowed: boolean; feeCents: number; reason?: string };

/**
 * Cancel rules for customers: free before a Linen Concierge accepts; after a Linen Concierge accepts and before pickup,
 * the late-cancel fee applies; after pickup the order cannot be canceled online.
 * `locale` is the customer's language for the reason text (default English).
 */
export function cancelQuote(order: Pick<OrderRow, "status">, settings: Pick<AppSettings, "late_cancel_fee_cents">, locale: Locale = "en"): CancelQuote {
  if (order.status === "awaiting_payment" || OPEN_STATUSES.includes(order.status)) return { allowed: true, feeCents: 0 };
  if (order.status === "accepted") return { allowed: true, feeCents: settings.late_cancel_fee_cents };
  const t = translator(locale, "order");
  if (order.status === "canceled" || order.status === "no_show") return { allowed: false, feeCents: 0, reason: t("alreadyCanceled") };
  return { allowed: false, feeCents: 0, reason: t("cannotCancelPickedUp", { email: CONTACT_EMAIL }) };
}

/** `locale` is the customer's language for the messages a customer cancel returns (admin cancels stay English). */
export async function cancelOrder(opts: {
  orderId: string;
  actorId: string | null;
  reason?: string | null;
  by: "customer" | "admin";
  locale?: Locale;
}): Promise<TransitionResult> {
  const order = await loadOrder(opts.orderId);
  const settings = await getSettings();
  const locale: Locale = opts.by === "customer" ? (opts.locale ?? "en") : "en";
  const quote = cancelQuote(order, settings, locale);
  if (!quote.allowed && opts.by === "customer") return { ok: false, message: quote.reason ?? translator(locale, "order")("cannotCancel") };

  const label = opts.by === "customer" ? "Canceled by customer" : "Canceled by admin";
  const note = opts.reason ? `${label}: ${opts.reason}` : label;

  // After a Linen Concierge accepts and before pickup, the late cancel fee is kept (customer or admin cancel).
  if (order.status === "accepted") {
    return applyLateFee(order, "canceled", opts.actorId, `${note} (late cancel fee)`, locale);
  }

  const supabase = createServiceClient();
  const { data: updated, error } = await supabase
    .from("orders")
    // A free cancel earns nobody anything: clear the booking estimate so earnings and payouts stay correct.
    .update({
      status: "canceled",
      canceled_at: new Date().toISOString(),
      canceled_reason: note,
      delivery_fee_cents: 0,
      late_cancel_fee_cents: 0,
      rush_fee_cents: 0,
      specialty_items: [],
      specialty_cents: 0,
      total_cents: 0,
      platform_fee_cents: 0,
      runner_payout_cents: 0,
    })
    .eq("id", order.id)
    .eq("status", order.status)
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!updated) return { ok: false, message: translator(locale, "order")("orderChanged") };
  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to: "canceled", note, actorId: opts.actorId });
  // Before a Linen Concierge accepts: a full refund. (After pickup only an admin can cancel; any refund is
  // then the admin's call, in the Stripe dashboard.)
  if (order.status === "awaiting_payment" || OPEN_STATUSES.includes(order.status)) {
    // Close any open payment page; one found paid is recorded (and, the order being canceled, refunded).
    if (order.status === "awaiting_payment") await expireOpenSessions(order.id);
    const refunded = await refundAbove(order.id, 0, "canceled_before_accept", opts.actorId);
    if (refunded > 0) await notifyCanceledRefund(updated, "free", refunded, null);
  }
  return { ok: true, order: updated };
}

/**
 * Robert, rule 4: a paid order nobody accepted by 2 hours before its pickup window is canceled and refunded in full,
 * and the customer and the admins are emailed. Run by the 15 minute scheduled job. The cancel is a conditional update
 * (still pending, still no Linen Concierge), so an order accepted at the last moment is left alone and two runs at
 * once cancel it only once; refunds are idempotent (refundAbove). The customer is told only about money actually
 * refunded; a refund Stripe refuses is logged on the order and flagged to the admins.
 */
export async function cancelUnacceptedOrders(now = new Date()): Promise<string[]> {
  const supabase = createServiceClient();
  // Pickup dates up to tomorrow in Las Vegas time are the only ones that can be within 2 hours of their window.
  const tomorrow = new Date(now.getTime() + 36 * 3_600_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("status", "pending")
    .is("runner_id", null)
    .lte("pickup_date", tomorrow)
    .order("pickup_date")
    .limit(50);
  if (error) throw new Error(`Could not load open orders: ${error.message}`);
  const { isUnacceptedCancelDue } = await import("@/lib/unaccepted");
  const canceled: string[] = [];
  for (const order of (data ?? []).filter((o) => isUnacceptedCancelDue(o, now))) {
    const note = "Canceled automatically: no Linen Concierge accepted it by 2 hours before the pickup window";
    const { data: updated } = await supabase
      .from("orders")
      .update({
        status: "canceled",
        canceled_at: now.toISOString(),
        canceled_reason: note,
        delivery_fee_cents: 0,
        late_cancel_fee_cents: 0,
        rush_fee_cents: 0,
        specialty_items: [],
        specialty_cents: 0,
        total_cents: 0,
        platform_fee_cents: 0,
        runner_payout_cents: 0,
      })
      .eq("id", order.id)
      .eq("status", "pending")
      .is("runner_id", null)
      .select("*")
      .maybeSingle();
    if (!updated) continue;
    canceled.push(order.id);
    await logOrderEvent({ orderId: order.id, eventType: "status_change", from: "pending", to: "canceled", note });
    // The order is canceled now, so a refund problem must never stop the admins hearing about it: they are told
    // what was refunded, and a shortfall is flagged in their email for a refund by hand.
    let paid = 0;
    let refunded = 0;
    let refundFailed = false;
    try {
      paid = netPaid(await loadPayments(order.id));
      if (paid > 0) refunded = await refundAbove(order.id, 0, "no_linen_concierge", null);
    } catch (e) {
      refundFailed = true;
      console.error(`[orders] auto-cancel refund for order ${order.id}:`, e instanceof Error ? e.message : e);
      await logOrderEvent({ orderId: order.id, eventType: "note", note: "Automatic refund failed: refund the customer by hand" });
    }
    try {
      if (refunded > 0) await notifyCanceledRefund(updated, "no_concierge", refunded, null);
    } catch (e) {
      console.error(`[orders] auto-cancel customer email for order ${order.id}:`, e instanceof Error ? e.message : e);
    }
    const { alertAdminsAutoCanceled } = await import("@/lib/admin-alerts");
    await alertAdminsAutoCanceled(updated, paid, refunded, refundFailed);
  }
  return canceled;
}

/**
 * Admin override: set a status (for corrections). Keeps timestamps and invoices consistent but sends
 * no customer email, since the admin is fixing records, not moving the order. Canceled and no show go through
 * the same refund rules as everywhere else (cancelOrder, the no-show fee), and awaiting_payment is never a
 * manual target (it means the booking was not paid).
 */
export async function adminSetOrderStatus(opts: { orderId: string; actorId: string; to: OrderStatus; note?: string | null }): Promise<TransitionResult> {
  const order = await loadOrder(opts.orderId);
  if (order.status === opts.to) return { ok: true, order };
  if (opts.to === "awaiting_payment") return { ok: false, message: "Awaiting payment cannot be set by hand: it means the booking was not paid." };
  // Reopening would keep the cancel's invoice and refunds while the order earns again (refunds and payouts would
  // no longer add up). The customer books again instead.
  if (order.status === "canceled" || order.status === "no_show") {
    return { ok: false, message: "A canceled or no-show order cannot be reopened: its refund and fee are final. Ask the customer to book again." };
  }
  if (opts.to === "canceled") return cancelOrder({ orderId: order.id, actorId: opts.actorId, reason: opts.note ?? "status override", by: "admin" });
  if (opts.to === "no_show") {
    if (order.status !== "accepted") return { ok: false, message: "No show applies only to an accepted order before pickup. Use Cancel for other orders." };
    return applyLateFee(order, "no_show", opts.actorId, opts.note ? `No show (admin): ${opts.note}` : "No show set by admin");
  }
  const supabase = createServiceClient();
  const patch: Database["public"]["Tables"]["orders"]["Update"] = { status: opts.to };
  const ts = TIMESTAMP_FOR[opts.to];
  if (ts && !order[ts]) (patch as Record<string, unknown>)[ts] = new Date().toISOString();
  if (OPEN_STATUSES.includes(opts.to)) {
    patch.runner_id = null;
    patch.accepted_at = null;
  }
  const { data: updated, error } = await supabase.from("orders").update(patch).eq("id", order.id).select("*").single();
  if (error || !updated) return { ok: false, message: error?.message ?? "Update failed" };
  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to: opts.to, note: opts.note ? `Admin: ${opts.note}` : "Admin override", actorId: opts.actorId });
  if (opts.to === "delivered") await ensureInvoice(updated);
  // Correcting an order to delivered or completed may make its Linen Concierge transfer due (only if the invoice is paid).
  if (opts.to === "delivered" || opts.to === "completed") await transferForOrder(order.id, { actorId: opts.actorId });
  return { ok: true, order: updated };
}

/**
 * Marks an invoice paid: by Stripe (the webhook, method "stripe") or by an admin for a payment received outside
 * Stripe (method "other"). A delivered order moves to completed, and the Linen Concierge's share is sent through Stripe
 * when the order is delivered (or the paid invoice is a late fee).
 */
export async function markInvoicePaid(opts: {
  invoiceId: string;
  actorId: string | null;
  method: Database["public"]["Enums"]["invoice_method"];
  reference?: string | null;
  stripe?: { sessionId: string | null; paymentIntentId: string | null; chargeId: string | null };
}) {
  const supabase = createServiceClient();
  const { data: invoice, error } = await supabase
    .from("invoices")
    .update({
      status: "paid",
      method: opts.method,
      reference: opts.reference ?? null,
      paid_at: new Date().toISOString(),
      ...(opts.stripe
        ? {
            ...(opts.stripe.sessionId ? { stripe_checkout_session_id: opts.stripe.sessionId } : {}),
            stripe_payment_intent_id: opts.stripe.paymentIntentId,
            stripe_charge_id: opts.stripe.chargeId,
          }
        : {}),
    })
    .eq("id", opts.invoiceId)
    .eq("status", "unpaid")
    .select("*")
    .maybeSingle();
  if (error) return { ok: false as const, message: error.message };
  if (!invoice) return { ok: false as const, message: "That invoice is not unpaid." };

  const { data: order } = await supabase
    .from("orders")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("id", invoice.order_id)
    .eq("status", "delivered")
    .select("id")
    .maybeSingle();
  await logOrderEvent({
    orderId: invoice.order_id,
    eventType: order ? "status_change" : "note",
    from: order ? "delivered" : null,
    to: order ? "completed" : null,
    note: opts.method === "stripe" ? `Invoice paid through Stripe (${opts.reference ?? "no reference"})` : `Invoice marked paid outside Stripe${opts.reference ? ` (ref ${opts.reference})` : ""}`,
    actorId: opts.actorId,
  });
  await transferForOrder(invoice.order_id, { actorId: opts.actorId });
  return { ok: true as const };
}

/** Short human order number for emails and screens. */
export function orderNumber(orderId: string) {
  return orderId.replace(/-/g, "").slice(0, 8).toUpperCase();
}
