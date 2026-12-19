import "server-only";
import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { estimatedReturn } from "@/lib/estimated-return";
import { formatDate, formatDateTime, windowLabel } from "@/lib/format";
import { invoiceNumber } from "@/lib/order-notifications";
import { orderViewTokenValid } from "@/lib/order-access";
import { orderNumber, type OrderRow } from "@/lib/orders";
import { loadPayments, paymentNet, type PaymentRow } from "@/lib/payments";
import { billedBags, formatCents, invoiceLineItems, orderRushPct, rushFee } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { TipRow } from "@/lib/tips";

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
};

export function brandName(brand: string | null): string | null {
  if (!brand) return null;
  return BRANDS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1);
}

/** "Visa ending in 4242" (Spanish "Visa terminada en 4242"), or null without a last four. */
export function cardLabel(p: Pick<PaymentRow, "card_brand" | "card_last4">, locale: Locale): string | null {
  if (!p.card_last4) return null;
  const t = translator(locale, "order");
  const brand = brandName(p.card_brand);
  return brand ? t("receiptCard", { brand, last4: p.card_last4 }) : t("receiptCardGeneric", { last4: p.card_last4 });
}

/** One line on when the laundry is back: delivered already, Rush same day, or about 24 hours after pickup. */
export function returnLine(order: OrderRow, locale: Locale): string | null {
  const t = translator(locale, "order");
  if (order.status === "delivered" || order.status === "completed") {
    return order.delivered_at ? t("receiptDelivered", { when: formatDate(order.delivered_at, locale) }) : null;
  }
  if (order.status === "canceled" || order.status === "no_show" || order.status === "awaiting_payment") return null;
  const ret = estimatedReturn(order, new Date(), locale);
  if (!ret) return null;
  return order.rush ? t("receiptBackRush", { when: ret }) : t("receiptBackBy", { when: ret });
}

export type ReceiptLine = { label: string; amount: string; strong?: boolean };

export type Receipt = {
  orderId: string;
  /** The payment's id, or the tip's id for a tip receipt. */
  paymentId: string;
  orderNumber: string;
  invoiceNumber: string;
  /** "tip": a tip for the Linen Concierge (its own charge, never part of the order's price). */
  kind: PaymentRow["kind"] | "tip";
  kindLabel: string;
  amount: string;
  amountCents: number;
  paidAt: string;
  card: string | null;
  refunded: string | null;
  lines: ReceiptLine[];
  pickup: string;
  customerName: string;
  address: string;
  backLine: string | null;
  stripeReceiptUrl: string | null;
  /** The note under a booking receipt: the difference at pickup goes on the same card. */
  note: string | null;
  /** What one bag is (LAUNCH_PLAN.md section 13 A), on every receipt that prices bags; null on a tip receipt. */
  bagDef: string | null;
};

/**
 * Everything a receipt shows for one succeeded payment, in `locale`: the receipt page, the PDF and the email
 * all use it, so they always agree.
 *   booking: the 2-bag minimum line (plus Rush) that was charged.
 *   pickup_extra and balance: the order's final lines, the order total, what was paid before and this payment.
 */
