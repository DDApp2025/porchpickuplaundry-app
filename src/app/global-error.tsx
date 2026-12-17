"use client";

import { useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { CONTACT_EMAIL } from "@/lib/contact";

// This page renders outside the root layout, so the language provider is not there. It follows the
// browser's language instead: Spanish if the browser prefers Spanish, otherwise English.
function browserLocale(): Locale {
  return typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("es") ? "es" : "en";
}
const noSubscribe = () => () => {};

// Shown only when the root layout itself fails, so it carries its own html, body and inline brand styles.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useSyncExternalStore(noSubscribe, browserLocale, () => "en" as Locale);
  const t = translator(locale, "auth");
  return (
    <html lang={locale}>
      <body style={{ margin: 0, minHeight: "100vh", background: "#faf7f2", color: "#0f1a2e", fontFamily: "'Helvetica Neue', Arial, sans-serif" }}>
        <header style={{ background: "#1a2744", color: "#faf7f2", padding: "14px 20px", borderBottom: "3px solid #b8942a" }}>
          <span style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 20 }}>Porch Pickup Laundry</span>
        </header>
        <main style={{ maxWidth: 520, margin: "48px auto", padding: "28px 24px", background: "#ffffff", border: "1px solid #e2d9c8", borderRadius: 14, textAlign: "center" }}>
          <h1 style={{ fontFamily: "Georgia, 'Times New Roman', serif", color: "#1a2744", fontSize: 28, margin: "0 0 12px" }}>{t("globalHeading")}</h1>
          <p style={{ color: "#3a4a6b", margin: "0 0 24px", lineHeight: 1.5 }}>{t("globalBody", { email: CONTACT_EMAIL })}</p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ background: "#1a2744", color: "#faf7f2", border: 0, borderRadius: 999, padding: "12px 24px", fontSize: 15, cursor: "pointer", marginRight: 8 }}
          >
            {t("tryAgain")}
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full reload on purpose: the root layout failed */}
          <a href="/" style={{ color: "#1a2744", fontSize: 15 }}>
            {t("homePage")}
          </a>
          {error.digest ? <p style={{ marginTop: 24, fontSize: 12, color: "#3a4a6b" }}>{t("errorReference", { digest: error.digest })}</p> : null}
        </main>
      </body>
    </html>
  );
}
