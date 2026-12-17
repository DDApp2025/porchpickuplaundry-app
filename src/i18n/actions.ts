"use server";

import { cookies } from "next/headers";
import { isLocale, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE } from "./config";
import { saveLanguageForSignedInUser } from "@/lib/language";

/**
 * The language switch: remembers the choice in a cookie, and saves it on the signed-in Linen Concierge (and the
 * signed-in customer's open orders) so their emails follow it.
 */
export async function setLanguage(locale: string): Promise<{ ok: boolean }> {
  if (!isLocale(locale)) return { ok: false };
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: LOCALE_COOKIE_MAX_AGE, sameSite: "lax" });
  await saveLanguageForSignedInUser(locale);
  return { ok: true };
}
