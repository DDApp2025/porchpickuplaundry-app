// Languages offered to customers and Linen Concierges (LAUNCH_PLAN.md item 13). Client and server safe.
// To add a language: add its translation file in src/i18n/messages/ and list it in src/i18n/messages/index.ts.
// No page changes are needed. The admin dashboard always stays in English.

import { MESSAGES } from "./messages";

export type Locale = keyof typeof MESSAGES;

export const LOCALES = Object.keys(MESSAGES) as Locale[];
export const DEFAULT_LOCALE: Locale = "en";
/** Cookie that remembers the visitor's choice (one year). */
export const LOCALE_COOKIE = "lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
/** Request header the middleware sets on /admin so the dashboard always renders in English. */
export const LOCALE_OVERRIDE_HEADER = "x-ppl-locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as string[]).includes(value);
}

/** Reads a stored or submitted language; anything unknown falls back to English. */
export function toLocale(value: unknown): Locale {
  const v = String(value ?? "").trim().toLowerCase().slice(0, 2);
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

/** First visit: Spanish if the browser prefers it (any listed language we offer, in order), otherwise English. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  for (const part of String(header ?? "").split(",")) {
    const tag = part.split(";")[0].trim().toLowerCase().slice(0, 2);
    if (isLocale(tag)) return tag;
  }
  return DEFAULT_LOCALE;
}

/** The name of each language, written in that language, for the switch (English | Español). */
export function localeName(locale: Locale): string {
  return MESSAGES[locale].meta.name;
}
