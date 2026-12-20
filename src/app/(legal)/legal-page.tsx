import type { Metadata } from "next";
import { BrandShell } from "@/components/brand-shell";
import type { Locale } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { legalDocTitle, loadLegalDoc, type LegalDocKey } from "@/lib/legal";
import { DraftBanner } from "./draft-banner";
import { translator } from "@/i18n/translate";
import { LEGAL_PATHS } from "@/lib/legal-paths";
import { pageMetadata } from "@/lib/seo";

/** Shown above a translated document: the English version is the one that governs. */
const GOVERNING_NOTE: Partial<Record<Locale, { text: string; link: string }>> = {
  es: {
    text: "Esta es una traducción de cortesía. La versión en inglés es la que rige.",
    link: "Ver la versión en inglés",
  },
};

/** Page title metadata for one legal document, in the visitor's language. */
export async function legalMetadata(doc: LegalDocKey): Promise<Metadata> {
  const locale = await getLocale();
  const title = legalDocTitle(doc, locale);
  const tm = translator(locale, "meta");
  return pageMetadata({ path: LEGAL_PATHS[doc], title, description: tm("legalDescription", { title }), locale });
}

/**
 * Renders one legal document from /legal with the draft banner. Spanish visitors see the courtesy
 * translation from /legal/es with a note that the English version governs and a link to it.
 */
export async function LegalPage({ doc }: { doc: LegalDocKey }) {
  const { html, locale } = await loadLegalDoc(doc, await getLocale());
  const note = locale === "en" ? undefined : GOVERNING_NOTE[locale];
  return (
    <BrandShell>
      <article className="mx-auto max-w-3xl" lang={locale}>
        <DraftBanner locale={locale} />
        {note ? (
          <p
            role="note"
            data-testid="legal-governing-note"
            className="mb-6 rounded-lg border border-navy/30 bg-white px-4 py-3 text-center text-navy"
          >
            {note.text}{" "}
            <a href={`/${doc}?lang=en`} hrefLang="en" className="font-semibold underline">
              {note.link}
            </a>
          </p>
        ) : null}
        <div
          className="card leading-relaxed text-ink [&_h1]:mb-4 [&_h1]:text-3xl [&_h1]:text-navy [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:text-navy [&_p]:mb-3 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mb-1 [&_strong]:font-semibold [&_a]:text-navy [&_a]:underline"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>
    </BrandShell>
  );
}
