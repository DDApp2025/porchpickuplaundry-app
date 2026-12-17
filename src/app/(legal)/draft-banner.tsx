import type { Locale } from "@/i18n/config";

/**
 * Shown at the top of /terms, /privacy, /concierge-agreement and /liability until an attorney has reviewed
 * the documents in /legal. To remove the banner everywhere, set SHOW_DRAFT_BANNER to false.
 */
export const SHOW_DRAFT_BANNER = true;

const DRAFT_TEXT: Record<Locale, string> = {
  en: "Draft terms, pending legal review. Not yet in force.",
  es: "Borrador de términos, pendiente de revisión legal. Aún no está en vigor.",
};

export function DraftBanner({ locale = "en" }: { locale?: Locale }) {
  if (!SHOW_DRAFT_BANNER) return null;
  return (
    <div
      role="note"
      data-testid="draft-banner"
      className="mb-6 rounded-lg border-2 border-gold bg-gold-light px-4 py-3 text-center font-semibold text-navy"
    >
      {DRAFT_TEXT[locale] ?? DRAFT_TEXT.en}
    </div>
  );
}
