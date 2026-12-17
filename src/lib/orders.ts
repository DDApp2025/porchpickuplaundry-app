import "server-only";
import { buildSpecialtyItems, priceLateCancel, priceOrder, type SpecialtyItem, type SpecialtyKind } from "@/lib/pricing";
import { getSettings, specialtyPrices, type AppSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import { prepareCheckout } from "@/lib/checkout";
import { notifyLateFee, notifyOrderStatus } from "@/lib/order-notifications";
import { transferForOrder } from "@/lib/transfers";
import { CONTACT_EMAIL } from "@/lib/contact";

export type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
export type OrderStatus = Database["public"]["Enums"]["order_status"];

/** Statuses where a Runner owns the order and it is still moving. */
export const ACTIVE_RUNNER_STATUSES: OrderStatus[] = ["accepted", "picked_up", "washing", "out_for_delivery"];
/** Statuses that count as finished work for payouts and earnings. */
export const EARNED_STATUSES: OrderStatus[] = ["delivered", "completed"];
/** Statuses an order can still be in before a Runner has it. */
export const OPEN_STATUSES: OrderStatus[] = ["pending", "pending_out_of_area", "waiting_for_runners"];

/** The one next step a Runner can take from each status, with its button label. */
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
  opts: { perBagCents?: number; rush?: boolean; specialtyItems?: SpecialtyItem[] } = {},
) {
  return priceOrder({
    bags,
    perBagCents: opts.perBagCents ?? settings.per_bag_cents,
    minBags: settings.min_bags,
    underMinimumFeeCents: settings.under_minimum_fee_cents,
    platformFeePct: settings.platform_fee_pct,
    rush: opts.rush ?? false,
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

/** After delivery: an order whose invoice is already paid is complete, and its Runner is paid through Stripe. */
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

export type TransitionResult = { ok: true; order: OrderRow } | { ok: false; message: string };

/**
 * Moves an order forward one step as its Runner. Only the step in RUNNER_NEXT_STEP is allowed.
 * Picked up requires the real bag count and takes the specialty item counts (comforters, dog beds, large
 * blankets, priced from settings at that moment), reprices the order (keeping the booked per-bag price and
 * the rush choice) and creates the invoice with a Stripe Checkout session (the customer is emailed the Pay link). Delivered completes the order and pays the Runner through
 * Stripe when the invoice is already paid.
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
}): Promise<TransitionResult> {
  const order = await loadOrder(opts.orderId);
  if (order.runner_id !== opts.runnerId) return { ok: false, message: "This order is not assigned to you." };
  const step = RUNNER_NEXT_STEP[order.status];
  if (!step || step.to !== opts.to) return { ok: false, message: "That step is not available for this order right now." };

  const supabase = createServiceClient();
  const settings = await getSettings();
  const patch: Database["public"]["Tables"]["orders"]["Update"] = { status: opts.to };
  const ts = TIMESTAMP_FOR[opts.to];
  if (ts) (patch as Record<string, unknown>)[ts] = new Date().toISOString();

  let bagNote: string | null = null;
  if (opts.to === "picked_up") {
    const bags = Math.floor(Number(opts.actualBags));
    if (!Number.isFinite(bags) || bags < 1 || bags > 30) return { ok: false, message: "Enter how many bags you picked up (1 to 30)." };
    const items = buildSpecialtyItems(opts.specialtyCounts ?? {}, specialtyPrices(settings));
    if (!items) return { ok: false, message: "Enter each specialty item count as a whole number from 0 to 20." };
    const p = pricingFor(settings, bags, { perBagCents: order.per_bag_cents, rush: order.rush, specialtyItems: items });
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
  if (!updated) return { ok: false, message: "This order changed while you were looking at it. Refresh and try again." };

  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to: opts.to, actorId: opts.actorId });
  if (bagNote) await logOrderEvent({ orderId: order.id, eventType: "bag_count_adjusted", note: bagNote, actorId: opts.actorId });
  let result = updated;
  if (opts.to === "picked_up") {
    const invoice = await ensureInvoice(updated);
    if (invoice) await prepareCheckout(invoice);
  }
  if (opts.to === "delivered") {
    await ensureInvoice(updated);
    result = await completeIfPaid(updated, opts.actorId);
  }

  await notifyOrderStatus(result, opts.to);
  return { ok: true, order: result };
}

/**
 * Runner gives an accepted order back before pickup (for example a car problem). It returns to the
 * pending pool so another Runner can accept it. No fee.
 */
export async function runnerReleaseOrder(opts: { orderId: string; runnerId: string; actorId: string; reason?: string | null }): Promise<TransitionResult> {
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
  if (!updated) return { ok: false, message: "Only accepted orders that are not picked up yet can be released." };
  await logOrderEvent({
    orderId: opts.orderId,
    eventType: "status_change",
    from: "accepted",
    to: "pending",
    note: `Released by Runner${opts.reason ? `: ${opts.reason}` : ""}`,
    actorId: opts.actorId,
  });
  return { ok: true, order: updated };
}

/**
 * Runner reports the customer was not there or the laundry was not out (only before pickup).
 * Charged like a late cancel: $10, split $7 Runner and $3 platform.
 */
export async function runnerReportNoShow(opts: { orderId: string; runnerId: string; actorId: string; note?: string | null }): Promise<TransitionResult> {
  const order = await loadOrder(opts.orderId);
  if (order.runner_id !== opts.runnerId || order.status !== "accepted") {
    return { ok: false, message: "No show can only be reported on your accepted orders before pickup." };
  }
  return applyLateFee(order, "no_show", opts.actorId, opts.note ? `No show: ${opts.note}` : "No show reported by Runner");
}

async function applyLateFee(order: OrderRow, to: "canceled" | "no_show", actorId: string | null, note: string): Promise<TransitionResult> {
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
  if (!updated) return { ok: false, message: "This order changed. Refresh and try again." };
  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to, note, actorId });
  const invoice = await ensureInvoice(updated);
  if (invoice) {
    await prepareCheckout(invoice);
    await notifyLateFee(updated, to);
  }
  return { ok: true, order: updated };
}

export type CancelQuote = { allowed: boolean; feeCents: number; reason?: string };

/**
 * Cancel rules for customers: free before a Runner accepts; after a Runner accepts and before pickup,
 * the late-cancel fee applies; after pickup the order cannot be canceled online.
 */
export function cancelQuote(order: Pick<OrderRow, "status">, settings: Pick<AppSettings, "late_cancel_fee_cents">): CancelQuote {
  if (OPEN_STATUSES.includes(order.status)) return { allowed: true, feeCents: 0 };
  if (order.status === "accepted") return { allowed: true, feeCents: settings.late_cancel_fee_cents };
  if (order.status === "canceled" || order.status === "no_show") return { allowed: false, feeCents: 0, reason: "This order is already canceled." };
  return { allowed: false, feeCents: 0, reason: `Your laundry is already picked up, so this order cannot be canceled online. Please email us at ${CONTACT_EMAIL}.` };
}

export async function cancelOrder(opts: { orderId: string; actorId: string | null; reason?: string | null; by: "customer" | "admin" }): Promise<TransitionResult> {
  const order = await loadOrder(opts.orderId);
  const settings = await getSettings();
  const quote = cancelQuote(order, settings);
  if (!quote.allowed && opts.by === "customer") return { ok: false, message: quote.reason ?? "This order cannot be canceled." };

  const label = opts.by === "customer" ? "Canceled by customer" : "Canceled by admin";
  const note = opts.reason ? `${label}: ${opts.reason}` : label;

  if (order.status === "accepted" && opts.by === "customer") {
    return applyLateFee(order, "canceled", opts.actorId, `${note} (late cancel fee)`);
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
  if (!updated) return { ok: false, message: "This order changed. Refresh and try again." };
  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to: "canceled", note, actorId: opts.actorId });
  return { ok: true, order: updated };
}

