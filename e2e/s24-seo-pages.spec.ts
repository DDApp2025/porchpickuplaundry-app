import { test, expect, type Browser } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { service } from "./helpers";

// LAUNCH_PLAN.md section 15 (Robert, 2026-12-20): search ranking for porchpickuplaundry.com.
// The marketing site builds every page (home page in English and Spanish, facts pages, area pages, service
// pages, Linen Concierge pages, guides) from the app's settings with scripts/build-facts.mjs. These tests build
// it from this app, serve the output over HTTP, and check every page in its sitemap:
// - answers 200, has exactly one H1, a unique title, a canonical link to itself, and JSON-LD that parses;
// - FAQPage JSON-LD matches the visible questions and answers; BreadcrumbList on every inner page; Article on
//   guides; hreflang pairs point at each other; no weights, no em dashes, no street address, no ratings;
// - a price changed in admin Settings reaches every page on the next build.

const SITE_DIR = path.resolve(__dirname, "../../porchpickuplaundry.com");
const BUILD = path.join(SITE_DIR, "scripts", "build-facts.mjs");
const SITE = "https://porchpickuplaundry.com";

const money = (cents: number) => "$" + (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

type Ld = Record<string, unknown>;
const isType = (o: Ld, t: string) => (Array.isArray(o["@type"]) ? (o["@type"] as string[]).includes(t) : o["@type"] === t);

/** A tiny static server for the built folder, answering like GitHub Pages: /dir/ serves /dir/index.html. */
function serve(dir: string): Promise<{ origin: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    let file = path.join(dir, decodeURIComponent(url.pathname));
    if (url.pathname.endsWith("/")) file = path.join(file, "index.html");
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "content-type": "text/html" });
      res.end(fs.existsSync(path.join(dir, "404.html")) ? fs.readFileSync(path.join(dir, "404.html")) : "not found");
      return;
    }
    const type = file.endsWith(".html") ? "text/html; charset=utf-8" : file.endsWith(".xml") ? "application/xml" : file.endsWith(".js") ? "text/javascript" : "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ origin: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

function sitemapPaths(dir: string): string[] {
  const xml = fs.readFileSync(path.join(dir, "sitemap.xml"), "utf8");
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
    expect(m[1].startsWith(SITE + "/")).toBe(true);
    return m[1].slice(SITE.length);
  });
}

/** Every HTML page the build wrote (relative paths), as site paths. */
function builtPages(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of fs.readdirSync(d)) {
      const full = path.join(d, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (name === "index.html") out.push("/" + path.relative(dir, d).split(path.sep).join("/") + (d === dir ? "" : "/"));
    }
  };
  walk(dir);
  return out.map((p) => p.replace(/^\/\/$/, "/"));
}

async function openNoScript(browser: Browser, origin: string, urlPath: string) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  // The built page is served from the test server at its real address; nothing else is fetched.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === SITE && route.request().resourceType() === "document") {
      const res = await route.fetch({ url: origin + url.pathname });
      return route.fulfill({ response: res });
    }
    return route.abort();
  });
  const response = await page.goto(SITE + urlPath);
  return { page, response, close: () => context.close() };
}

