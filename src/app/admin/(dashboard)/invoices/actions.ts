"use server";

import { createElement } from "react";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/send";
import { firstNameOf, invoiceNumber, orderUrl } from "@/lib/order-notifications";
import { logOrderEvent, markInvoicePaid } from "@/lib/orders";
import { daysBetween } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import CustomerPaymentReminder from "@/emails/customer-payment-reminder";

function back(formData: FormData, query: string): never {
  const filter = String(formData.get("filter") ?? "unpaid");
  revalidatePath("/admin/invoices");
  revalidatePath("/admin");
  redirect(`/admin/invoices?filter=${encodeURIComponent(filter)}&${query}`);
}

export async function markInvoicePaidAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const method = String(formData.get("method") ?? "");
  if (method !== "zelle" && method !== "venmo" && method !== "other") back(formData, `error=${encodeURIComponent("Choose how it was paid.")}`);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120) || null;
  const result = await markInvoicePaid({ invoiceId, actorId: profileId, method, reference });
  back(formData, result.ok ? `notice=${encodeURIComponent("Invoice marked paid.")}` : `error=${encodeURIComponent(result.message)}`);
}

export async function waiveInvoiceAction(formData: FormData) {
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
  if (error) back(formData, `error=${encodeURIComponent(error.message)}`);
  if (!invoice) back(formData, `error=${encodeURIComponent("That invoice is not unpaid.")}`);
  await logOrderEvent({
    orderId: invoice.order_id,
    eventType: "note",
    note: `Invoice of ${formatCents(invoice.amount_cents)} waived${reason ? `: ${reason}` : ""}`,
    actorId: profileId,
  });
  back(formData, `notice=${encodeURIComponent("Invoice waived.")}`);
}

export async function sendReminderAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const supabase = createServiceClient();
  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
  if (!invoice || invoice.status !== "unpaid") back(formData, `error=${encodeURIComponent("That invoice is not unpaid.")}`);
  const { data: order } = await supabase.from("orders").select("id, name, email").eq("id", invoice.order_id).single();
  if (!order?.email) back(formData, `error=${encodeURIComponent("This customer has no email address. Text them instead.")}`);

  const settings = await getSettings();
  const result = await sendEmail({
    to: order.email,
    subject: `Payment reminder: invoice ${invoiceNumber(order.id)}`,
    template: "customer-payment-reminder",
    relatedOrderId: order.id,
    react: createElement(CustomerPaymentReminder, {
      firstName: firstNameOf(order.name),
      orderUrl: orderUrl(order.id),
      invoiceNumber: invoiceNumber(order.id),
      totalFormatted: formatCents(invoice.amount_cents),
      daysOutstanding: daysBetween(new Date(invoice.created_at), new Date()),
      zelle: settings.payment_zelle,
      venmo: settings.payment_venmo,
    }),
  });
  if (result.status === "failed") back(formData, `error=${encodeURIComponent(`The reminder could not be sent: ${result.error ?? "unknown error"}`)}`);
  await supabase.from("invoices").update({ last_reminder_at: new Date().toISOString() }).eq("id", invoice.id);
  await logOrderEvent({ orderId: order.id, eventType: "note", note: "Payment reminder emailed", actorId: profileId });
  back(formData, `notice=${encodeURIComponent(`Reminder sent to ${order.email}.`)}`);
}
