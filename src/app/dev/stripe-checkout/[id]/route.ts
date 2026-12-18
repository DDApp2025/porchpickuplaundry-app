import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { formatCents } from "@/lib/pricing";
import { isStripeMock, stripeMockControls } from "@/lib/stripe";
import { handleStripeEvent } from "@/lib/stripe-webhook";
import { createServiceClient } from "@/lib/supabase/service";
import { esc, mockPage, notFound } from "../../mock-page";

export const dynamic = "force-dynamic";

const SESSION = /^cs_mock_[A-Za-z0-9]+$/;

async function load(id: string) {
  const supabase = createServiceClient();
  const { data: invoice } = await supabase.from("invoices").select("id, order_id, amount_cents, status").eq("stripe_checkout_session_id", id).maybeSingle();
  if (invoice) return invoice;
  // Upfront card payments (booking or balance) keep their session on the payment.
  const { data: payment } = await supabase.from("payments").select("id, order_id, amount_cents, status").eq("stripe_checkout_session_id", id).maybeSingle();
  return payment ? { ...payment, status: payment.status === "succeeded" ? "paid" : "unpaid" } : null;
}

/**
 * Mock Stripe Checkout page (STRIPE_MOCK=1 only; 404 otherwise). The mock Checkout session URL points here.
 * "Pay (test)" pays by card and "Pay by bank account (test)" starts a US bank account (ACH) payment; each sends
 * checkout.session.completed through the same handler the real webhook uses. While a bank payment is processing,
 * the page offers "Bank payment clears (test)" and "Bank payment fails (test)", which send
 * checkout.session.async_payment_succeeded or async_payment_failed.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isStripeMock()) return notFound();
  const { id } = await params;
  if (!SESSION.test(id)) return notFound();
  const invoice = await load(id);
  const session = stripeMockControls.session(id);
  if (!invoice && !session) return notFound();
  const amount = session?.amount ?? invoice?.amount_cents ?? 0;
  const name = session?.name || "Laundry order";
  const cancel = session?.cancel_url || (invoice ? `${env.appUrl}/order/${invoice.order_id}` : env.appUrl);
  return mockPage(
    "Mock Stripe Checkout",
    `<h1>Porch Pickup Laundry</h1>
<p>${esc(name)}</p>
<p class="amount" data-testid="mock-checkout-amount">${esc(formatCents(amount))}</p>
${session?.email ? `<p>Receipt to ${esc(session.email)}</p>` : ""}
${invoice?.status === "paid" ? "<p>This invoice is already paid.</p>" : ""}
${
  session?.expired && !session.paid
    ? `<p data-testid="mock-session-expired">This Checkout Session has expired.</p>
<form method="post"><input type="hidden" name="method" value="card-late"><button type="submit">Payment lands anyway (test)</button></form>`
    : session?.bank === "processing"
    ? `<p data-testid="mock-bank-processing">Bank payment processing.</p>
<form method="post"><input type="hidden" name="method" value="bank-succeeded"><button type="submit">Bank payment clears (test)</button></form>
<p></p>
<form method="post"><input type="hidden" name="method" value="bank-failed"><button type="submit">Bank payment fails (test)</button></form>`
    : `<form method="post"><input type="hidden" name="method" value="card"><button type="submit">Pay (test)</button></form>${
        session?.methods?.includes("us_bank_account")
          ? `
<p></p>
<form method="post"><input type="hidden" name="method" value="bank"><button type="submit">Pay by bank account (test)</button></form>`
          : ""
      }`
}
<p><a href="${esc(cancel)}">Cancel and go back</a></p>`,
  );
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isStripeMock()) return notFound();
  const { id } = await params;
  if (!SESSION.test(id)) return notFound();
  const invoice = await load(id);
  const known = stripeMockControls.session(id);
  if (!invoice && !known) return notFound();
  const method = String((await request.formData()).get("method") ?? "card");
  // Stripe refuses to pay an expired session. "card-late" is the race the app must survive: a payment that
  // went through just as the app expired the session (tests of the automatic refund of an overpayment).
  if (known?.expired && !known.paid && method !== "card-late") {
    return mockPage("Mock Stripe Checkout", `<p data-testid="mock-session-expired">This Checkout Session has expired.</p>`, 409);
  }
  if (method === "bank-succeeded" || method === "bank-failed") {
    const settled = stripeMockControls.settleBankPayment(id, method === "bank-succeeded" ? "succeeded" : "failed");
    if (!settled) return mockPage("Mock Stripe Checkout", "<p>No bank payment is processing for this session.</p>", 409);
    await handleStripeEvent(settled);
    const orderId = known?.metadata.order_id ?? invoice?.order_id;
    return NextResponse.redirect(orderId ? `${env.appUrl}/order/${orderId}` : env.appUrl, 303);
  }
  const successUrl = known?.success_url || `${env.appUrl}/order/${invoice!.order_id}/pay/done?session_id={CHECKOUT_SESSION_ID}`;
  const event = stripeMockControls.paySession(id, {
    amount: invoice?.amount_cents ?? known!.amount,
    metadata: known?.metadata ?? { order_id: invoice!.order_id, invoice_id: invoice!.id },
    success_url: successUrl,
  }, method === "bank" ? "bank" : "card");
  await handleStripeEvent(event);
  return NextResponse.redirect(successUrl.replace("{CHECKOUT_SESSION_ID}", id), 303);
}