export async function buildReceipt(order: OrderRow, payment: PaymentRow, locale: Locale, allPayments?: PaymentRow[]): Promise<Receipt> {
  const t = translator(locale, "order");
  const settings = await getSettings();
  const lines: ReceiptLine[] = [];
  let note: string | null = null;
  if (payment.kind === "booking") {
    const min = settings.min_bags;
    const bagsCents = billedBags(min, min) * order.per_bag_cents;
    lines.push({ label: t("lineBagsMany", { count: min, price: formatCents(order.per_bag_cents) }), amount: formatCents(bagsCents) });
    if (order.rush) lines.push({ label: t("lineRush", { pct: orderRushPct(order) }), amount: formatCents(rushFee(bagsCents, orderRushPct(order))) });
    lines.push({ label: t("receiptKindBooking"), amount: formatCents(payment.amount_cents), strong: true });
    note = t("receiptFinalNote", { min });
  } else {
    const payments = allPayments ?? (await loadPayments(order.id));
    const before = payments
      .filter((p) => p.id !== payment.id && p.status === "succeeded" && new Date(p.paid_at ?? p.created_at) <= new Date(payment.paid_at ?? payment.created_at))
      .reduce((sum, p) => sum + p.amount_cents, 0);
    for (const l of invoiceLineItems(order, locale, settings.min_bags)) lines.push({ label: l.label, amount: formatCents(l.cents) });
    lines.push({ label: t("receiptOrderTotal"), amount: formatCents(order.total_cents), strong: true });
    if (before > 0) lines.push({ label: t("receiptPaidBefore"), amount: `-${formatCents(before)}` });
    lines.push({ label: t("receiptThisPayment"), amount: formatCents(payment.amount_cents), strong: true });
  }
  return {
    orderId: order.id,
    paymentId: payment.id,
    orderNumber: orderNumber(order.id),
    invoiceNumber: invoiceNumber(order.id),
    kind: payment.kind,
    kindLabel: t(payment.kind === "booking" ? "receiptKindBooking" : payment.kind === "pickup_extra" ? "receiptKindExtra" : "receiptKindBalance"),
    amount: formatCents(payment.amount_cents),
    amountCents: payment.amount_cents,
    paidAt: formatDateTime(payment.paid_at ?? payment.created_at, locale),
    card: cardLabel(payment, locale),
    refunded: payment.refunded_cents > 0 ? t("receiptRefunded", { amount: formatCents(payment.refunded_cents) }) : null,
    lines,
    pickup: `${formatDate(order.pickup_date, locale)}, ${windowLabel(order.window, locale)}`,
    customerName: order.name,
    address: `${order.street}, ${order.city} ${order.zip}`,
    backLine: returnLine(order, locale),
    stripeReceiptUrl: payment.receipt_url,
    note,
    bagDef: translator(locale, "common")("bagDef"),
  };
}

/**
 * The receipt of a tip: its own charge, shown as its own line, never part of the order's price. The note says
 * that 100% of it goes to the Linen Concierge.
 */
export async function buildTipReceipt(order: OrderRow, tip: TipRow, locale: Locale): Promise<Receipt> {
  const t = translator(locale, "order");
  const card = tip.card_last4 ? cardLabel({ card_brand: tip.card_brand, card_last4: tip.card_last4 }, locale) : null;
  return {
    orderId: order.id,
    paymentId: tip.id,
    orderNumber: orderNumber(order.id),
    invoiceNumber: invoiceNumber(order.id),
    kind: "tip",
    kindLabel: t("receiptKindTip"),
    amount: formatCents(tip.amount_cents),
    amountCents: tip.amount_cents,
    paidAt: formatDateTime(tip.paid_at ?? tip.created_at, locale),
    card,
    refunded: null,
    lines: [
      { label: t("receiptTipLine"), amount: formatCents(tip.amount_cents) },
      { label: t("receiptThisPayment"), amount: formatCents(tip.amount_cents), strong: true },
    ],
    pickup: `${formatDate(order.pickup_date, locale)}, ${windowLabel(order.window, locale)}`,
    customerName: order.name,
    address: `${order.street}, ${order.city} ${order.zip}`,
    backLine: returnLine(order, locale),
    stripeReceiptUrl: tip.receipt_url,
    note: t("tipAllYours"),
    bagDef: null,
  };
}

/** The order and one of its succeeded payments, or null. */
export async function loadReceiptRecords(orderId: string, paymentId: string): Promise<{ order: OrderRow; payment: PaymentRow } | null> {
  const supabase = createServiceClient();
  const [{ data: order }, { data: payment }] = await Promise.all([
    supabase.from("orders").select("*").eq("id", orderId).maybeSingle(),
    supabase.from("payments").select("*").eq("id", paymentId).eq("order_id", orderId).maybeSingle(),
  ]);
  if (!order || !payment || payment.status !== "succeeded") return null;
  return { order, payment };
}

export { paymentNet };

/** Whether the signed-in user may see this order: its customer (same email) or an admin. */
export async function signedInCanView(order: Pick<OrderRow, "email">): Promise<boolean> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  if (user.email && order.email && user.email.toLowerCase() === order.email.toLowerCase()) return true;
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return Boolean(isAdmin);
}

export type ReceiptAccess =
  /**
   * byLink: reached through a customer's link (a receipt link, the order's own link c, or Stripe's return), not only
   * by signing in. The link decides the view: the page's "View my order" then carries the customer's access.
   */
  | { kind: "ok"; order: OrderRow; payment: PaymentRow; byLink?: boolean }
  /** A tip's receipt (its own charge). */
  | { kind: "tip"; order: OrderRow; tip: TipRow; byLink?: boolean }
  | { kind: "confirming"; order: OrderRow; byLink?: boolean }
  | { kind: "denied" };

