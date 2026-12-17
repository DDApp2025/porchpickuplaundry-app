import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Scheduled jobs call /api/cron/* with "Authorization: Bearer <CRON_SECRET>". Vercel Cron sends this header
 * itself when the CRON_SECRET environment variable is set; the GitHub Actions schedule sends it from the
 * repository secret of the same name. Without CRON_SECRET configured every call is refused.
 */
export function isCronAuthorized(authorization: string | null, secret = process.env.CRON_SECRET ?? ""): boolean {
  if (!secret || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(authorization);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
