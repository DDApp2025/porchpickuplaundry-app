import { test, expect, type Page, type Browser } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { service } from "./helpers";

// LAUNCH_PLAN.md section 14 (Robert, 2026-12-19): get found by AI assistants and search.
// - The app answers the public facts (GET /api/public-facts) from its settings.
// - porchpickuplaundry.com builds its plain facts pages (English and Spanish) from them: readable with no
//   script, showing the current prices, with JSON-LD (LocalBusiness + OfferCatalog, FAQPage) that parses and
//   matches the visible text. No street address, no ratings, no weights.
// - robots.txt, sitemap.xml, llms.txt on the site; robots.txt, sitemap.xml and page tags on the app.

const SITE_DIR = path.resolve(__dirname, "../../porchpickuplaundry.com");
const BUILD = path.join(SITE_DIR, "scripts", "build-facts.mjs");
const PATH_EN = "/las-vegas-laundry-pickup-and-delivery/";
const PATH_ES = "/es/lavanderia-con-recogida-y-entrega-en-las-vegas/";
const SITE = "https://porchpickuplaundry.com";

/** The public contact address, as the site's own footer link gives it. */
function siteContactEmail(): string {
  const html = fs.existsSync(path.join(SITE_DIR, "index.html")) ? fs.readFileSync(path.join(SITE_DIR, "index.html"), "utf8") : "";
  return (html.match(/href="mailto:([^"]+)"/) ?? [])[1] ?? "";
}

type Facts = {
  perBagCents: number;
  minBags: number;
  minOrderCents: number;
  rushPct: number;
  rushPerBagCents: number;
  rushMinOrderCents: number;
  specialty: { kind: string; nameEn: string; nameEs: string; cents: number }[];
  conciergePct: number;
  tipsToConciergePct: number;
  serviceZips: string[];
  bookingOpen: boolean;
};

const money = (cents: number) => "$" + (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

async function settingValue(key: string) {
  const { data } = await service().from("settings").select("value").eq("key", key).maybeSingle();
  return data?.value;
}

/** Opens a built page with JavaScript turned off, served from the real site address. */
async function openNoScript(browser: Browser, file: string, urlPath: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const html = fs.readFileSync(file, "utf8");
  await page.route(`${SITE}${urlPath}`, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }));
  // Fonts, images and anything else from the internet are not needed to read the page.
  await page.route((url) => url.toString() !== `${SITE}${urlPath}`, (route) => route.abort());
  await page.goto(`${SITE}${urlPath}`);
  return { page, close: () => context.close() };
}

/** The JSON-LD blocks of a page, parsed (a block that does not parse fails the test). */
async function jsonLd(page: Page): Promise<Record<string, unknown>[]> {
  const raw = await page.locator('script[type="application/ld+json"]').allTextContents();
  return raw.map((text) => JSON.parse(text) as Record<string, unknown>);
}

const isType = (o: Record<string, unknown>, t: string) => (Array.isArray(o["@type"]) ? (o["@type"] as string[]).includes(t) : o["@type"] === t);

