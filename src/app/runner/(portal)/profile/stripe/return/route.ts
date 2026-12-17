import { NextResponse, type NextRequest } from "next/server";
import { requireRunner } from "@/lib/auth/session";
import { refreshRunnerStripe } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

/** Stripe sends the Runner here after onboarding. Reads their account status from Stripe and shows it. */
export async function GET(request: NextRequest) {
  const { runner } = await requireRunner();
  let key = "notice";
  let message = "Thanks. Stripe is checking your details.";
  try {
    const result = await refreshRunnerStripe(runner.id);
    if (!result.ok) {
      key = "error";
      message = result.message;
    } else if (result.ready) {
      message = "Payouts are set up with Stripe. You can accept orders now.";
    } else if (result.requirements.length) {
      message = "Stripe still needs a few details. Press Continue Stripe setup to finish.";
    }
  } catch (e) {
    console.error(`[stripe return] runner ${runner.id}:`, e instanceof Error ? e.message : e);
    key = "error";
    message = "We could not reach Stripe to check your setup. Please reload this page in a minute.";
  }
  return NextResponse.redirect(new URL(`/runner/profile?${key}=${encodeURIComponent(message)}`, request.nextUrl.origin), 303);
}
