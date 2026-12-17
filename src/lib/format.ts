// Display helpers shared across pages. All dates show in Las Vegas time.
// Functions that show words take an optional language (default English; the admin dashboard always uses English).

import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

const TZ = "America/Los_Angeles";

/** Date and time formats per language (Spanish as written in the United States). */
const DATE_LOCALE: Record<string, string> = { en: "en-US", es: "es-US" };
const dateLocale = (locale: Locale = "en") => DATE_LOCALE[locale] ?? "en-US";

export function formatDate(value: string | Date | null | undefined, locale: Locale = "en"): string {
  if (!value) return "";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return d.toLocaleDateString(dateLocale(locale), { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(value: string | Date | null | undefined, locale: Locale = "en"): string {
  if (!value) return "";
  return new Date(value).toLocaleString(dateLocale(locale), { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatPhone(value: string | null | undefined): string {
  const d = String(value ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(value ?? "");
}

export function windowLabel(w: string | null | undefined, locale: Locale = "en"): string {
  const t = translator(locale, "dates");
  return w === "am" ? t("windowAm") : w === "pm" ? t("windowPm") : "";
}

/** Human label for any order, Linen Concierge, invoice or transfer status value. */
export function statusLabel(status: string, locale: Locale = "en"): string {
  const labels = translator(locale, "status");
  return labels(status as Parameters<typeof labels>[0]).startsWith("[missing:") ? status : labels(status as Parameters<typeof labels>[0]);
}
