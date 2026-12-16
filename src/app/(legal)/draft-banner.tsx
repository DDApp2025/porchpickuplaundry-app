/**
 * Shown at the top of /terms, /privacy, /runner-agreement and /liability until an attorney has reviewed
 * the documents in /legal. To remove the banner everywhere, set SHOW_DRAFT_BANNER to false.
 */
export const SHOW_DRAFT_BANNER = true;

export function DraftBanner() {
  if (!SHOW_DRAFT_BANNER) return null;
  return (
    <div
      role="note"
      data-testid="draft-banner"
      className="mb-6 rounded-lg border-2 border-gold bg-gold-light px-4 py-3 text-center font-semibold text-navy"
    >
      Draft terms, pending legal review. Not yet in force.
    </div>
  );
}
