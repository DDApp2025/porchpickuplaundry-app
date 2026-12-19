// Channel tracking (Robert, 2026-12-19, LAUNCH_PLAN.md section 13 B).
// Every public entry page accepts a ?src= tag (for example porchpickuplaundry.com/?src=nextdoor). It is kept for the
// visit (the marketing site keeps it in sessionStorage and sends it as the form field "src"; the app keeps it in the
// session cookie CHANNEL_COOKIE, set by src/middleware.ts) and stored as `channel` on waitlist sign-ups, Linen
// Concierge applications and orders. No tag means "direct". Only the tag ever goes in a URL, never personal data.
// The same cleaning runs on the marketing site (index.html, cleanSrc), keep the two in step.

/** The tags Robert starts with, in the order the admin Sources page lists them. Any other tag is stored as typed (cleaned). */
export const KNOWN_CHANNELS = ["fb-groups", "fb-page", "fb-ad", "instagram", "nextdoor", "nextdoor-ad", "craigslist", "google", "text", "outreach"] as const;

/** A visit with no tag. */
export const DIRECT = "direct";

/** Stored on admin test bookings (Robert's rule 8 page), so they never count as a real channel's order. */
export const ADMIN_TEST_CHANNEL = "admin-test";

/** The app's session cookie for the visit's tag (no max age: it ends with the browser session). */
export const CHANNEL_COOKIE = "ppl_src";

/** Lowercase letters, digits and hyphens only, 30 characters at most. Null when nothing is left. */
export function cleanChannel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30);
  return cleaned || null;
}

/**
 * The channel to store: the tag sent with the form (the marketing site's "src" field) if it has one, else the
 * visit's cookie, else "direct".
 */
export function channelFrom(field: unknown, cookie?: unknown): string {
  return cleanChannel(field) ?? cleanChannel(cookie) ?? DIRECT;
}

/** For the Sources page: known tags first (in Robert's order), then "direct", then any other tag alphabetically. */
export function sortChannels(channels: Iterable<string>): string[] {
  const known: readonly string[] = KNOWN_CHANNELS;
  const all = new Set<string>([...KNOWN_CHANNELS, DIRECT, ...channels]);
  const rank = (c: string) => (known.includes(c) ? known.indexOf(c) : c === DIRECT ? known.length : known.length + 1);
  return [...all].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
