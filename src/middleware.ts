import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isLocale, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_OVERRIDE_HEADER } from "@/i18n/config";
import { withSessionLifetime } from "@/lib/supabase/session";
import { CHANNEL_COOKIE, cleanChannel } from "@/lib/channel";

/**
 * Refreshes the Supabase session on every request and guards the admin and Linen Concierge areas.
 * Admin access: the signed-in email must be in settings.admin_emails (checked by the is_admin() SQL function).
 * Non-admins who reach /admin are sent to /.
 */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Match whole path segments, so /concierge-agreement is not treated as part of /concierge.
  const inArea = (area: string) => path === area || path.startsWith(`${area}/`);

  // Language (LAUNCH_PLAN.md item 13). A link with ?lang=es (for example from porchpickuplaundry.com) sets the
  // visitor's language. The admin dashboard always renders in English.
  const langParam = request.nextUrl.searchParams.get("lang");
  // A visitor from a Spanish ad (a ?src= tag ending in "-es", for example fb-ad-es) who has not picked a language
  // yet starts in Spanish, whatever their phone's language is (LAUNCH_PLAN.md section 18 C).
  const fromSpanishAd = /-es$/.test(cleanChannel(request.nextUrl.searchParams.get("src")) ?? "") && !request.cookies.get(LOCALE_COOKIE);
  const chosen = isLocale(langParam) ? langParam : fromSpanishAd ? "es" : null;
  if (chosen) request.cookies.set(LOCALE_COOKIE, chosen);
  const forward = () => {
    const h = new Headers(request.headers);
    if (inArea("/admin")) h.set(LOCALE_OVERRIDE_HEADER, "en");
    else h.delete(LOCALE_OVERRIDE_HEADER);
    return NextResponse.next({ request: { headers: h } });
  };
  // Channel tracking (LAUNCH_PLAN.md section 13 B): a link with ?src=nextdoor keeps that tag for the visit (a
  // session cookie), so an application or waitlist sign-up made later in the visit is stored with it. A new ?src
  // replaces it. Only the cleaned tag is kept (src/lib/channel.ts).
  const channel = cleanChannel(request.nextUrl.searchParams.get("src"));
  if (channel) request.cookies.set(CHANNEL_COOKIE, channel);
  const remember = (res: NextResponse) => {
    if (chosen) res.cookies.set(LOCALE_COOKIE, chosen, { path: "/", maxAge: LOCALE_COOKIE_MAX_AGE, sameSite: "lax" });
    if (channel) res.cookies.set(CHANNEL_COOKIE, channel, { path: "/", sameSite: "lax", httpOnly: true });
    return res;
  };

  let response = forward();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return remember(response);

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = forward();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, withSessionLifetime(options)));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirect = (to: string) => {
    const target = request.nextUrl.clone();
    target.pathname = to;
    target.search = "";
    // 303 for form posts (for example /admin/act), so the browser does not post again to the new page.
    const res = NextResponse.redirect(target, request.method === "GET" || request.method === "HEAD" ? 307 : 303);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return remember(res);
  };

  if (inArea("/admin") && path !== "/admin/login") {
    if (!user) return redirect("/admin/login");
    const { data: isAdmin } = await supabase.rpc("is_admin");
    if (!isAdmin) return redirect("/");
  }

  if (inArea("/concierge") && path !== "/concierge/login") {
    if (!user) return redirect("/concierge/login");
  }

  return remember(response);
}

// /api/bookings, /api/booking-status and /api/waitlist (public, cross-origin), /api/stripe/webhook (signed by Stripe, needs the raw request) and /api/cron/*
// (scheduled jobs, checked with CRON_SECRET) need no session.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/bookings|api/booking-status|api/waitlist|api/stripe/webhook|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
