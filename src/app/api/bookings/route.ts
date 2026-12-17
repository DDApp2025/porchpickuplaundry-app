import { NextResponse, type NextRequest } from "next/server";
import { createBooking, readBookingFields } from "@/lib/bookings";
import { env } from "@/lib/env";
import { orderNumber } from "@/lib/orders";
import { localeFromAcceptLanguage, toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

// Public booking endpoint used by the porchpickuplaundry.com pickup form.
// Accepts multipart form data (what the site's fetch sends), urlencoded forms, or JSON.
// Error responses use the same shape as Formspree ({ errors: [{ message }] }) so the site's existing
// error display keeps working.

export const dynamic = "force-dynamic";

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: "Origin" };
  if (origin && env.allowedOrigins.includes(origin.replace(/\/$/, ""))) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Accept";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const json = await request.json().catch(() => ({}));
    return json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  }
  const form = await request.formData();
  const out: Record<string, unknown> = {};
  form.forEach((value, key) => {
    if (typeof value === "string") out[key] = value;
  });
  return out;
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin);
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json") || (request.headers.get("content-type") ?? "").includes("application/json");

  // Messages before the form is read follow the browser's language.
  const early = translator(localeFromAcceptLanguage(request.headers.get("accept-language")), "booking");

  // Browsers only send Origin on cross-site requests; refuse cross-site posts from unknown sites.
  const sameOrigin = origin ? origin.replace(/\/$/, "") === new URL(request.url).origin : true;
  if (origin && !sameOrigin && !headers["Access-Control-Allow-Origin"]) {
    return NextResponse.json({ errors: [{ message: early("onlySite") }] }, { status: 403, headers });
  }

  let body: Record<string, unknown>;
  try {
    body = await readBody(request);
  } catch {
    return NextResponse.json({ errors: [{ message: early("unreadable") }] }, { status: 400, headers });
  }

  const result = await createBooking(readBookingFields(body));

  if (!result.ok) {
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

  // The status page opens in the language the customer booked in.
  const statusUrl = `${env.appUrl}/order/${result.order.id}?lang=${toLocale(result.order.language)}`;
  if (!wantsJson) return NextResponse.redirect(statusUrl, { status: 303, headers });

  return NextResponse.json(
    {
      ok: true,
      orderId: result.order.id,
      orderNumber: orderNumber(result.order.id),
      status: result.order.status,
      statusUrl,
    },
    { status: 201, headers },
  );
}
