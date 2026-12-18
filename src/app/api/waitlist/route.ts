import { createElement } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { corsHeaders, readFormBody, refusedOrigin, wantsJson as wantsJsonFor } from "@/lib/cors";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { normalizeZip } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { localeFromAcceptLanguage, toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import AdminWaitlistJoin from "@/emails/admin-waitlist-join";

// Waitlist for people outside the service area (offered when /api/bookings answers outOfArea).
// Accepts multipart form data, urlencoded forms, or JSON, with the fields email, zip, language ("en" or "es")
// and the honeypot _gotcha. Same CORS rules as /api/bookings.
//
// Answers (JSON, when the caller sends Accept: application/json or a JSON body):
//   201 { ok: true, alreadyJoined: false, message }   added; the admins are emailed
//   200 { ok: true, alreadyJoined: true, message }    this email was already on the list for this ZIP (no email)
//   422 { ok: false, errors: [{ field, message }] }   bad email or ZIP
//   500 { ok: false, errors: [{ field: "form", message }] }
//   403 { errors: [{ message }] }                      cross-site post from an unknown site
//   400 { errors: [{ message }] }                      unreadable body
//   200 { ok: true }                                   spam (honeypot filled), nothing stored
// A plain form post is redirected to /out-of-area?zip=...&lang=...&joined=1 (or &error=1).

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
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().max(254).email({ error: t("email") }),
      zip: z.string().trim().refine((v) => normalizeZip(v) !== null, { error: t("zip") }),
    })
    .safeParse({ email: String(body["email"] ?? ""), zip: String(body["zip"] ?? "") });

  const rawZip = String(body["zip"] ?? "").slice(0, 10);
  const page = (q: string) => `${env.appUrl}/out-of-area?zip=${encodeURIComponent(rawZip)}&lang=${language}&${q}`;
  if (!parsed.success) {
    if (!wantsJson) return NextResponse.redirect(page("error=1"), { status: 303, headers });
    const errors = parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? "form"), message: i.message }));
    return NextResponse.json({ ok: false, errors }, { status: 422, headers });
  }
  const email = parsed.data.email;
  const zip = normalizeZip(parsed.data.zip)!;

  const { error } = await createServiceClient().from("waitlist").insert({ email, zip, language });
  const already = error?.code === "23505";
  if (error && !already) {
    console.error("[waitlist] insert failed", error.message);
    if (!wantsJson) return NextResponse.redirect(page("error=1"), { status: 303, headers });
    return NextResponse.json({ ok: false, errors: [{ field: "form", message: t("waitlistFailed") }] }, { status: 500, headers });
  }
  if (!already) {
    const settings = await getSettings();
    for (const admin of settings.admin_emails) {
      await sendEmail({
        to: admin,
        subject: `Waitlist sign-up: ZIP ${zip}`,
        template: "admin-waitlist-join",
        react: createElement(AdminWaitlistJoin, { email, zip, language }),
      });
    }
  }
  if (!wantsJson) return NextResponse.redirect(page("joined=1"), { status: 303, headers });
  return NextResponse.json({ ok: true, alreadyJoined: already, message: t(already ? "waitlistAlready" : "waitlistJoined") }, { status: already ? 200 : 201, headers });
}
