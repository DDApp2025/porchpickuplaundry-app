import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { createBooking, readBookingFields } from "@/lib/bookings";
import { readFormBody } from "@/lib/cors";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Robert, rule 8: an admin's real paid test booking, allowed while the public form shows the waitlist. Admins only
 * (requireAdmin), and only from the app's own page (a post from any other site is refused). Success goes to the
 * Stripe payment page; a problem goes back to the form with the message.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin.replace(/\/$/, "") !== new URL(request.url).origin) {
    return NextResponse.json({ errors: [{ message: "Not allowed" }] }, { status: 403 });
  }
  const { email: adminEmail } = await requireAdmin();
  const body = await readFormBody(request);
  const fields = readBookingFields({ ...body, language: "en", _gotcha: "" });
  const result = await createBooking(fields, { adminEmail });
  const back = (message: string) => NextResponse.redirect(`${env.appUrl}/admin/test-booking?error=${encodeURIComponent(message)}`, { status: 303 });
  if (!result.ok) {
    if (result.outOfArea) return back("That ZIP code is outside the service area. Use a ZIP code we serve.");
    if (result.blocked || result.notOpen) return back(result.message);
    return back(result.errors.map((e) => e.message).join(" "));
  }
  if (result.spam) return back("Something went wrong. Please try again.");
  return NextResponse.redirect(result.checkoutUrl, { status: 303 });
}
