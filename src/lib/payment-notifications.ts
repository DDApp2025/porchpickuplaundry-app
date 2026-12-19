import "server-only";
import { createElement } from "react";
import CustomerBookingPaymentReminder from "@/emails/customer-booking-payment-reminder";
import CustomerCardDeclined from "@/emails/customer-card-declined";
import CustomerOverpaymentRefund from "@/emails/customer-overpayment-refund";
import CustomerOrderCanceled from "@/emails/customer-order-canceled";
import CustomerPaymentReceipt from "@/emails/customer-payment-receipt";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { payUrl } from "@/lib/checkout";
import { sendEmail } from "@/lib/email/send";
import { firstNameOf, invoiceLines, invoiceNumber, orderUrl } from "@/lib/order-notifications";
import { orderNumber, type OrderRow } from "@/lib/orders";
import { receiptPageUrl, receiptPdfUrl } from "@/lib/payments";
import { formatCents } from "@/lib/pricing";
import { formatDate, windowLabel } from "@/lib/format";
import { buildReceipt } from "@/lib/receipt";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Emails the receipt of one succeeded payment, once: receipt_emailed_at is claimed with a conditional update
 * before sending, so the webhook and the receipt page cannot both send it.
 */
export async function sendPaymentReceipt(paymentId: string): Promise<void> {
  const supabase = createServiceClient();
  const { data: payment } = await supabase
    .from("payments")
    .update({ receipt_emailed_at: new Date().toISOString() })
    .eq("id", paymentId)
    .eq("status", "succeeded")
    .is("receipt_emailed_at", null)
    .select("*")
    .maybeSingle();
  if (!payment) return;
  const { data: order } = await supabase.from("orders").select("*").eq("id", payment.order_id).single();
  if (!order?.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  const receipt = await buildReceipt(order, payment, locale);
  await sendEmail({
    to: order.email,
    subject: t("subjReceipt", { amount: receipt.amount, order: receipt.orderNumber }),
    template: "customer-payment-receipt",
    relatedOrderId: order.id,
    react: createElement(CustomerPaymentReceipt, {
      firstName: firstNameOf(order.name, t("there")),
      orderNumber: receipt.orderNumber,
      amount: receipt.amount,
      paidAt: receipt.paidAt,
      card: receipt.card,
      kindLabel: receipt.kindLabel,
      booking: payment.kind === "booking",
      pickup: receipt.pickup,
      lines: receipt.lines.map((l) => ({ label: l.label, amount: l.amount })),
      backLine: receipt.backLine,
      note: receipt.note,
      pdfUrl: receiptPdfUrl(order.id, payment.id),
      receiptUrl: receiptPageUrl(order.id, payment.id),
      locale,
    }),
  });
}

/** More was paid than the order owes: the extra was refunded (refundOverpayment). */
export async function notifyOverpaymentRefund(order: OrderRow, refundCents: number, owed: number): Promise<void> {
  if (!order.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  await sendEmail({
    to: order.email,
    subject: t("subjOverpaymentRefund", { amount: formatCents(refundCents) }),
    template: "customer-overpayment-refund",
    relatedOrderId: order.id,
    react: createElement(CustomerOverpaymentRefund, {
      firstName: firstNameOf(order.name, t("there")),
      orderNumber: orderNumber(order.id),
      orderUrl: orderUrl(order.id),
      refundFormatted: formatCents(refundCents),
      owedFormatted: formatCents(owed),
      locale,
    }),
  });
}

/** The one reminder to finish paying a booking (sent by remindUnpaidBookings). */
export async function notifyFinishBooking(order: OrderRow, amountCents: number): Promise<void> {
  if (!order.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  await sendEmail({
    to: order.email,
    subject: t("subjFinishBooking"),
    template: "customer-booking-payment-reminder",
    relatedOrderId: order.id,
    react: createElement(CustomerBookingPaymentReminder, {
      firstName: firstNameOf(order.name, t("there")),
      orderNumber: orderNumber(order.id),
      pickupDate: formatDate(order.pickup_date, locale),
      windowLabel: windowLabel(order.window, locale),
      amountFormatted: formatCents(amountCents),
      payUrl: payUrl(order.id),
      locale,
    }),
  });
}

/** The saved card was declined for the difference at pickup: the customer is asked to pay it with another card. */
export async function notifyCardDeclined(order: OrderRow, dueCents: number, runnerFirstName: string, retriesLeft: number): Promise<void> {
  if (!order.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  await sendEmail({
    to: order.email,
    subject: t("subjCardDeclined", { amount: formatCents(dueCents) }),
    template: "customer-card-declined",
    relatedOrderId: order.id,
    react: createElement(CustomerCardDeclined, {
      firstName: firstNameOf(order.name, t("there")),
      runnerFirstName,
      orderUrl: orderUrl(order.id),
      payUrl: payUrl(order.id),
      invoiceNumber: invoiceNumber(order.id),
      lines: invoiceLines(order, locale),
      totalFormatted: formatCents(order.total_cents),
      dueFormatted: formatCents(dueCents),
      retriesLeft,
      locale,
    }),
  });
}

/** A canceled (or missed) pickup with its refund: the full payment, or everything above the fee kept. */
export async function notifyCanceledRefund(order: OrderRow, kind: "free" | "no_concierge" | "late_cancel" | "no_show", refundCents: number, feeCents: number | null): Promise<void> {
  if (!order.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  await sendEmail({
    to: order.email,
    subject:
      kind === "free" || kind === "no_concierge"
        ? t("subjCanceledRefund", { refund: formatCents(refundCents) })
        : t(kind === "late_cancel" ? "subjLateCancel" : "subjNoShow", { fee: formatCents(feeCents ?? 0) }),
    template: "customer-order-canceled",
    relatedOrderId: order.id,
    react: createElement(CustomerOrderCanceled, {
      firstName: firstNameOf(order.name, t("there")),
      orderUrl: orderUrl(order.id),
      orderNumber: orderNumber(order.id),
      kind,
      refundFormatted: formatCents(refundCents),
      feeFormatted: feeCents ? formatCents(feeCents) : null,
      locale,
    }),
  });
}
