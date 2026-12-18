import type { NextRequest } from "next/server";
import { env } from "@/lib/env";

function originOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** True when a plain form post came from this site (Origin, else Referer, is this app's own origin). */
export function isSameOriginPost(request: NextRequest): boolean {
  const own = new Set([request.nextUrl.origin, env.appUrl]);
  const origin = request.headers.get("origin") ?? originOf(request.headers.get("referer"));
  return Boolean(origin && own.has(origin));
}
