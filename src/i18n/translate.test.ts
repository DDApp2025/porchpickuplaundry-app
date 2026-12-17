import { describe, expect, it } from "vitest";
import { localeFromAcceptLanguage, LOCALES, toLocale } from "./config";
import { MESSAGES } from "./messages";
import { fill, MISSING_PREFIX, translator } from "./translate";

type Dict = Record<string, unknown>;

/** Every text in a dictionary as "namespace.key" -> text. */
function flatten(d: Dict, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) {
    if (typeof v === "string") out[prefix + k] = v;
    else if (v && typeof v === "object") Object.assign(out, flatten(v as Dict, `${prefix}${k}.`));
  }
  return out;
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("translation files", () => {
  const en = flatten(MESSAGES.en as unknown as Dict);
  for (const locale of LOCALES) {
    const dict = flatten(MESSAGES[locale] as unknown as Dict);
    it(`${locale} has every English text, none empty, with the same placeholders`, () => {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
      for (const [key, text] of Object.entries(dict)) {
        expect(text.trim(), key).not.toBe("");
        expect(text, key).not.toContain(MISSING_PREFIX);
        expect(text, key).not.toContain("\u2014");
        expect(placeholders(text), key).toEqual(placeholders(en[key]));
      }
    });
  }
  it("keeps the brand and the word Runner in English in Spanish", () => {
    const es = flatten(MESSAGES.es as unknown as Dict);
    expect(Object.values(es).join(" ")).not.toMatch(/Recogida en el Porche|corredor/i);
  });
});

describe("translator", () => {
  it("fills placeholders and translates", () => {
    expect(translator("es", "pitch")("line", { pct: 86 })).toContain("86%");
    expect(fill("Hi {name}, {missing}", { name: "Ana" })).toBe("Hi Ana, {missing}");
  });
  it("picks the language from the browser and from stored values", () => {
    expect(localeFromAcceptLanguage("es-US,es;q=0.9,en;q=0.8")).toBe("es");
    expect(localeFromAcceptLanguage("en-US,en;q=0.9")).toBe("en");
    expect(localeFromAcceptLanguage("fr-FR,es;q=0.5")).toBe("es");
    expect(localeFromAcceptLanguage(null)).toBe("en");
    expect(toLocale("ES")).toBe("es");
    expect(toLocale("xx")).toBe("en");
  });
});
