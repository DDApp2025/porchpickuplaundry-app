import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { corsHeaders, readFormBody, refusedOrigin, wantsJson as wantsJsonFor } from "@/lib/cors";
import { env } from "@/lib/env";
import { joinWaitlist, type WaitlistSource } from "@/lib/launch";
import { CHANNEL_COOKIE, channelFrom } from "@/lib/channel";
import { normalizeZip } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { localeFromAcceptLanguage, toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

// The waitlist: people tell us their name, email and ZIP when booking is not open yet (too few Linen Concierges
// ready, source "not_open") or their ZIP is outside the service area (source "out_of_area", the default).
// No payment is ever taken here. One row per email: signing up again updates it (src/lib/launch.ts).
// Accepts multipart form data, urlencoded forms, or JSON, with the fields name (optional), email, zip, language
// ("en" or "es"), source, src (the visit's advertising tag, src/lib/channel.ts; else the app's visit cookie, else
// "direct") and the honeypot _gotcha. Same CORS rules as /api/bookings.
//
// Answers (JSON, when the caller sends Accept: application/json or a JSON body):
//   201 { ok: true, alreadyJoined: false, message }   added; the admins are emailed
//   200 { ok: true, alreadyJoined: true, message }    this email was already on the list (updated, no admin email)
//   422 { ok: false, errors: [{ field, message }] }   bad email or ZIP
//   500 { ok: false, errors: [{ field: "form", message }] }
//   403 { errors: [{ message }] }                      cross-site post from an unknown site
//   400 { errors: [{ message }] }                      unreadable body
//   200 { ok: true }                                   spam (honeypot filled), nothing stored
// The message is the same thank-you either way, so the answer never tells whether an email was already listed.
// A plain form post is redirected back to its page (/launching-soon or /out-of-area) with &joined=1 (or &error=1).

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin);
  const wantsJson = wantsJsonFor(request);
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
  if (String(body["_gotcha"] ?? "")) return NextResponse.json({ ok: true }, { status: 200, headers });

  const language = toLocale(body["language"]);
  const t = translator(language, "booking");
  const asked: WaitlistSource = body["source"] === "not_open" ? "not_open" : "out_of_area";
  const parsed = z
    .object({
      name: z.string().trim().max(120, { error: t("nameLong") }),
      email: z.string().trim().toLowerCase().max(254).email({ error: t("email") }),
      zip: z.string().trim().refine((v) => normalizeZip(v) !== null, { error: t("zip") }),
    })
    .safeParse({ name: String(body["name"] ?? ""), email: String(body["email"] ?? ""), zip: String(body["zip"] ?? "") });

  const rawZip = String(body["zip"] ?? "").slice(0, 10);
  const pagePath = asked === "not_open" ? "/launching-soon" : "/out-of-area";
  const page = (q: string) => `${env.appUrl}${pagePath}?zip=${encodeURIComponent(rawZip)}&lang=${language}&${q}`;
  if (!parsed.success) {
    if (!wantsJson) return NextResponse.redirect(page("error=1"), { status: 303, headers });
    const errors = parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? "form"), message: i.message }));
    return NextResponse.json({ ok: false, errors }, { status: 422, headers });
  }

  const zip = normalizeZip(parsed.data.zip)!;
  // A ZIP we do not serve is on the list as outside the service area, whichever box it came from (so it is not
  // told "now open in your area" when booking opens elsewhere).
  const source: WaitlistSource = asked === "not_open" && (await getSettings()).service_area_zips.includes(zip) ? "not_open" : "out_of_area";
  const channel = channelFrom(body["src"], request.cookies.get(CHANNEL_COOKIE)?.value);
  const result = await joinWaitlist({ name: parsed.data.name || null, email: parsed.data.email, zip, language, source, channel });
  if (!result.ok) {
    if (!wantsJson) return NextResponse.redirect(page("error=1"), { status: 303, headers });
    return NextResponse.json({ ok: false, errors: [{ field: "form", message: t("waitlistFailed") }] }, { status: 500, headers });
  }
  if (!wantsJson) return NextResponse.redirect(page("joined=1"), { status: 303, headers });
  const already = !result.isNew;
  return NextResponse.json({ ok: true, alreadyJoined: already, message: t("waitlistThanks") }, { status: already ? 200 : 201, headers });
}
