import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/i18n/server";
import { requireRunner } from "@/lib/auth/session";
import { isStripeConfigured } from "@/lib/stripe";
import { onboardingLink } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

function backToPortal(request: NextRequest, key: "notice" | "error", message: string) {
  return NextResponse.redirect(new URL(`/concierge?${key}=${encodeURIComponent(message)}`, request.nextUrl.origin), 303);
}

/**
 * "Add your bank account": creates the Linen Concierge's Stripe Express account on first use and sends them to
 * Stripe's onboarding. Stripe also sends Linen Concierges back here when an onboarding link has expired (refresh_url).
 * A plain link (GET) answered with a redirect, not a server action (see RUNLOG, blank-page fix).
 */
export async function GET(request: NextRequest) {
  const { runner } = await requireRunner();
  const t = await getT("runner");
  if (runner.status !== "approved") return backToPortal(request, "error", t("stripeNotApproved"));
  if (!isStripeConfigured()) return backToPortal(request, "error", t("stripeNotAvailable"));
  try {
    const url = await onboardingLink(runner);
    return NextResponse.redirect(url, 303);
  } catch (e) {
    console.error(`[stripe onboarding] runner ${runner.id}:`, e instanceof Error ? e.message : e);
    return backToPortal(request, "error", t("stripeUnreachable"));
  }
}
