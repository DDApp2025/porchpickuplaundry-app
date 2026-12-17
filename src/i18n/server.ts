import "server-only";
import { cookies, headers } from "next/headers";
import { isLocale, localeFromAcceptLanguage, LOCALE_COOKIE, LOCALE_OVERRIDE_HEADER, type Locale } from "./config";
import { translator, type Namespace } from "./translate";

/**
 * The language for this request: English on /admin (set by the middleware), otherwise the visitor's
 * saved choice (cookie), otherwise Spanish if the browser prefers it, otherwise English.
 */
export async function getLocale(): Promise<Locale> {
  const h = await headers();
  const forced = h.get(LOCALE_OVERRIDE_HEADER);
  if (isLocale(forced)) return forced;
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  return localeFromAcceptLanguage(h.get("accept-language"));
}

/** A translator for one namespace in this request's language. */
export async function getT<N extends Namespace>(ns: N) {
  return translator(await getLocale(), ns);
}
