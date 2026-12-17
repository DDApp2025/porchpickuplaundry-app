import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/i18n/server";
import { requireRunner } from "@/lib/auth/session";
import { refreshRunnerStripe } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

/** Stripe sends the Linen Concierge here after onboarding. Reads their account status from Stripe and shows it. */
export async function GET(request: NextRequest) {
  const { runner } = await requireRunner();
  const t = await getT("runner");
  let key = "notice";
  let message = t("stripeChecking");
  try {
    const result = await refreshRunnerStripe(runner.id);
    if (!result.ok) {
      key = "error";
      message = result.message;
    } else if (result.ready) {
      message = t("stripeReadyNow");
    } else if (result.requirements.length) {
      message = t("stripeNeedsMore");
    }
  } catch (e) {
    console.error(`[stripe return] runner ${runner.id}:`, e instanceof Error ? e.message : e);
    key = "error";
    message = t("stripeCheckFailed");
  }
  return NextResponse.redirect(new URL(`/concierge?${key}=${encodeURIComponent(message)}`, request.nextUrl.origin), 303);
}
