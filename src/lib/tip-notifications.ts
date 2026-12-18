import "server-only";
import { createElement } from "react";
import CustomerPaymentReceipt from "@/emails/customer-payment-receipt";
import RunnerTipReceived from "@/emails/runner-tip-received";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { firstNameOf } from "@/lib/order-notifications";
import { orderNumber } from "@/lib/orders";
import { formatCents } from "@/lib/pricing";
import { buildTipReceipt } from "@/lib/receipt";
import { createServiceClient } from "@/lib/supabase/service";
import { tipReceiptPageUrl, tipReceiptPdfUrl } from "@/lib/tips";

/**
 * Emails the customer the receipt of their tip, once (receipt_emailed_at is claimed first, so the webhook and the
 * receipt page cannot both send it). Same receipt as every other charge, with the tip as its own line.
 */
export async function sendTipReceipt(tipId: string): Promise<void> {
  const supabase = createServiceClient();
  const { data: tip } = await supabase
    .from("tips")
    .update({ receipt_emailed_at: new Date().toISOString() })
    .eq("id", tipId)
    .eq("status", "succeeded")
    .is("receipt_emailed_at", null)
    .select("*")
    .maybeSingle();
  if (!tip) return;
  const { data: order } = await supabase.from("orders").select("*").eq("id", tip.order_id).single();
  if (!order?.email) return;
  const locale = toLocale(order.language);
  const t = translator(locale, "email");
  const receipt = await buildTipReceipt(order, tip, locale);
  await sendEmail({
    to: order.email,
    subject: t("subjTipReceipt", { amount: receipt.amount, order: receipt.orderNumber }),
    template: "customer-tip-receipt",
    relatedOrderId: order.id,
    react: createElement(CustomerPaymentReceipt, {
      firstName: firstNameOf(order.name, t("there")),
      orderNumber: receipt.orderNumber,
      amount: receipt.amount,
      paidAt: receipt.paidAt,
      card: receipt.card,
      kindLabel: receipt.kindLabel,
      booking: false,
      tip: true,
      pickup: receipt.pickup,
      lines: receipt.lines.map((l) => ({ label: l.label, amount: l.amount })),
      backLine: null,
      note: receipt.note,
      pdfUrl: tipReceiptPdfUrl(order.id, tip.id),
      receiptUrl: tipReceiptPageUrl(order.id, tip.id),
      locale,
    }),
  });
}

/** Tells the Linen Concierge "You received a $X tip." once (runner_emailed_at is claimed first). */
export async function notifyRunnerTip(tipId: string): Promise<void> {
  const supabase = createServiceClient();
  const { data: tip } = await supabase
    .from("tips")
    .update({ runner_emailed_at: new Date().toISOString() })
    .eq("id", tipId)
    .eq("status", "succeeded")
    .is("runner_emailed_at", null)
    .select("*")
    .maybeSingle();
  if (!tip?.runner_id) return;
  const [{ data: runner }, { data: order }] = await Promise.all([
    supabase.from("runners").select("id, name, email, language").eq("id", tip.runner_id).maybeSingle(),
    supabase.from("orders").select("id, name").eq("id", tip.order_id).single(),
  ]);
  if (!runner?.email || !order) return;
  const locale = toLocale(runner.language);
  const t = translator(locale, "email");
  const amount = formatCents(tip.amount_cents);
  await sendEmail({
    to: runner.email,
    subject: t("tipRunnerSubject", { amount }),
    template: "runner-tip-received",
    relatedOrderId: order.id,
    relatedRunnerId: runner.id,
    react: createElement(RunnerTipReceived, {
      firstName: firstNameOf(runner.name, t("there")),
      amount,
      orderNumber: orderNumber(order.id),
      customerFirstName: firstNameOf(order.name, t("yourCustomer")),
      orderUrl: `${env.appUrl}/concierge/order/${order.id}`,
      locale,
    }),
  });
}
