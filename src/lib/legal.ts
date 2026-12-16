import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Marked } from "marked";

// Raw HTML inside the markdown is escaped rather than rendered, as a precaution.
const markdown = new Marked({
  gfm: true,
  renderer: {
    html(token) {
      return token.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  },
});

export const LEGAL_DOCS = {
  terms: { file: "terms-of-service.md", title: "Terms of Service" },
  privacy: { file: "privacy-policy.md", title: "Privacy Policy" },
  "runner-agreement": { file: "independent-contractor-agreement.md", title: "Runner Independent Contractor Agreement" },
  liability: { file: "liability-disclaimer.md", title: "Liability Disclaimer" },
} as const;

export type LegalDocKey = keyof typeof LEGAL_DOCS;

/**
 * Reads a legal markdown file from /legal and returns its HTML. HTML comments (including the
 * "requires attorney review" marker) are removed before rendering.
 */
export async function loadLegalDoc(key: LegalDocKey): Promise<{ title: string; html: string }> {
  const doc = LEGAL_DOCS[key];
  const raw = await readFile(path.join(process.cwd(), "legal", doc.file), "utf8");
  const source = raw.replace(/<!--[\s\S]*?-->/g, "").trim();
  const html = await markdown.parse(source, { async: true });
  return { title: doc.title, html };
}
