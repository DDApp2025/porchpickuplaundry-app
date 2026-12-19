import "server-only";
import { env } from "@/lib/env";

/**
 * CORS headers for the public form endpoints the porchpickuplaundry.com site posts to (/api/bookings and
 * /api/waitlist): only origins in env.allowedOrigins get the Access-Control-Allow-* headers.
 */
export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: "Origin" };
  if (origin && env.allowedOrigins.includes(origin.replace(/\/$/, ""))) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Accept";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

/** Browsers only send Origin on cross-site requests: a cross-site post from an unknown site is refused. */
export function refusedOrigin(origin: string | null, requestUrl: string, headers: Record<string, string>): boolean {
  const sameOrigin = origin ? origin.replace(/\/$/, "") === new URL(requestUrl).origin : true;
  return Boolean(origin && !sameOrigin && !headers["Access-Control-Allow-Origin"]);
}

/** Reads multipart form data (what the site's fetch sends), urlencoded forms, or JSON, as plain strings. */
export async function readFormBody(request: Request): Promise<Record<string, unknown>> {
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

/** The caller wants a JSON answer (the site's script) rather than a redirect (a plain form post). */
export function wantsJson(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("application/json") || (request.headers.get("content-type") ?? "").includes("application/json");
}
