import type { NextRequest } from "next/server";
import { isStripeMock } from "@/lib/stripe";
import { esc, mockPage, notFound } from "../../mock-page";

export const dynamic = "force-dynamic";

/** Mock of Stripe's hosted receipt page (STRIPE_MOCK=1 only; 404 otherwise). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ charge: string }> }) {
  if (!isStripeMock()) return notFound();
  const { charge } = await params;
  if (!/^ch_[A-Za-z0-9_]+$/.test(charge)) return notFound();
  return mockPage("Mock Stripe receipt", `<h1>Receipt from Porch Pickup Laundry</h1><p>Charge ${esc(charge)}. The real Stripe receipt lists the amount, date and payment method.</p>`);
}
