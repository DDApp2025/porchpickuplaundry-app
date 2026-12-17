/**
 * How long a sign-in lasts on one device. The session cookies are written with this lifetime and
 * written again (with a fresh 30 days) each time the session refreshes, so a device stays signed in
 * until it goes 30 days without opening the app, or the person presses Sign out.
 *
 * @supabase/ssr always writes its auth cookies with a 400 day lifetime, whatever cookieOptions says,
 * so the lifetime is set here, where the server client and the middleware write each cookie.
 * Deletions (maxAge 0) are left alone.
 */
export const SESSION_DAYS = 30;
export const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export function withSessionLifetime<T extends { maxAge?: number }>(options: T | undefined): T | undefined {
  if (!options || options.maxAge === undefined || options.maxAge <= 0) return options;
  return { ...options, maxAge: SESSION_MAX_AGE_SECONDS };
}
