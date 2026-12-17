import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { isStripeMock, stripeMockControls } from "@/lib/stripe";
import { handleStripeEvent } from "@/lib/stripe-webhook";
import { esc, mockPage, notFound } from "../../mock-page";

export const dynamic = "force-dynamic";

const ACCOUNT = /^acct_[A-Za-z0-9_]+$/;

/** Only links back into this app. */
function ownUrl(value: string | null, fallback: string) {
  return value && value.startsWith(`${env.appUrl}/`) ? value : fallback;
}

/**
 * Mock Stripe Connect onboarding (STRIPE_MOCK=1 only; 404 otherwise). The mock Account Link points here.
 * "Finish onboarding (test)" makes the account ready and sends account.updated through the webhook handler.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ account: string }> }) {
  if (!isStripeMock()) return notFound();
  const { account } = await params;
  if (!ACCOUNT.test(account)) return notFound();
  const sp = request.nextUrl.searchParams;
  const returnUrl = ownUrl(sp.get("return_url"), `${env.appUrl}/concierge/profile/stripe/return`);
  const refreshUrl = ownUrl(sp.get("refresh_url"), `${env.appUrl}/concierge/profile`);
  return mockPage(
    "Mock Stripe onboarding",
    `<h1>Set up payouts for Porch Pickup Laundry</h1>
<p>Stripe would ask for your bank account, the last 4 digits of your SSN and other tax details here.</p>
<p>Account ${esc(account)}</p>
<form method="post"><input type="hidden" name="return_url" value="${esc(returnUrl)}"><button type="submit">Finish onboarding (test)</button></form>
<p><a href="${esc(refreshUrl)}">Leave without finishing</a></p>`,
  );
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ account: string }> }) {
  if (!isStripeMock()) return notFound();
  const { account } = await params;
  if (!ACCOUNT.test(account)) return notFound();
  const form = await request.formData();
  const returnUrl = ownUrl(String(form.get("return_url") ?? ""), `${env.appUrl}/concierge/profile/stripe/return`);
  stripeMockControls.completeOnboarding(account);
  await handleStripeEvent(stripeMockControls.accountEvent(account));
  return NextResponse.redirect(returnUrl, 303);
}