/**
 * Admin override: set any status (for corrections). Keeps timestamps and invoices consistent but sends
 * no customer email, since the admin is fixing records, not moving the order.
 */
export async function adminSetOrderStatus(opts: { orderId: string; actorId: string; to: OrderStatus; note?: string | null }): Promise<TransitionResult> {
  const order = await loadOrder(opts.orderId);
  if (order.status === opts.to) return { ok: true, order };
  const supabase = createServiceClient();
  const patch: Database["public"]["Tables"]["orders"]["Update"] = { status: opts.to };
  const ts = TIMESTAMP_FOR[opts.to];
  if (ts && !order[ts]) (patch as Record<string, unknown>)[ts] = new Date().toISOString();
  if (OPEN_STATUSES.includes(opts.to)) {
    patch.runner_id = null;
    patch.accepted_at = null;
  }
  // Admin cancel or no show without a late fee: nothing is owed, so clear the booking estimate.
  if ((opts.to === "canceled" || opts.to === "no_show") && order.late_cancel_fee_cents === 0) {
    patch.delivery_fee_cents = 0;
    patch.rush_fee_cents = 0;
    patch.specialty_items = [];
    patch.specialty_cents = 0;
    patch.total_cents = 0;
    patch.platform_fee_cents = 0;
    patch.runner_payout_cents = 0;
  }
  const { data: updated, error } = await supabase.from("orders").update(patch).eq("id", order.id).select("*").single();
  if (error || !updated) return { ok: false, message: error?.message ?? "Update failed" };
  await logOrderEvent({ orderId: order.id, eventType: "status_change", from: order.status, to: opts.to, note: opts.note ? `Admin: ${opts.note}` : "Admin override", actorId: opts.actorId });
  if (opts.to === "delivered") await ensureInvoice(updated);
  // Correcting an order to delivered or completed may make its Runner transfer due (only if the invoice is paid).
  if (opts.to === "delivered" || opts.to === "completed") await transferForOrder(order.id, { actorId: opts.actorId });
  return { ok: true, order: updated };
}

/**
 * Marks an invoice paid: by Stripe (the webhook, method "stripe") or by an admin for a payment received outside
 * Stripe (method "other"). A delivered order moves to completed, and the Runner's share is sent through Stripe
 * when the order is delivered (or the paid invoice is a late fee).
 */
export async function markInvoicePaid(opts: {
  invoiceId: string;
  actorId: string | null;
  method: Database["public"]["Enums"]["invoice_method"];
  reference?: string | null;
  stripe?: { sessionId: string; paymentIntentId: string | null; chargeId: string | null };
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
            stripe_checkout_session_id: opts.stripe.sessionId,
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
