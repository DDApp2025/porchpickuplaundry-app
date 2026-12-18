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

/**
 * Like getLocale, but a page about one order (the receipt after Stripe, the checkout-canceled page) falls back
 * to the language the order was booked in before the browser's preference: a customer coming back from
 * Stripe has no cookie on this site yet.
 */
export async function getLocaleForOrder(orderLanguage: string | null | undefined): Promise<Locale> {
  const h = await headers();
  const forced = h.get(LOCALE_OVERRIDE_HEADER);
  if (isLocale(forced)) return forced;
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  if (isLocale(orderLanguage)) return orderLanguage;
  return localeFromAcceptLanguage(h.get("accept-language"));
}

/** A translator for one namespace in this request's language. */
export async function getT<N extends Namespace>(ns: N) {
  return translator(await getLocale(), ns);
}
