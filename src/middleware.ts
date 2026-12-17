import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refreshes the Supabase session on every request and guards the admin and Runner areas.
 * Admin access: the signed-in email must be in settings.admin_emails (checked by the is_admin() SQL function).
 * Non-admins who reach /admin are sent to /.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  // Match whole path segments, so /runner-agreement is not treated as part of /runner.
  const inArea = (area: string) => path === area || path.startsWith(`${area}/`);

  const redirect = (to: string) => {
    const target = request.nextUrl.clone();
    target.pathname = to;
    target.search = "";
    // 303 for form posts (for example /admin/act), so the browser does not post again to the new page.
    const res = NextResponse.redirect(target, request.method === "GET" || request.method === "HEAD" ? 307 : 303);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  if (inArea("/admin") && path !== "/admin/login") {
    if (!user) return redirect("/admin/login");
    const { data: isAdmin } = await supabase.rpc("is_admin");
    if (!isAdmin) return redirect("/");
  }

  if (inArea("/runner") && path !== "/runner/login") {
    if (!user) return redirect("/runner/login");
  }

  return response;
}

// /api/bookings (public, cross-origin), /api/stripe/webhook (signed by Stripe, needs the raw request) and /api/cron/*
// (scheduled jobs, checked with CRON_SECRET) need no session.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/bookings|api/stripe/webhook|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
