import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/i18n/server";
import { requireRunner } from "@/lib/auth/session";
import { expressDashboardLink } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

/** Opens the Linen Concierge's Stripe Express dashboard (payouts, bank account, tax forms) with a one-time login link. */
export async function GET(request: NextRequest) {
  const { runner } = await requireRunner();
  if (!runner.stripe_account_id || !runner.stripe_details_submitted) {
    return NextResponse.redirect(new URL("/concierge/profile/stripe/start", request.nextUrl.origin), 303);
  }
  try {
    return NextResponse.redirect(await expressDashboardLink(runner.stripe_account_id), 303);
  } catch (e) {
    const t = await getT("runner");
    console.error(`[stripe dashboard] runner ${runner.id}:`, e instanceof Error ? e.message : e);
    return NextResponse.redirect(
      new URL(`/concierge/profile?error=${encodeURIComponent(t("stripeDashboardError"))}`, request.nextUrl.origin),
      303,
    );
  }
}
