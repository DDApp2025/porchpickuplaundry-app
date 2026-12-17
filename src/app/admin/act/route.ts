import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { ADMIN_ACTIONS, isAdminActionName } from "@/lib/admin-actions";
import { encodeFlash, FLASH_COOKIE } from "@/lib/flash";

/**
 * Runs an admin form action posted as a plain HTML form (see <ActionForm>), then sends the browser
 * back with a 303 and the message in a short-lived cookie.
 *
 * Why plain forms (blank-page fix, 2026-12-16, see RUNLOG): in production builds, admin server actions
 * driven by the Next.js client router sometimes never finished in the browser (blank page, stuck
 * button, or a click that never reached the server). A plain form post and a normal page load do not
 * depend on the client router or on hydration at all.
 */
export async function POST(request: NextRequest) {
  const own = new Set([request.nextUrl.origin, env.appUrl]);
  const origin = request.headers.get("origin") ?? originOf(request.headers.get("referer"));
  if (!origin || !own.has(origin)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const formData = await request.formData();
  const name = String(formData.get("_action") ?? "");
  if (!isAdminActionName(name)) {
    return new NextResponse("Unknown action", { status: 400 });
  }

  // requireAdmin() inside the action may redirect to the sign-in page; Next.js turns that into a redirect.
  const result = await ADMIN_ACTIONS[name](null, formData);

  const back = adminPath(request.headers.get("referer"), request.nextUrl.origin) ?? "/admin";
  const target = result.href && result.href.startsWith("/admin") ? result.href : back;
  const response = NextResponse.redirect(new URL(target, request.nextUrl.origin), 303);
  response.cookies.set(FLASH_COOKIE, encodeFlash(result), { path: "/admin", maxAge: 60, sameSite: "lax", httpOnly: false });
  return response;
}

function originOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** The admin page the form was on (path and query), or null if the referer is not an admin page here. */
function adminPath(referer: string | null, origin: string): string | null {
  if (!referer) return null;
  try {
    const u = new URL(referer);
    if (u.origin !== origin) return null;
    if (u.pathname !== "/admin" && !u.pathname.startsWith("/admin/")) return null;
    return u.pathname + u.search;
  } catch {
    return null;
  }
}
