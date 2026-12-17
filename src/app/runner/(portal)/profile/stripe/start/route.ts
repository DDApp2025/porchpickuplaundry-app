import { NextResponse, type NextRequest } from "next/server";
import { requireRunner } from "@/lib/auth/session";
import { isStripeConfigured } from "@/lib/stripe";
import { onboardingLink } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

function profile(request: NextRequest, key: "notice" | "error", message: string) {
  return NextResponse.redirect(new URL(`/runner/profile?${key}=${encodeURIComponent(message)}`, request.nextUrl.origin), 303);
}

/**
 * "Set up payouts with Stripe": creates the Runner's Stripe Express account on first use and sends them to
 * Stripe's onboarding. Stripe also sends Runners back here when an onboarding link has expired (refresh_url).
 * A plain link (GET) answered with a redirect, not a server action (see RUNLOG, blank-page fix).
 */
export async function GET(request: NextRequest) {
  const { runner } = await requireRunner();
  if (runner.status !== "approved") return profile(request, "error", "Payout setup opens once your application is approved.");
  if (!isStripeConfigured()) return profile(request, "error", "Payout setup is not available yet. Please try again later.");
  try {
    const url = await onboardingLink(runner);
    return NextResponse.redirect(url, 303);
  } catch (e) {
    console.error(`[stripe onboarding] runner ${runner.id}:`, e instanceof Error ? e.message : e);
    return profile(request, "error", "We could not reach Stripe. Please try again in a minute.");
  }
}
