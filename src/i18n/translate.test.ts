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

/**
 * LAUNCH_PLAN item 16: Linen Concierges are told their pay goes to their bank account, never to a "Stripe account".
 * Stripe is named once, in small print on the profile page (runner.stripeLanguage). The admin-only status
 * badge texts (runner.stripeBadge and the badge* keys) may keep the word, since admin pages show them.
 */
const RUNNER_NAMESPACES = ["pitch", "home", "apply", "runner"];
const RUNNER_EMAIL_KEYS = ["email.aprStripe"];
const STRIPE_ALLOWED = new Set(["runner.stripeLanguage", "runner.stripeBadge"]);

describe("Linen Concierge pay wording (item 16)", () => {
  for (const locale of LOCALES) {
    it(`${locale}: Linen Concierge texts say bank account, not Stripe`, () => {
      const dict = flatten(MESSAGES[locale] as unknown as Dict);
      for (const [key, text] of Object.entries(dict)) {
        const runnerFacing = RUNNER_NAMESPACES.includes(key.split(".")[0]) || RUNNER_EMAIL_KEYS.includes(key);
        if (!runnerFacing) continue;
        expect(text, key).not.toMatch(/stripe account|cuenta de stripe|zelle|venmo/i);
        if (!STRIPE_ALLOWED.has(key)) expect(text, key).not.toMatch(/stripe/i);
      }
      expect(dict["pitch.benefit5Title"]).toMatch(locale === "en" ? /bank account/ : /cuenta bancaria/);
      expect(dict["runner.setUpStripe"]).toMatch(locale === "en" ? /^Add your bank account$/ : /cuenta bancaria/);
    });
  }
});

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
  it("keeps the brand and the word Linen Concierge in English in Spanish", () => {
    const es = flatten(MESSAGES.es as unknown as Dict);
    expect(Object.values(es).join(" ")).not.toMatch(/Recogida en el Porche|corredor/i);
  });
  // Item 18: the role is "Linen Concierge". "Runner" must never appear in any text people read, in any language.
  for (const locale of LOCALES) {
    it(`${locale}: no text says Runner (the role is Linen Concierge)`, () => {
      for (const [key, text] of Object.entries(flatten(MESSAGES[locale] as unknown as Dict))) {
        expect(text.replace(/\{runner\}/g, ""), key).not.toMatch(/runner|corredor/i);
        expect(text, key).not.toMatch(/linen concierge(?<!Linen Concierge)/i);
      }
    });
  }
  it("es: the first line of the Linen Concierge ad explains the role in Spanish", () => {
    expect(translator("es", "pitch")("line", { pct: 86 })).toMatch(/^Un Linen Concierge recoge la ropa/);
    expect(translator("es", "order")("statePending")).toContain("(la persona de su zona que recoge, lava, dobla y le devuelve su ropa)");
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
