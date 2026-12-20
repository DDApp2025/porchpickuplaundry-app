import type { Metadata } from "next";
import type { Locale } from "@/i18n/config";

// Search and link-preview tags for the public pages (LAUNCH_PLAN.md section 14 C 4): a title, a description, a
// canonical link and Open Graph tags on every public page. The Open Graph image is the brand logo served by
// porchpickuplaundry.com (the same picture the marketing site uses).

export const SITE_NAME = "Porch Pickup Laundry";
export const OG_IMAGE = "https://porchpickuplaundry.com/home_laundry_logo.png";

/**
 * Metadata for one public page. `path` is the page's own path (the canonical link, resolved against the
 * layout's metadataBase). `index: false` keeps a page out of search results (pages that only show a result,
 * such as "you're on the list"), while still giving it a title and a preview.
 */
export function pageMetadata(opts: { path: string; title: string; description: string; locale: Locale; index?: boolean }): Metadata {
  const fullTitle = `${opts.title} | ${SITE_NAME}`;
  return {
    // Absolute, so the home page (which shares the root layout's segment, where the title template does not apply)
    // reads the same way as every other page.
    title: { absolute: fullTitle },
    description: opts.description,
    alternates: { canonical: opts.path },
    robots: opts.index === false ? { index: false, follow: true } : undefined,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: fullTitle,
      description: opts.description,
      url: opts.path,
      locale: opts.locale === "es" ? "es_US" : "en_US",
      images: [{ url: OG_IMAGE, alt: "Porch Pickup Laundry Co." }],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description: opts.description, images: [OG_IMAGE] },
  };
}