async function checkFactsPage(page: Page, f: Facts, lang: "en" | "es") {
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const email = siteContactEmail();
  expect(email).toContain("@");

  // The current prices, from the app's settings.
  for (const cents of [f.perBagCents, f.minOrderCents, f.rushPerBagCents, f.rushMinOrderCents, ...f.specialty.map((s) => s.cents)]) {
    expect(text).toContain(money(cents));
  }
  for (const s of f.specialty) expect(text.toLowerCase()).toContain((lang === "es" ? s.nameEs : s.nameEn).toLowerCase());
  expect(text).toContain(`${f.conciergePct}%`);
  for (const zip of f.serviceZips) expect(text).toContain(zip);
  expect(text).toContain(lang === "es" ? "bolsa de cocina estándar de 13 galones, cerrada con un nudo" : "One bag is a standard 13-gallon kitchen bag, tied closed.");
  expect(text).toContain("(702) 707-4919");
  expect(text).toContain(email);
  expect(text).toContain(
    f.bookingOpen
      ? lang === "es" ? "Las reservas están abiertas." : "Booking is open."
      : lang === "es" ? "Muy pronto. Anótese en la lista de espera." : "Opening soon. Join the waitlist.",
  );
  // Never a weight, never a per-pound price.
  expect(text).not.toMatch(/\b(pounds?|lbs?|libras?|kilos?)\b/i);
  expect(await page.content()).not.toContain("\u2014");

  // Each language links to the other.
  const other = lang === "es" ? PATH_EN : PATH_ES;
  await expect(page.locator(`main a[href="${other}"]`).first()).toBeVisible();
  await expect(page.locator(`link[rel="alternate"][hreflang="${lang === "es" ? "en" : "es"}"]`)).toHaveAttribute("href", `${SITE}${other}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${lang === "es" ? PATH_ES : PATH_EN}`);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${SITE}/home_laundry_logo.png`);
  if (lang === "en") await expect(page).toHaveTitle("Laundry Pickup and Delivery in Las Vegas: Prices, Service Area and How It Works");

  // JSON-LD: parses, matches the visible text.
  const blocks = await jsonLd(page);
  const business = blocks.find((b) => isType(b, "LocalBusiness"));
  const faq = blocks.find((b) => isType(b, "FAQPage"));
  expect(business, "LocalBusiness JSON-LD").toBeTruthy();
  expect(faq, "FAQPage JSON-LD").toBeTruthy();

  expect(business!.name).toBe("Porch Pickup Laundry Co.");
  expect(business!.email).toBe(email);
  expect(business!.telephone).toBe("+1-702-707-4919");
  // A service-area business: no street address, and no reviews or ratings.
  for (const k of ["address", "aggregateRating", "review", "award"]) expect(business![k]).toBeUndefined();
  const areas = (business!.areaServed as { name: string }[]).map((a) => a.name);
  expect(areas).toEqual(["Las Vegas", "Henderson", "Summerlin", "North Las Vegas"]);
  for (const a of areas) expect(text).toContain(a);
  const offers = (business!.hasOfferCatalog as { itemListElement: { price: string; priceCurrency: string }[] }).itemListElement;
  expect(offers.map((o) => o.price)).toEqual([f.perBagCents, f.rushPerBagCents, ...f.specialty.map((s) => s.cents)].map((c) => (c / 100).toFixed(2)));
  for (const o of offers) {
    expect(o.priceCurrency).toBe("USD");
    expect(text).toContain(money(Math.round(Number(o.price) * 100)));
  }

  // FAQPage: exactly the questions and answers on the page, in order.
  const visibleQ = (await page.locator("main h3").allInnerTexts()).map((s) => s.trim());
  const visibleA = await page.locator("main h3").evaluateAll((hs) => hs.map((h) => (h.nextElementSibling?.textContent ?? "").trim()));
  const entities = faq!.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
  expect(entities.length).toBeGreaterThanOrEqual(8);
  expect(entities.length).toBeLessThanOrEqual(10);
  expect(entities.map((e) => e.name)).toEqual(visibleQ);
  expect(entities.map((e) => e.acceptedAnswer.text)).toEqual(visibleA);
}

test.describe("Section 14: public facts from the app", () => {
  test("GET /api/public-facts answers the prices, share, ZIP codes and open state from settings, nothing private", async ({ request }) => {
    const res = await request.get("/api/public-facts");
    expect(res.status()).toBe(200);
    expect(res.headers()["access-control-allow-origin"]).toBe("*");
    const f = (await res.json()) as Facts & Record<string, unknown>;

    const perBag = Number(await settingValue("per_bag_cents"));
    const minBags = Number(await settingValue("min_bags"));
    const rushPct = Number(await settingValue("rush_pct"));
    const fee = Number(await settingValue("platform_fee_pct"));
    expect(f.perBagCents).toBe(perBag);
    expect(f.minBags).toBe(minBags);
    expect(f.minOrderCents).toBe(perBag * minBags);
    expect(f.rushPerBagCents).toBe(perBag + Math.round((perBag * rushPct) / 100));
    expect(f.rushMinOrderCents).toBe(perBag * minBags + Math.round((perBag * minBags * rushPct) / 100));
    expect(f.conciergePct).toBe(100 - fee);
    expect(f.tipsToConciergePct).toBe(100);
    expect(f.specialty.map((s) => s.cents)).toEqual([
      Number(await settingValue("comforter_cents")),
      Number(await settingValue("dog_bed_cents")),
      Number(await settingValue("large_blanket_cents")),
    ]);
    expect([...f.serviceZips].sort()).toEqual([...((await settingValue("service_area_zips")) as string[])].map(String).sort());
    expect(typeof f.bookingOpen).toBe("boolean");
    // Nothing that is not a public fact.
    for (const k of ["admin_emails", "adminEmails", "launch_runner_threshold", "readyCount", "threshold"]) expect(f[k]).toBeUndefined();
    expect(JSON.stringify(f)).not.toContain("@");
  });
});

test.describe("Section 14: the facts pages on porchpickuplaundry.com", () => {
  test.skip(!fs.existsSync(BUILD), "the marketing site with scripts/build-facts.mjs is not checked out next to this repo");

  let out = "";
  let facts: Facts;

  test.beforeAll(async ({ request }) => {
    facts = (await (await request.get("/api/public-facts")).json()) as Facts;
    out = fs.mkdtempSync(path.join(os.tmpdir(), "ppl-facts-"));
  });
  test.afterAll(() => {
    if (out) fs.rmSync(out, { recursive: true, force: true });
  });

  test("built from the app: loads with JavaScript off, shows the current prices, JSON-LD parses and matches (English and Spanish)", async ({ browser, baseURL }) => {
    const log = execFileSync(process.execPath, [BUILD, "--api", `${baseURL}/api/public-facts`, "--out", out], { encoding: "utf8" });
    expect(log).toContain(`Facts from ${baseURL}/api/public-facts`);

    for (const [lang, urlPath] of [["en", PATH_EN], ["es", PATH_ES]] as const) {
      const { page, close } = await openNoScript(browser, path.join(out, urlPath.slice(1), "index.html"), urlPath);
      await checkFactsPage(page, facts, lang);
      await close();
    }
    const llms = fs.readFileSync(path.join(out, "llms.txt"), "utf8");
    expect(llms).toContain(money(facts.perBagCents) + " per bag");
    expect(llms).toContain(`${SITE}${PATH_EN}`);
    expect(llms).not.toMatch(/\bpounds?\b|\blbs?\b/i);
  });

  test("a price changed in admin Settings reaches the facts page on the next build", async ({ browser, baseURL }) => {
    const before = Number(await settingValue("per_bag_cents"));
    const changed = before + 100;
    await service().from("settings").update({ value: changed }).eq("key", "per_bag_cents");
    try {
      execFileSync(process.execPath, [BUILD, "--api", `${baseURL}/api/public-facts`, "--out", out], { encoding: "utf8" });
      const { page, close } = await openNoScript(browser, path.join(out, PATH_EN.slice(1), "index.html"), PATH_EN);
      const text = await page.locator("body").innerText();
      expect(text).toContain(`${money(changed)} per bag`);
      const business = (await jsonLd(page)).find((b) => isType(b, "LocalBusiness"))!;
      const offers = (business.hasOfferCatalog as { itemListElement: { price: string }[] }).itemListElement;
      expect(offers[0].price).toBe((changed / 100).toFixed(2));
      await close();
    } finally {
      await service().from("settings").update({ value: before }).eq("key", "per_bag_cents");
    }
  });

  test("the app cannot be reached: the build keeps the last known facts instead of failing", async () => {
    const log = execFileSync(process.execPath, [BUILD, "--api", "http://127.0.0.1:9/api/public-facts", "--out", out], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    expect(log).toContain("data/facts.json (app not reachable)");
    expect(fs.existsSync(path.join(out, PATH_EN.slice(1), "index.html"))).toBe(true);
  });

  test("the published pages are exactly what the build makes from data/facts.json (no hand edits), and pass the same checks", async ({ browser }) => {
    const offline = fs.mkdtempSync(path.join(os.tmpdir(), "ppl-facts-offline-"));
    try {
      execFileSync(process.execPath, [BUILD, "--offline", "--out", offline], { encoding: "utf8" });
      const saved = JSON.parse(fs.readFileSync(path.join(SITE_DIR, "data", "facts.json"), "utf8")) as Facts;
      for (const [lang, urlPath] of [["en", PATH_EN], ["es", PATH_ES]] as const) {
        const published = path.join(SITE_DIR, urlPath.slice(1), "index.html");
        expect(fs.readFileSync(published, "utf8").replace(/\r\n/g, "\n")).toBe(fs.readFileSync(path.join(offline, urlPath.slice(1), "index.html"), "utf8"));
        const { page, close } = await openNoScript(browser, published, urlPath);
        await checkFactsPage(page, saved, lang);
        await close();
      }
      expect(fs.readFileSync(path.join(SITE_DIR, "llms.txt"), "utf8").replace(/\r\n/g, "\n")).toBe(fs.readFileSync(path.join(offline, "llms.txt"), "utf8"));
    } finally {
      fs.rmSync(offline, { recursive: true, force: true });
    }
  });

  test("home page: LocalBusiness JSON-LD parses and its prices are on the page; robots.txt, sitemap.xml and the footer link", async ({ browser }) => {
    const saved = JSON.parse(fs.readFileSync(path.join(SITE_DIR, "data", "facts.json"), "utf8")) as Facts;
    const { page, close } = await openNoScript(browser, path.join(SITE_DIR, "index.html"), "/");
    const business = (await jsonLd(page)).find((b) => isType(b, "LocalBusiness"))!;
    expect(business).toBeTruthy();
    expect(business.address).toBeUndefined();
    expect(business.aggregateRating).toBeUndefined();
    const text = await page.locator("body").innerText();
    for (const o of (business.hasOfferCatalog as { itemListElement: { price: string }[] }).itemListElement) {
      expect(text).toContain(money(Math.round(Number(o.price) * 100)));
    }
    expect(text).toContain(money(saved.perBagCents));
    expect(text).toContain("(702) 707-4919");
    expect(business.email).toBe(siteContactEmail());
    await expect(page.locator(`footer a[href="${PATH_EN}"]`)).toHaveText("Service details");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${SITE}/home_laundry_logo.png`);
    await close();

    const robots = fs.readFileSync(path.join(SITE_DIR, "robots.txt"), "utf8");
    for (const bot of ["Googlebot", "Bingbot", "OAI-SearchBot", "GPTBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot"]) {
      expect(robots).toMatch(new RegExp(`User-agent: ${bot}\\r?\\nAllow: /`));
    }
    expect(robots).not.toMatch(/Disallow:\s*\S/);
    expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
    const sitemap = fs.readFileSync(path.join(SITE_DIR, "sitemap.xml"), "utf8");
    for (const p of ["/", PATH_EN, PATH_ES]) expect(sitemap).toContain(`<loc>${SITE}${p}</loc>`);
    // The IndexNow key file holds its own name.
    const key = fs.readdirSync(SITE_DIR).find((n) => /^[0-9a-f]{32}\.txt$/.test(n));
    expect(key).toBeTruthy();
    expect(fs.readFileSync(path.join(SITE_DIR, key!), "utf8").trim()).toBe(key!.replace(".txt", ""));
  });
});

