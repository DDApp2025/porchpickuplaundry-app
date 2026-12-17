import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEGAL_DOCS, legalDocTitle, loadLegalDoc, type LegalDocKey } from "./legal";

const keys = Object.keys(LEGAL_DOCS) as LegalDocKey[];
const read = (...parts: string[]) => readFileSync(path.join(process.cwd(), "legal", ...parts), "utf8");

/** The outline of a document: heading levels, numbered clause ids, list items, links and placeholders. */
function outline(md: string) {
  const lines = md.split(/\r?\n/);
  return {
    headings: lines.filter((l) => /^#{1,6} /.test(l)).map((l) => l.split(" ")[0] + " " + (l.match(/^#+ (\d+\.)/)?.[1] ?? "")),
    clauses: lines.map((l) => l.match(/^(\d+\.\d+) /)?.[1]).filter(Boolean),
    listItems: lines.filter((l) => /^- /.test(l)).length,
    links: [...md.matchAll(/\]\((https?:[^)]+)\)/g)].map((m) => m[1]),
    placeholders: [...md.matchAll(/\[[^\]]+\](?!\()/g)].length,
    bold: [...md.matchAll(/\*\*/g)].length,
  };
}

describe("legal documents", () => {
  it.each(keys)("%s: the Spanish translation has the same structure as the English", (key) => {
    const file = LEGAL_DOCS[key].file;
    expect(outline(read("es", file))).toEqual(outline(read(file)));
  });

  it.each(keys)("%s: loads English by default and Spanish for es", async (key) => {
    const en = await loadLegalDoc(key);
    expect(en.locale).toBe("en");
    expect(en.title).toBe(LEGAL_DOCS[key].title.en);
    expect(en.html).toContain(`<h1>${LEGAL_DOCS[key].title.en}</h1>`);

    const es = await loadLegalDoc(key, "es");
    expect(es.locale).toBe("es");
    expect(es.title).toBe(legalDocTitle(key, "es"));
    expect(es.html).toContain(`<h1>${LEGAL_DOCS[key].title.es}</h1>`);
    expect(es.html).not.toContain("REQUIRES ATTORNEY REVIEW");
    expect(es.html).not.toContain("<!--");
  });
});
