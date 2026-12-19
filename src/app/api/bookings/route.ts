import { NextResponse, type NextRequest } from "next/server";
import { customerOrderUrl } from "@/lib/order-access";
import { createBooking, readBookingFields } from "@/lib/bookings";
import { CHANNEL_COOKIE } from "@/lib/channel";
import { corsHeaders, readFormBody, refusedOrigin, wantsJson as wantsJsonFor } from "@/lib/cors";
import { env } from "@/lib/env";
import { orderNumber } from "@/lib/orders";
import { localeFromAcceptLanguage, toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

// Public booking endpoint used by the porchpickuplaundry.com pickup form.
// Accepts multipart form data (what the site's fetch sends), urlencoded forms, or JSON.
// Error responses use the same shape as Formspree ({ errors: [{ message }] }) so the site's existing
// error display keeps working.
//
// Answers (JSON, when the caller sends Accept: application/json or a JSON body):
//   201 { ok: true, orderId, orderNumber, status: "awaiting_payment", checkoutUrl, statusUrl }
//       The browser goes to checkoutUrl (Stripe Checkout); the booking is confirmed once that payment succeeds.
//   200 { ok: false, outOfArea: true, zip, message, waitlistUrl }
//       The ZIP is outside the service area. No order, no charge. Offer the waitlist (POST waitlistUrl).
//   200 { ok: false, notOpen: true, zip, message, waitlistUrl }
//       Booking is not open yet (too few Linen Concierges ready). No order, no charge. Offer the waitlist
//       (POST waitlistUrl with source "not_open"). GET /api/booking-status says this before the form is filled.
//   409 { ok: false, blocked: true, message, errors: [{ field: "form", message }] }
//       The email has an unpaid balance on an earlier order (picked up, paid upfront). No order, no charge.
//       Nothing about that order is in the answer; its Pay link is emailed to that address (at most hourly).
//   422 { ok: false, errors: [{ field, message }] }   form problems (also the Checkout page could not be opened)
//   403 { errors: [{ message }] }                      cross-site post from an unknown site
//   400 { errors: [{ message }] }                      unreadable body
//   200 { ok: true }                                   spam (honeypot filled), nothing stored
// A plain form post (no JSON) is redirected instead: success to checkoutUrl, out of area to /out-of-area, not open
// yet to /launching-soon,
// an unpaid balance to /booking-blocked, form problems back to the site's form.

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin);
  const wantsJson = wantsJsonFor(request);

  // Messages before the form is read follow the browser's language.
  const early = translator(localeFromAcceptLanguage(request.headers.get("accept-language")), "booking");

  if (refusedOrigin(origin, request.url, headers)) {
    return NextResponse.json({ errors: [{ message: early("onlySite") }] }, { status: 403, headers });
  }

  let body: Record<string, unknown>;
  try {
    body = await readFormBody(request);
  } catch {
    return NextResponse.json({ errors: [{ message: early("unreadable") }] }, { status: 400, headers });
  }

  const fields = readBookingFields(body, request.cookies.get(CHANNEL_COOKIE)?.value);
  // The visit's tag goes along to the app's own pages (a plain form post lands there), never anything personal.
  const srcQuery = fields.channel === "direct" ? "" : `&src=${encodeURIComponent(fields.channel)}`;
  const result = await createBooking(fields);

  if (!result.ok) {
    if (result.outOfArea) {
      if (!wantsJson) {
        const page = `${env.appUrl}/out-of-area?zip=${encodeURIComponent(result.zip)}&lang=${fields.language}${srcQuery}`;
        return NextResponse.redirect(page, { status: 303, headers });
      }
      return NextResponse.json(
        { ok: false, outOfArea: true, zip: result.zip, message: result.message, waitlistUrl: `${env.appUrl}/api/waitlist` },
        { status: 200, headers },
      );
    }
    if (result.notOpen) {
      if (!wantsJson) {
        const page = `${env.appUrl}/launching-soon?zip=${encodeURIComponent(result.zip)}&lang=${fields.language}${srcQuery}`;
        return NextResponse.redirect(page, { status: 303, headers });
      }
      return NextResponse.json(
        { ok: false, notOpen: true, zip: result.zip, message: result.message, waitlistUrl: `${env.appUrl}/api/waitlist` },
        { status: 200, headers },
      );
    }
    if (result.blocked) {
      if (!wantsJson) return NextResponse.redirect(`${env.appUrl}/booking-blocked?lang=${fields.language}`, { status: 303, headers });
      return NextResponse.json({ ok: false, blocked: true, message: result.message, errors: result.errors }, { status: 409, headers });
    }
    if (!wantsJson) {
      const back = `${env.marketingUrl}/#get-started`;
      return NextResponse.redirect(back, { status: 303, headers });
    }
    return NextResponse.json(
      { ok: false, errors: result.errors.map((e) => ({ field: e.field, message: e.message })) },
      { status: 422, headers },
    );
  }

  if (result.spam) return NextResponse.json({ ok: true }, { status: 200, headers });

  // The booking is confirmed only once the card payment succeeds: the browser goes to Stripe Checkout next
  // (the site's script follows checkoutUrl; a plain form post is redirected there).
  // The booker's own access to the new order (c), like the links in their emails.
  const statusUrl = customerOrderUrl(result.order.id, `?lang=${toLocale(result.order.language)}`);
  if (!wantsJson) return NextResponse.redirect(result.checkoutUrl, { status: 303, headers });

  return NextResponse.json(
    {
      ok: true,
      orderId: result.order.id,
      orderNumber: orderNumber(result.order.id),
      status: result.order.status,
      checkoutUrl: result.checkoutUrl,
      statusUrl,
    },
    { status: 201, headers },
  );
}
