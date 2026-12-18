import "server-only";
import { createElement } from "react";
import { payUrl } from "@/lib/checkout";
import { sendEmail } from "@/lib/email/send";
import { customerOrderUrl } from "@/lib/order-access";
import { formatDate, windowLabel } from "@/lib/format";
import { formatCents, invoiceLineItems } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import CustomerLateFee from "@/emails/customer-late-fee";
import CustomerOrderAccepted from "@/emails/customer-order-accepted";
import CustomerOrderDeliveredInvoice from "@/emails/customer-order-delivered-invoice";
import CustomerOrderOutForDelivery from "@/emails/customer-order-out-for-delivery";
import CustomerOrderPickedUp from "@/emails/customer-order-picked-up";
import { rushReturnLabel } from "@/lib/rush";
import { toLocale, type Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type OrderStatus = Database["public"]["Enums"]["order_status"];

/** First word of a name. Emails pass a translated fallback for a blank name ("there" in English). */
export function firstNameOf(name: string | null | undefined, fallback = "there") {
  return String(name ?? "").trim().split(/\s+/)[0] || fallback;
}

/** The customer's order page, carrying the customer's own access (c), so it opens the customer view on any device. */
export function orderUrl(orderId: string) {
  return customerOrderUrl(orderId);
}

export function invoiceNumber(orderId: string) {
  return `PPL-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

/** Line items for an invoice, built from the order's stored prices (bags, delivery fee, specialty items, rush). */
export function invoiceLines(order: OrderRow, locale: Locale = "en"): { label: string; amount: string }[] {
  return invoiceLineItems(order, locale).map((l) => ({ label: l.label, amount: formatCents(l.cents) }));
}

async function runnerFirstName(runnerId: string | null, locale: Locale) {
  if (!runnerId) return translator(locale, "email")("yourRunner");
  const supabase = createServiceClient();
  const { data } = await supabase.from("runners").select("name").eq("id", runnerId).maybeSingle();
  return firstNameOf(data?.name);
}

/**
 * Customer emails on status changes: ACCEPTED, PICKED_UP (final total, paid by the booking payment and any
 * extra charged to the saved card),
 * OUT_FOR_DELIVERY, DELIVERED (invoice, marked paid or with the Pay link).
 * Orders without an email address are skipped.
 */
export async function notifyOrderStatus(order: OrderRow, to: OrderStatus, opts: { extraCents?: number; payLink?: boolean } = {}) {
  if (!order.email) return;
  // Each customer email goes out in the language the order was booked in.
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  const common = { firstName: firstNameOf(order.name, t("there")), orderUrl: orderUrl(order.id), locale };

  if (to === "accepted") {
    await sendEmail({
      to: order.email,
      subject: t("subjAccepted"),
      template: "customer-order-accepted",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderAccepted, {
        ...common,
        runnerFirstName: await runnerFirstName(order.runner_id, locale),
        pickupDate: formatDate(order.pickup_date, locale),
        windowLabel: windowLabel(order.window, locale),
      }),
    });
  } else if (to === "picked_up") {
    await sendEmail({
      to: order.email,
      subject: t("subjPickedUp", { total: formatCents(order.total_cents) }),
      template: "customer-order-picked-up",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderPickedUp, {
        ...common,
        invoiceNumber: invoiceNumber(order.id),
        runnerFirstName: await runnerFirstName(order.runner_id, locale),
        bags: order.actual_bags ?? order.estimated_bags,
        lines: invoiceLines(order, locale),
        totalFormatted: formatCents(order.total_cents),
        extraFormatted: opts.extraCents && opts.extraCents > 0 ? formatCents(opts.extraCents) : null,
        payUrl: opts.payLink ? payUrl(order.id) : null,
        rushReturn: order.rush ? rushReturnLabel(order.pickup_date, new Date(), locale) : null,
      }),
    });
  } else if (to === "out_for_delivery") {
    await sendEmail({
      to: order.email,
      subject: t("subjOutForDelivery"),
      template: "customer-order-out-for-delivery",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderOutForDelivery, { ...common, runnerFirstName: await runnerFirstName(order.runner_id, locale) }),
    });
  } else if (to === "delivered") {
    const supabase = createServiceClient();
    const { data: invoice } = await supabase.from("invoices").select("status, amount_cents").eq("order_id", order.id).maybeSingle();
    const paid = invoice?.status === "paid";
    await sendEmail({
      to: order.email,
      subject: t(paid ? "subjDeliveredPaid" : "subjDelivered", { invoice: invoiceNumber(order.id) }),
      template: "customer-order-delivered-invoice",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderDeliveredInvoice, {
        ...common,
        payUrl: payUrl(order.id),
        invoiceNumber: invoiceNumber(order.id),
        lines: invoiceLines(order, locale),
        totalFormatted: formatCents(invoice?.amount_cents ?? order.total_cents),
        paid,
        // "Add a tip for your Linen Concierge": opens the order page's tip box, with the tipping code so the customer
        // can tip without signing in (the code stops working when the 7-day tip window closes).
        tipUrl: order.runner_id ? await deliveredTipUrl(order.id) : null,
      }),
    });
  }
}

/** Emails the customer the late cancel or missed pickup fee with the Stripe Pay link. */
export async function notifyLateFee(order: OrderRow, kind: "canceled" | "no_show") {
  if (!order.email || order.total_cents <= 0) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  await sendEmail({
    to: order.email,
    subject: t(kind === "canceled" ? "subjLateCancel" : "subjNoShow", { fee: formatCents(order.total_cents) }),
    template: "customer-late-fee",
    relatedOrderId: order.id,
    react: createElement(CustomerLateFee, {
      firstName: firstNameOf(order.name, t("there")),
      orderUrl: orderUrl(order.id),
      payUrl: payUrl(order.id),
      invoiceNumber: invoiceNumber(order.id),
      kind: kind === "canceled" ? "late_cancel" : "no_show",
      feeFormatted: formatCents(order.total_cents),
      locale,
    }),
  });
}

/**
 * The order page link for the "Add a tip" button: carries the tipping code of the order's latest card payment, bound
 * to the stored delivery time (read back here, so the code matches the one the order page checks). An order with no
 * card payment (booked before upfront payments) gets the plain link: the customer signs in to tip.
 */
async function deliveredTipUrl(orderId: string): Promise<string> {
  const supabase = createServiceClient();
  const [{ data: fresh }, { data: pay }] = await Promise.all([
    supabase.from("orders").select("status, delivered_at").eq("id", orderId).single(),
    supabase.from("payments").select("id").eq("order_id", orderId).eq("status", "succeeded").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { tipAccessFor, tipAccessQuery } = await import("@/lib/tips");
  const access = fresh && pay ? tipAccessFor(fresh, pay.id) : null;
  const query = tipAccessQuery(access);
  return customerOrderUrl(orderId, query ? `?${query.slice(1)}#tip` : "#tip");
}
