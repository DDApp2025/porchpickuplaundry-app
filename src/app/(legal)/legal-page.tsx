import { BrandShell } from "@/components/brand-shell";
import { loadLegalDoc, type LegalDocKey } from "@/lib/legal";
import { DraftBanner } from "./draft-banner";

/** Renders one legal document from /legal with the draft banner. */
export async function LegalPage({ doc }: { doc: LegalDocKey }) {
  const { html } = await loadLegalDoc(doc);
  return (
    <BrandShell>
      <article className="mx-auto max-w-3xl">
        <DraftBanner />
        <div
          className="card leading-relaxed text-ink [&_h1]:mb-4 [&_h1]:text-3xl [&_h1]:text-navy [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:text-navy [&_p]:mb-3 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mb-1 [&_strong]:font-semibold [&_a]:text-navy [&_a]:underline"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>
    </BrandShell>
  );
}