test.describe("Section 14: the app's public pages", () => {
  test("robots.txt and sitemap.xml", async ({ request, baseURL }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Disallow: /admin");
    expect(robots).toContain("Disallow: /concierge/");
    expect(robots).not.toMatch(/Disallow: \/concierge\s*$/m);
    expect(robots).toContain(`Sitemap: ${baseURL}/sitemap.xml`);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    for (const p of ["/apply", "/my-orders", "/terms", "/privacy", "/liability", "/concierge-agreement"]) expect(sitemap).toContain(`<loc>${baseURL}${p}</loc>`);
  });

  for (const [urlPath, title] of [
    ["/", "Become a Linen Concierge in Las Vegas | Porch Pickup Laundry"],
    ["/apply", "Become a Linen Concierge | Porch Pickup Laundry"],
    ["/my-orders", "My order | Porch Pickup Laundry"],
    ["/terms", "Terms of Service | Porch Pickup Laundry"],
  ] as const) {
    test(`${urlPath}: title, description, canonical link and Open Graph tags`, async ({ page, baseURL }) => {
      await page.goto(`${urlPath}${urlPath.includes("?") ? "&" : "?"}lang=en`);
      await expect(page).toHaveTitle(title);
      const description = await page.locator('meta[name="description"]').getAttribute("content");
      expect((description ?? "").length).toBeGreaterThan(40);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(new URL(canonical!).pathname).toBe(urlPath);
      expect(new URL(canonical!).origin).toBe(new URL(baseURL!).origin);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://porchpickuplaundry.com/home_laundry_logo.png");
      await expect(page.locator('meta[property="og:url"]')).toHaveCount(1);
      if (urlPath === "/" || urlPath === "/apply") expect(description).toMatch(/keep \d+% of every order plus 100% of tips/);
    });
  }

  test("a result page (launching soon) has a title and preview but stays out of search results", async ({ page }) => {
    await page.goto("/launching-soon");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
  });
});