/**
 * Who may open a receipt, and which one:
 *   session_id from Stripe Checkout's return (a guest who just paid): that session's payment. If the webhook
 *     has not recorded it yet, the session is synced from Stripe now; still unpaid means "confirming".
 *   payment + t (the token in receipt emails and on the order page): that payment.
 *   payment alone, or nothing, for the signed-in customer or an admin: that payment, or the latest one.
 */
export async function resolveReceiptAccess(
  orderId: string,
  q: { session_id?: string; payment?: string; tip?: string; t?: string; c?: string },
): Promise<ReceiptAccess> {
  const supabase = createServiceClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return { kind: "denied" };
  // The customer's own order link (c) opens this order's receipts, like signing in as the customer.
  const byOrderLink = orderViewTokenValid(orderId, q.c);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (q.session_id && /^cs_[A-Za-z0-9_]+$/.test(q.session_id)) {
    const { data: byId } = await supabase.from("payments").select("*").eq("order_id", orderId).eq("stripe_checkout_session_id", q.session_id).maybeSingle();
    if (!byId) return resolveTipSession(order, q.session_id);
    let payment = byId;
    if (payment.status !== "succeeded") {
      try {
        const { syncPaymentSession } = await import("@/lib/payments");
        await syncPaymentSession(q.session_id);
      } catch (e) {
        console.error(`[receipt] session ${q.session_id}:`, e instanceof Error ? e.message : e);
      }
      const { data: again } = await supabase.from("payments").select("*").eq("id", payment.id).single();
      if (again) payment = again;
    }
    const { data: fresh } = await supabase.from("orders").select("*").eq("id", orderId).single();
    if (payment.status !== "succeeded") return { kind: "confirming", order: fresh ?? order, byLink: true };
    return { kind: "ok", order: fresh ?? order, payment, byLink: true };
  }

  if (q.tip && UUID.test(q.tip)) {
    const { tipReceiptTokenValid } = await import("@/lib/tips");
    const byLink = tipReceiptTokenValid(q.tip, q.t) || byOrderLink;
    const allowed = byLink || (await signedInCanView(order));
    if (!allowed) return { kind: "denied" };
    const { data: tip } = await supabase.from("tips").select("*").eq("id", q.tip).eq("order_id", orderId).eq("status", "succeeded").maybeSingle();
    return tip ? { kind: "tip", order, tip, byLink } : { kind: "denied" };
  }
  const { receiptTokenValid } = await import("@/lib/payments");
  if (q.payment && UUID.test(q.payment)) {
    const byLink = receiptTokenValid(q.payment, q.t) || byOrderLink;
    const allowed = byLink || (await signedInCanView(order));
    if (!allowed) return { kind: "denied" };
    const records = await loadReceiptRecords(orderId, q.payment);
    return records ? { kind: "ok", ...records, byLink } : { kind: "denied" };
  }
  if (byOrderLink || (await signedInCanView(order))) {
    const latest = (await loadPayments(orderId)).filter((p) => p.status === "succeeded").pop();
    if (latest) return { kind: "ok", order, payment: latest, byLink: byOrderLink };
  }
  return { kind: "denied" };
}

/**
 * Stripe Checkout's return for a tip paid with another card: the tip of that session. Recorded now if the webhook
 * has not done it yet; "confirming" while Stripe has not finished.
 */
async function resolveTipSession(order: OrderRow, sessionId: string): Promise<ReceiptAccess> {
  const supabase = createServiceClient();
  const { data: tip } = await supabase.from("tips").select("*").eq("order_id", order.id).eq("stripe_checkout_session_id", sessionId).maybeSingle();
  if (!tip) return { kind: "denied" };
  if (tip.status !== "succeeded") {
    try {
      const { syncTipSession } = await import("@/lib/tips");
      await syncTipSession(sessionId);
    } catch (e) {
      console.error(`[receipt] tip session ${sessionId}:`, e instanceof Error ? e.message : e);
    }
  }
  const { data: again } = await supabase.from("tips").select("*").eq("id", tip.id).single();
  if (!again || again.status !== "succeeded") return { kind: "confirming", order, byLink: true };
  return { kind: "tip", order, tip: again, byLink: true };
}
