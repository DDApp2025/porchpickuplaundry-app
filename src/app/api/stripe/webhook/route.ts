import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe, webhookSecrets } from "@/lib/stripe";
import { handleStripeEvent } from "@/lib/stripe-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe webhook endpoint: https://app.porchpickuplaundry.com/api/stripe/webhook
 * Events used: checkout.session.completed, checkout.session.async_payment_succeeded and
 * checkout.session.async_payment_failed (bank payments), payment_intent.succeeded and payment_intent.payment_failed (the
 * backup for an off-session card charge whose answer was lost; matched by metadata.payment_id), all from the platform
 * account endpoint, secret STRIPE_WEBHOOK_SECRET; and account.updated (from the connected accounts endpoint,
 * secret STRIPE_CONNECT_WEBHOOK_SECRET). The signature is checked against the raw body with each secret.
 * Answers 400 for a bad signature, 500 when processing failed (Stripe then retries), 200 otherwise.
 */
export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing Stripe-Signature header" }, { status: 400 });
  const secrets = webhookSecrets();
  if (!secrets.length) {
    console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET is not set");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const payload = await request.text();
  const stripe = getStripe();
  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = stripe.webhooks.constructEvent(payload, signature, secret);
      break;
    } catch {
      // Try the next secret.
    }
  }
  if (!event) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });

  try {
    const result = await handleStripeEvent(event);
    console.log(`[stripe webhook] ${event.type} ${event.id}: ${result}`);
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error(`[stripe webhook] ${event.type} ${event.id} failed:`, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
