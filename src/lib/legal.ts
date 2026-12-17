import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Marked } from "marked";
import type { Locale } from "@/i18n/config";

// Raw HTML inside the markdown is escaped rather than rendered, as a precaution.
const markdown = new Marked({
  gfm: true,
  renderer: {
    html(token) {
      return token.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  },
});

/**
 * The English files in /legal are the governing versions. The Spanish files in /legal/es are courtesy
 * translations (LAUNCH_PLAN.md item 13) and must be kept in step with the English when either changes.
 */
export const LEGAL_DOCS = {
  terms: { file: "terms-of-service.md", title: { en: "Terms of Service", es: "Términos de Servicio" } },
  privacy: { file: "privacy-policy.md", title: { en: "Privacy Policy", es: "Política de Privacidad" } },
  "runner-agreement": {
    file: "independent-contractor-agreement.md",
    title: {
      en: "Linen Concierge Independent Contractor Agreement",
      es: "Contrato de Contratista Independiente para Linen Concierges",
    },
  },
  liability: { file: "liability-disclaimer.md", title: { en: "Liability Disclaimer", es: "Descargo de Responsabilidad" } },
} as const satisfies Record<string, { file: string; title: Record<Locale, string> }>;

export type LegalDocKey = keyof typeof LEGAL_DOCS;

/** The page title of a legal document in the given language. */
export function legalDocTitle(key: LegalDocKey, locale: Locale): string {
  return LEGAL_DOCS[key].title[locale] ?? LEGAL_DOCS[key].title.en;
}

/** Reads the Spanish translation for "es" (if the file exists), otherwise the English file. */
async function readLegalSource(file: string, locale: Locale): Promise<{ raw: string; locale: Locale }> {
  if (locale !== "en") {
    try {
      return { raw: await readFile(path.join(process.cwd(), "legal", locale, file), "utf8"), locale };
    } catch {
      // No translation on disk: fall back to the English (governing) version.
    }
  }
  return { raw: await readFile(path.join(process.cwd(), "legal", file), "utf8"), locale: "en" };
}

/**
 * Reads a legal markdown file from /legal (or its translation in /legal/<locale>) and returns its HTML.
 * HTML comments (including the "requires attorney review" marker) are removed before rendering.
 * `locale` in the result is the language actually shown (English when no translation exists).
 */
export async function loadLegalDoc(
  key: LegalDocKey,
  locale: Locale = "en",
): Promise<{ title: string; html: string; locale: Locale }> {
  const doc = LEGAL_DOCS[key];
  const { raw, locale: shown } = await readLegalSource(doc.file, locale);
  const source = raw.replace(/<!--[\s\S]*?-->/g, "").trim();
  const html = await markdown.parse(source, { async: true });
  return { title: legalDocTitle(key, shown), html, locale: shown };
}
