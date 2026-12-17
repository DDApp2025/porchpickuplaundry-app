import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { isStripeMock } from "@/lib/stripe";
import { esc, mockPage, notFound } from "../../mock-page";

export const dynamic = "force-dynamic";

/** Mock Stripe Express dashboard (STRIPE_MOCK=1 only; 404 otherwise). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ account: string }> }) {
  if (!isStripeMock()) return notFound();
  const { account } = await params;
  if (!/^acct_[A-Za-z0-9_]+$/.test(account)) return notFound();
  return mockPage(
    "Mock Stripe Express dashboard",
    `<h1>Stripe Express dashboard</h1><p>Account ${esc(account)}. The real dashboard shows payouts, the bank account and tax forms.</p>
<p><a href="${esc(env.appUrl)}/concierge/profile">Back to Porch Pickup Laundry</a></p>`,
  );
}
