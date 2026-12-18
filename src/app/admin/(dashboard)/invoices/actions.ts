import "server-only";

import { createElement } from "react";
import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/send";
import { payUrl } from "@/lib/checkout";
import { firstNameOf, invoiceNumber, orderUrl } from "@/lib/order-notifications";
import { logOrderEvent, markInvoicePaid } from "@/lib/orders";
import { daysBetween } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";
import CustomerPaymentReminder from "@/emails/customer-payment-reminder";
import { netPaidCents } from "@/lib/payments";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";


/**
 * Escape hatch for a payment received outside Stripe (for example cash or a check): the admin records it with
 * a note, method "other". Stripe payments are recorded automatically by the webhook. The Linen Concierge's share is
 * then sent through Stripe from the platform balance.
 */
export async function markInvoicePaidAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const invoiceId = String(formData.get("invoice_id") ?? "");
    const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);
    if (!reference) fail("Write how it was paid (for example: cash, check 1042).");
    const result = await markInvoicePaid({ invoiceId, actorId: profileId, method: "other", reference });
    if (result.ok) succeed("Invoice marked paid outside Stripe.");
    fail(result.message);
  });
}

export async function waiveInvoiceAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const invoiceId = String(formData.get("invoice_id") ?? "");
    const reason = String(formData.get("reason") ?? "").trim().slice(0, 300) || null;
    const supabase = createServiceClient();
    const { data: invoice, error } = await supabase
      .from("invoices")
      .update({ status: "waived", reference: reason })
      .eq("id", invoiceId)
      .eq("status", "unpaid")
      .select("order_id, amount_cents")
      .maybeSingle();
    if (error) fail(error.message);
    if (!invoice) fail("That invoice is not unpaid.");
    await logOrderEvent({
      orderId: invoice.order_id,
      eventType: "note",
      note: `Invoice of ${formatCents(invoice.amount_cents)} waived${reason ? `: ${reason}` : ""}`,
      actorId: profileId,
    });
    succeed("Invoice waived.");
  });
}

export async function sendReminderAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const invoiceId = String(formData.get("invoice_id") ?? "");
    const supabase = createServiceClient();
    const { data: invoice } = await supabase.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
    if (!invoice || invoice.status !== "unpaid") fail("That invoice is not unpaid.");
    if (invoice.bank_payment_pending_since) fail("The customer already paid by bank account; Stripe is waiting for the bank to clear it.");
    const { data: order } = await supabase.from("orders").select("id, name, email, language").eq("id", invoice.order_id).single();
    if (!order?.email) fail("This customer has no email address. Text them instead.");

    // The reminder goes out in the language the order was booked in (the admin screen stays English).
    const locale = toLocale(order.language);
    const t = translator(locale, "email");

    const result = await sendEmail({
      to: order.email,
      subject: t("subjReminder", { invoice: invoiceNumber(order.id) }),
      template: "customer-payment-reminder",
      relatedOrderId: order.id,
      react: createElement(CustomerPaymentReminder, {
        firstName: firstNameOf(order.name, t("there")),
        orderUrl: orderUrl(order.id),
        payUrl: payUrl(order.id),
        invoiceNumber: invoiceNumber(order.id),
        // What is still due: the invoice less any card payments already made (upfront payments).
        totalFormatted: formatCents(Math.max(0, invoice.amount_cents - (await netPaidCents(order.id)))),
        daysOutstanding: daysBetween(new Date(invoice.created_at), new Date()),
        locale,
      }),
    });
    if (result.status === "failed") fail(`The reminder could not be sent: ${result.error ?? "unknown error"}`);
    await supabase.from("invoices").update({ last_reminder_at: new Date().toISOString() }).eq("id", invoice.id);
    await logOrderEvent({ orderId: order.id, eventType: "note", note: "Payment reminder emailed", actorId: profileId });
    succeed(`Reminder sent to ${order.email}.`);
  });
}