test.describe("Section 15: every page on porchpickuplaundry.com", () => {
  test.skip(!fs.existsSync(path.join(SITE_DIR, "templates", "index.html")), "the marketing site with the section 15 build is not checked out next to this repo");

  let out = "";
  let srv: { origin: string; close: () => Promise<void> };

  test.beforeAll(async ({ baseURL }) => {
    out = fs.mkdtempSync(path.join(os.tmpdir(), "ppl-seo-"));
    // The build reads the templates, guides and assets from the site folder and writes the pages into `out`.
    execFileSync(process.execPath, [BUILD, "--api", `${baseURL}/api/public-facts`, "--out", out], { encoding: "utf8" });
    srv = await serve(out);
  });
  test.afterAll(async () => {
    if (srv) await srv.close();
    if (out) fs.rmSync(out, { recursive: true, force: true });
  });

  test("every page answers 200, has one H1, a unique title, a canonical, valid JSON-LD, and is in the sitemap", async ({ browser, request }) => {
    const paths = sitemapPaths(out);
    expect(paths.length).toBeGreaterThanOrEqual(25);
    // Every built page except the 404 page is in the sitemap, and every sitemap address was built.
    expect(new Set(builtPages(out))).toEqual(new Set(paths));
    expect(paths).not.toContain("/google52a8a4460b8acba3.html");

    const titles = new Map<string, string>();
    const descriptions = new Map<string, string>();
    for (const urlPath of paths) {
      const res = await request.get(srv.origin + urlPath);
      expect(res.status(), urlPath).toBe(200);

      const { page, close } = await openNoScript(browser, srv.origin, urlPath);
      await expect(page.locator("h1"), urlPath).toHaveCount(1);
      const title = await page.title();
      expect(title.length, urlPath).toBeGreaterThan(10);
      expect(titles.get(title), `${urlPath} has the same title as ${titles.get(title)}`).toBeUndefined();
      titles.set(title, urlPath);
      const description = (await page.locator('meta[name="description"]').getAttribute("content")) ?? "";
      expect(description.length, urlPath).toBeGreaterThan(50);
      expect(description.length, urlPath).toBeLessThanOrEqual(155);
      expect(descriptions.get(description), `${urlPath} has the same description as ${descriptions.get(description)}`).toBeUndefined();
      descriptions.set(description, urlPath);
      await expect(page.locator('link[rel="canonical"]'), urlPath).toHaveAttribute("href", SITE + urlPath);
      await expect(page.locator('meta[property="og:title"]'), urlPath).toHaveCount(1);
      await expect(page.locator('meta[property="og:image"]'), urlPath).toHaveAttribute("content", `${SITE}/home_laundry_logo.png`);
      await expect(page.locator('meta[name="twitter:card"]'), urlPath).toHaveCount(1);
      // Images say what they are and have their size set.
      for (const img of await page.locator("img").all()) {
        expect(await img.getAttribute("alt"), urlPath).not.toBeNull();
        expect(await img.getAttribute("width"), urlPath).toBeTruthy();
        expect(await img.getAttribute("height"), urlPath).toBeTruthy();
      }

      const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t) as Ld);
      expect(blocks.length, urlPath).toBeGreaterThan(0);
      for (const b of blocks) {
        expect(b["@context"]).toBe("https://schema.org");
        for (const k of ["address", "aggregateRating", "review", "award"]) expect(b[k], `${urlPath} ${k}`).toBeUndefined();
      }
      const isHome = urlPath === "/" || urlPath === "/es/";
      if (!isHome) {
        const crumbs = blocks.find((b) => isType(b, "BreadcrumbList"));
        expect(crumbs, `${urlPath} BreadcrumbList`).toBeTruthy();
        const items = crumbs!.itemListElement as { item: string; name: string }[];
        expect(items[items.length - 1].item).toBe(SITE + urlPath);
        await expect(page.locator("nav.crumbs"), urlPath).toHaveCount(1);
      } else {
        expect(blocks.find((b) => isType(b, "LocalBusiness")), urlPath).toBeTruthy();
      }
      if (urlPath.startsWith("/guides/") && urlPath !== "/guides/") {
        const article = blocks.find((b) => isType(b, "Article"));
        expect(article, `${urlPath} Article`).toBeTruthy();
        expect(article!.headline).toBe((await page.locator("h1").innerText()).trim());
        expect(String(article!.dateModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        await expect(page.locator(`time[datetime="${article!.dateModified}"]`)).toHaveCount(1);
      }

      // FAQPage: each question is on the page with exactly its answer.
      const faq = blocks.find((b) => isType(b, "FAQPage"));
      if (faq) {
        const entities = faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
        expect(entities.length, urlPath).toBeGreaterThanOrEqual(4);
        const pairs = await page.evaluate(() =>
          Array.from(document.querySelectorAll("h3, .faq-q span")).map((el) => {
            const q = (el.textContent ?? "").trim();
            let a = "";
            if (el.tagName === "H3") a = (el.nextElementSibling?.textContent ?? "").trim();
            else a = (el.closest(".faq-item")?.querySelector(".faq-a")?.textContent ?? "").trim();
            return [q, a.replace(/\s+/g, " ")];
          }),
        );
        const visible = new Map(pairs.map(([q, a]) => [q, a]));
        for (const e of entities) {
          expect(visible.has(e.name), `${urlPath}: "${e.name}" is not on the page`).toBe(true);
          expect(visible.get(e.name), `${urlPath}: answer to "${e.name}"`).toBe(e.acceptedAnswer.text.replace(/\s+/g, " "));
        }
      }

      // hreflang pairs point at each other.
      for (const alt of await page.locator('link[rel="alternate"][hreflang]').all()) {
        const lang = await alt.getAttribute("hreflang");
        const href = (await alt.getAttribute("href"))!;
        if (lang === "x-default") continue;
        const other = href.slice(SITE.length);
        expect(paths, `${urlPath} hreflang ${lang} -> ${other}`).toContain(other);
        if (other !== urlPath) {
          const html = fs.readFileSync(path.join(out, other.slice(1), "index.html"), "utf8");
          expect(html, `${other} links back to ${urlPath}`).toContain(`hreflang="${await page.locator("html").getAttribute("lang")}" href="${SITE}${urlPath}"`);
        }
      }

      const text = await page.locator("body").innerText();
      expect(text, urlPath).not.toMatch(/\b(pounds?|lbs?|libras?|kilos?)\b/i);
      expect(text, urlPath).not.toMatch(/\b(number one|#1|the best|top-rated|award-winning)\b/i);
      expect(await page.content(), urlPath).not.toContain("\u2014");
      // Section 17 A: no tag text shows on the page (a tag escaped by mistake shows as <span ... or </...).
      expect(text, urlPath).not.toMatch(/<span|<\/|&lt;/i);
      await close();
    }

    // The 404 page helps and stays out of search results.
    const missing = await request.get(srv.origin + "/no-such-page/");
    expect(missing.status()).toBe(404);
    expect(await missing.text()).toContain('name="robots" content="noindex"');
  });

  test("Linen Concierge pages: contractor wording only, the per-order example from settings, no income claims", async ({ browser, request }) => {
    const facts = (await (await request.get("/api/public-facts")).json()) as { minOrderCents: number; conciergePct: number; perBagCents: number };
    const example = money(Math.round((facts.minOrderCents * facts.conciergePct) / 100));
    for (const urlPath of ["/get-paid-to-do-laundry-from-home-las-vegas/", "/es/gane-dinero-lavando-ropa-desde-casa-las-vegas/", "/guides/earn-from-home-doing-laundry-las-vegas/"]) {
      const { page, close } = await openNoScript(browser, srv.origin, urlPath);
      const text = await page.locator("body").innerText();
      expect(text, urlPath).not.toMatch(/\b(jobs?|hire[sd]?|hiring|employees?|employment|wages?|salary|salaries|shifts?|trabajos?|empleos?|empleados?|contratar|salarios?|sueldos?|turnos?)\b/i);
      expect(text, urlPath).not.toMatch(/\bper (week|month)\b|\ba (week|month)\b|\bweekly\b|\bmonthly\b|al mes|por semana|por mes/i);
      expect(text, urlPath).toContain(`${facts.conciergePct}%`);
      if (!urlPath.startsWith("/guides/")) {
        expect(text, urlPath).toContain(example);
        await expect(page.locator('a[href^="https://app.porchpickuplaundry.com/apply"]').first()).toBeVisible();
        // Section 17 B: applicants see the apply button, never the customer waitlist banner or customer price line.
        const es = urlPath.startsWith("/es/");
        const label = es ? "Envíe su solicitud para ser Linen Concierge" : "Apply to be a Linen Concierge";
        await expect(page.locator("a.btn", { hasText: label }).first()).toBeVisible();
        expect(await page.locator(".apply-line a.btn").count(), urlPath).toBe(2);
        await expect(page.locator("[data-booking-status]"), urlPath).toHaveCount(0);
        expect(text, urlPath).not.toMatch(/Opening soon|Join the waitlist|Booking is open|lista de espera|reservas están abiertas/i);
        expect(text, urlPath).not.toMatch(/Free pickup and delivery\.|Recogida y entrega gratis\./);
      }
      await close();
    }
  });

  test("a price changed in admin Settings reaches every page on the next build", async ({ browser, baseURL }) => {
    const { data } = await service().from("settings").select("value").eq("key", "per_bag_cents").single();
    const before = Number(data!.value);
    const changed = before + 100;
    const out2 = fs.mkdtempSync(path.join(os.tmpdir(), "ppl-seo-price-"));
    await service().from("settings").update({ value: changed }).eq("key", "per_bag_cents");
    try {
      execFileSync(process.execPath, [BUILD, "--api", `${baseURL}/api/public-facts`, "--out", out2], { encoding: "utf8" });
    } finally {
      await service().from("settings").update({ value: before }).eq("key", "per_bag_cents");
    }
    const srv2 = await serve(out2);
    try {
      for (const urlPath of sitemapPaths(out2)) {
        const { page, close } = await openNoScript(browser, srv2.origin, urlPath);
        const text = await page.locator("body").innerText();
        expect(text, urlPath).toContain(money(changed));
        expect(text, urlPath).not.toContain(money(before));
        await close();
      }
      // The home page's structured price and the in-page translations follow too.
      const home = fs.readFileSync(path.join(out2, "index.html"), "utf8");
      expect(home).toContain(`"price": "${(changed / 100).toFixed(2)}"`);
      const i18n = fs.readFileSync(path.join(out2, "js", "i18n.js"), "utf8");
      expect(i18n).toContain(money(changed));
      expect(i18n).not.toContain(money(before));
    } finally {
      await srv2.close();
      fs.rmSync(out2, { recursive: true, force: true });
    }
  });

  test("the published site is exactly what the build makes (no hand edits), and the Spanish home page is Spanish", async () => {
    const offline = fs.mkdtempSync(path.join(os.tmpdir(), "ppl-seo-offline-"));
    try {
      execFileSync(process.execPath, [BUILD, "--offline", "--out", offline], { encoding: "utf8" });
      for (const urlPath of sitemapPaths(offline)) {
        const rel = urlPath.slice(1) + "index.html";
        expect(fs.readFileSync(path.join(SITE_DIR, rel), "utf8").replace(/\r\n/g, "\n"), rel).toBe(fs.readFileSync(path.join(offline, rel), "utf8"));
      }
      for (const rel of ["js/i18n.js", "sitemap.xml", "404.html", "llms.txt"]) {
        expect(fs.readFileSync(path.join(SITE_DIR, rel), "utf8").replace(/\r\n/g, "\n"), rel).toBe(fs.readFileSync(path.join(offline, rel), "utf8"));
      }
      const es = fs.readFileSync(path.join(SITE_DIR, "es", "index.html"), "utf8");
      expect(es).toContain('<html lang="es">');
      expect(es).toContain("Recogida y entrega de ropa en Las Vegas");
      expect(es).toContain('<link rel="canonical" href="https://porchpickuplaundry.com/es/">');
      // The Google Search Console file is still there, untouched.
      expect(fs.readFileSync(path.join(SITE_DIR, "google52a8a4460b8acba3.html"), "utf8").trim()).toBe("google-site-verification: google52a8a4460b8acba3.html");
    } finally {
      fs.rmSync(offline, { recursive: true, force: true });
    }
  });
});

test.describe("Section 15: the home page in a browser", () => {
  const MARKETING = "http://marketing.test";
  test.skip(!fs.existsSync(path.join(SITE_DIR, "templates", "index.html")), "the marketing site is not checked out next to this repo");

  test("the Spanish home page opens in Spanish, its switch shows English, and the booking form sits high on the page", async ({ page }) => {
    await page.route(`${MARKETING}/**`, (route) => {
      const url = new URL(route.request().url());
      const file = url.pathname === "/js/i18n.js" ? path.join(SITE_DIR, "js", "i18n.js") : url.pathname === "/es/" ? path.join(SITE_DIR, "es", "index.html") : url.pathname === "/" ? path.join(SITE_DIR, "index.html") : "";
      if (!file) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ status: 200, contentType: file.endsWith(".js") ? "text/javascript" : "text/html", body: fs.readFileSync(file, "utf8") });
    });
    await page.route("https://app.porchpickuplaundry.com/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"open":false}' }));
    await page.goto(`${MARKETING}/es/`);
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.locator("h1")).toContainText("Recogida y entrega de ropa en Las Vegas");
    await expect(page.locator('[data-lang="es"]').first()).toHaveAttribute("aria-pressed", "true");
    // The booking (or waitlist) section comes right after the first screen, before How it works.
    const order = await page.evaluate(() => Array.from(document.querySelectorAll("main > section")).map((s) => s.id || s.className));
    expect(order.indexOf("get-started")).toBe(1);
    expect(order.indexOf("get-started")).toBeLessThan(order.indexOf("how"));

    await page.goto(`${MARKETING}/`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page).toHaveTitle("Laundry Pickup and Delivery in Las Vegas | Porch Pickup Laundry");
    await expect(page.locator("footer a[href='/laundry-pickup-henderson-nv/']")).toBeVisible();
    await expect(page.locator("footer a[href='/guides/']")).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(width).toBeLessThanOrEqual(0);
  });
});
