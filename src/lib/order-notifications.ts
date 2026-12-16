import "server-only";
import { createElement } from "react";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { formatDate, windowLabel } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import CustomerOrderAccepted from "@/emails/customer-order-accepted";
import CustomerOrderDeliveredInvoice from "@/emails/customer-order-delivered-invoice";
import CustomerOrderOutForDelivery from "@/emails/customer-order-out-for-delivery";
import CustomerOrderPickedUp from "@/emails/customer-order-picked-up";

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type OrderStatus = Database["public"]["Enums"]["order_status"];

export function firstNameOf(name: string | null | undefined) {
  return String(name ?? "").trim().split(/\s+/)[0] || "there";
}

export function orderUrl(orderId: string) {
  return `${env.appUrl}/order/${orderId}`;
}

export function invoiceNumber(orderId: string) {
  return `PPL-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

/** Line items for an invoice, built from the order's stored prices. */
export function invoiceLines(order: OrderRow): { label: string; amount: string }[] {
  if (order.late_cancel_fee_cents > 0) return [{ label: "Late cancel fee", amount: formatCents(order.late_cancel_fee_cents) }];
  const bags = order.actual_bags ?? order.estimated_bags;
  const lines = [{ label: `${bags} bag${bags === 1 ? "" : "s"} at ${formatCents(order.per_bag_cents)}`, amount: formatCents(bags * order.per_bag_cents) }];
  if (order.delivery_fee_cents > 0) lines.push({ label: "Under 2 bag delivery fee", amount: formatCents(order.delivery_fee_cents) });
  return lines;
}

async function runnerFirstName(runnerId: string | null) {
  if (!runnerId) return "your Runner";
  const supabase = createServiceClient();
  const { data } = await supabase.from("runners").select("name").eq("id", runnerId).maybeSingle();
  return firstNameOf(data?.name);
}

/**
 * Customer emails on status changes: ACCEPTED, PICKED_UP, OUT_FOR_DELIVERY, DELIVERED (with invoice).
 * Orders without an email address are skipped.
 */
export async function notifyOrderStatus(order: OrderRow, to: OrderStatus) {
  if (!order.email) return;
  const common = { firstName: firstNameOf(order.name), orderUrl: orderUrl(order.id) };

  if (to === "accepted") {
    await sendEmail({
      to: order.email,
      subject: "A Runner accepted your laundry pickup",
      template: "customer-order-accepted",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderAccepted, {
        ...common,
        runnerFirstName: await runnerFirstName(order.runner_id),
        pickupDate: formatDate(order.pickup_date),
        windowLabel: windowLabel(order.window),
      }),
    });
  } else if (to === "picked_up") {
    await sendEmail({
      to: order.email,
      subject: "We picked up your laundry",
      template: "customer-order-picked-up",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderPickedUp, {
        ...common,
        runnerFirstName: await runnerFirstName(order.runner_id),
        bags: order.actual_bags ?? order.estimated_bags,
        totalFormatted: formatCents(order.total_cents),
      }),
    });
  } else if (to === "out_for_delivery") {
    await sendEmail({
      to: order.email,
      subject: "Your laundry is on its way back",
      template: "customer-order-out-for-delivery",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderOutForDelivery, { ...common, runnerFirstName: await runnerFirstName(order.runner_id) }),
    });
  } else if (to === "delivered") {
    const settings = await getSettings();
    await sendEmail({
      to: order.email,
      subject: `Your laundry is delivered: invoice ${invoiceNumber(order.id)}`,
      template: "customer-order-delivered-invoice",
      relatedOrderId: order.id,
      react: createElement(CustomerOrderDeliveredInvoice, {
        ...common,
        invoiceNumber: invoiceNumber(order.id),
        lines: invoiceLines(order),
        totalFormatted: formatCents(order.total_cents),
        zelle: settings.payment_zelle,
        venmo: settings.payment_venmo,
      }),
    });
  }
}
