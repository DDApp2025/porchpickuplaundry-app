import { NextResponse, type NextRequest } from "next/server";
import { requireRunner } from "@/lib/auth/session";
import { expressDashboardLink } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

/** Opens the Runner's Stripe Express dashboard (payouts, bank account, tax forms) with a one-time login link. */
export async function GET(request: NextRequest) {
  const { runner } = await requireRunner();
  if (!runner.stripe_account_id || !runner.stripe_details_submitted) {
    return NextResponse.redirect(new URL("/runner/profile/stripe/start", request.nextUrl.origin), 303);
  }
  try {
    return NextResponse.redirect(await expressDashboardLink(runner.stripe_account_id), 303);
  } catch (e) {
    console.error(`[stripe dashboard] runner ${runner.id}:`, e instanceof Error ? e.message : e);
    return NextResponse.redirect(
      new URL(`/runner/profile?error=${encodeURIComponent("We could not open your Stripe dashboard. Please try again in a minute.")}`, request.nextUrl.origin),
      303,
    );
  }
}
