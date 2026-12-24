import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { env } from "@/lib/env";
import type { Locale } from "@/i18n/config";

/**
 * The applicant's own access to step 2 of their application (LAUNCH_PLAN.md section 18). The link from step 1
 * and from the reminder emails carries `r` (the application's id) and `c`, an HMAC of that id with a server-only
 * secret, the same way customer order links work (src/lib/order-access.ts). A valid `c` opens step 2 for that one
 * application only, and only while it is unfinished.
 */
export function applicationToken(runnerId: string): string {
  return createHmac("sha256", env.supabaseServiceRoleKey).update(`application-finish:${runnerId}`).digest("hex").slice(0, 32);
}

export function applicationTokenValid(runnerId: string | null | undefined, token: string | null | undefined): boolean {
  if (!runnerId || !/^[0-9a-f-]{36}$/.test(runnerId)) return false;
  if (!token || !/^[0-9a-f]{32}$/.test(token)) return false;
  const a = Buffer.from(applicationToken(runnerId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The step 2 page for one application, as a path on this app. */
export function finishApplicationPath(runnerId: string): string {
  return `/apply/finish?r=${runnerId}&c=${applicationToken(runnerId)}`;
}

/** The step 2 page as a full URL for emails, opening in the applicant's language. */
export function finishApplicationUrl(runnerId: string, locale: Locale): string {
  return `${env.appUrl}${finishApplicationPath(runnerId)}&lang=${locale}`;
}
