import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { OPEN_THRESHOLD } from "./global-setup";
import { FILES, service, signInAsAdmin, uniqueEmail } from "./helpers";
import { book, bookingFields, MARKETING_ORIGIN, payOnCheckout } from "./payment-helpers";
import { cron } from "./tip-helpers";

// LAUNCH_PLAN.md section 13 (Robert, 2026-12-19): what one bag is (A), and channel tracking (B). Every public entry
// page takes ?src=tag; the tag is kept for the visit (through the Stripe payment page) and stored as `channel` on
// waitlist sign-ups, Linen Concierge applications and orders. No tag is "direct"; a bad tag is cleaned.

const db = () => service();
const APP = "https://app.porchpickuplaundry.com";
const MARKETING_INDEX = path.resolve(__dirname, "../../porchpickuplaundry.com/index.html");
const html = fs.existsSync(MARKETING_INDEX) ? fs.readFileSync(MARKETING_INDEX, "utf8") : "";
const I18N = path.join(path.dirname(MARKETING_INDEX), "js", "i18n.js");
const BAG_EN = "One bag is a standard 13-gallon kitchen bag, tied closed.";
const BAG_ES = "Una bolsa es una bolsa de cocina estándar de 13 galones, cerrada con un nudo.";
const BAG_CONCIERGE = "A bag is a standard 13-gallon kitchen bag, tied closed. If a customer uses larger bags, count each 13 gallons as one bag.";

/** Serves porchpickuplaundry.com (this repo's sibling checkout) at MARKETING_ORIGIN, with its app calls sent to the test app. */
async function openSite(page: Page, baseURL: string, query = "") {
  await page.route(`${APP}/**`, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(APP, baseURL) });
    return route.fulfill({ response });
  });
  await page.route(`${MARKETING_ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/js/i18n.js") return route.fulfill({ status: 200, contentType: "text/javascript", body: fs.readFileSync(I18N, "utf8") });
    return route.fulfill({ status: 200, contentType: "text/html", body: html });
  });
  await page.goto(`${MARKETING_ORIGIN}/${query}`);
}

async function setThreshold(n: number) {
  await db().from("settings").upsert({ key: "launch_runner_threshold", value: n });
}

async function fillApplication(page: Page, name: string, email: string) {
  const nextYear = `${new Date().getFullYear() + 1}-06-30`;
  const fields: Record<string, string> = {
    name, email, phone: "7025550101", street: "100 Test Ave", city: "Las Vegas", zip: "89101",
    vehicle_make: "Toyota", vehicle_model: "Camry", vehicle_year: "2019", vehicle_plate: "ABC123",
    dl_number: "1234567890", dl_expires: nextYear,
    insurance_carrier: "Test Mutual", insurance_policy: "POL-1", insurance_expires: nextYear,
    washer_brand: "Maytag", dryer_brand: "Maytag",
    ref_name: "Pat Reference", ref_phone: "7025550199", ref_relationship: "Former manager",
  };
  for (const [n, v] of Object.entries(fields)) await page.locator(`[name="${n}"]`).fill(v);
  await page.getByRole("radio", { name: "10 miles", exact: true }).check();
  await page.locator('select[name="washer_type"]').selectOption("front_load");
  await page.locator('select[name="dryer_type"]').selectOption("electric");
  await page.locator('input[name="doc_drivers_license"]').setInputFiles(FILES.jpg("license.jpg"));
  await page.locator('input[name="doc_vehicle_reg"]').setInputFiles(FILES.pdf("registration.pdf"));
  await page.locator('input[name="doc_insurance_card"]').setInputFiles(FILES.png("insurance.png"));
  await page.locator('input[name="doc_equipment_photo"]').setInputFiles(FILES.jpg("washer.jpg"));
  for (const n of ["confirm_age", "confirm_equipment", "consent_verify", "agree_ic", "agree_terms"]) await page.locator(`input[name="${n}"]`).check();
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page).toHaveURL(/\/apply\/thanks$/);
}

async function channelOf(table: "waitlist" | "runners" | "orders", email: string) {
  const { data } = await db().from(table).select("channel").ilike("email", email).order("created_at", { ascending: false }).limit(1).single();
  return data?.channel;
}

test.describe("Channel tracking from porchpickuplaundry.com", () => {
  test.skip(!html, "the marketing site is not checked out next to this repo");

  test("a tag on the site link is stored on a waitlist sign-up, and kept for the rest of the visit", async ({ page, baseURL, request }) => {
    await setThreshold(1000);
    try {
      await openSite(page, baseURL!, "?src=nextdoor");
      await expect(page.locator("#launchBox")).toHaveClass(/show/);
      const email = uniqueEmail("s22-wait");
      await page.locator("#launchName").fill("Nia Neighbor");
      await page.locator("#launchEmail").fill(email);
      await page.locator("#launchZip").fill("89101");
      await page.locator("#launchForm").getByRole("button", { name: "Join the waitlist" }).click();
      await expect(page.locator("#launchThanks")).toBeVisible();
      expect(await channelOf("waitlist", email)).toBe("nextdoor");

      // Later in the same visit, without ?src, the tag is still there: on links into the app too.
      await page.goto(`${MARKETING_ORIGIN}/#faq`);
      await expect(page.locator(`a[href^="${APP}/apply"]`).first()).toHaveAttribute("href", /[?&]src=nextdoor(&|$)/);
    } finally {
      await setThreshold(OPEN_THRESHOLD);
      expect((await cron(request)).status()).toBe(200);
    }
  });

  test("a tag carried from the site to the app is stored on a Linen Concierge application", async ({ page, baseURL }) => {
    await openSite(page, baseURL!, "?src=craigslist");
    const href = await page.locator(`a[href^="${APP}/apply"]`).first().getAttribute("href");
    expect(href).toMatch(/[?&]src=craigslist(&|$)/);
    // The link into the app (as the browser would follow it); the app keeps the tag for the visit.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto(`${href!.replace(APP, baseURL!)}&full=1`);
    const email = uniqueEmail("s22-apply");
    await fillApplication(page, "Cory Craig", email);
    expect(await channelOf("runners", email)).toBe("craigslist");
  });

  test("a tag carried from the site through the Stripe payment page is stored on the paid order", async ({ page, baseURL }) => {
    await openSite(page, baseURL!, "?src=fb-ad");
    const f = page.locator("#pickupForm");
    await expect(f).toBeVisible();
    const email = uniqueEmail("s22-paid");
    await f.locator('[name="name"]').fill("Fay Facebook");
    await f.locator('[name="phone"]').fill("7025550181");
    await f.locator('[name="email"]').fill(email);
    await f.locator('[name="street"]').fill("300 Main St");
    await f.locator('[name="city"]').fill("Las Vegas");
    await f.locator('[name="zip"]').fill("89101");
    await f.locator('[name="pickup_date"]').fill(bookingFields().pickup_date);
    await f.locator('[name="window"]').selectOption({ index: 2 });
    await f.locator('[name="bags"]').selectOption({ value: "2 bags" });
    const answer = page.waitForResponse((r) => r.url().endsWith("/api/bookings") && r.request().method() === "POST");
    await f.getByRole("button", { name: "Continue to payment" }).click();
    const json = (await (await answer).json()) as { orderId: string; checkoutUrl: string };
    expect(json.checkoutUrl).toBeTruthy();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto(json.checkoutUrl);
    await payOnCheckout(page, json.orderId);
    const { data: order } = await db().from("orders").select("status, channel").eq("id", json.orderId).single();
    expect(order).toEqual({ status: "pending", channel: "fb-ad" });
  });
});

test.describe("Channel tracking in the app", () => {
  test("a visit with no tag is stored as direct (waitlist, application, order)", async ({ page, request }) => {
    const wEmail = uniqueEmail("s22-direct-wait");
    const w = await request.post("/api/waitlist", { multipart: { name: "Dee Direct", email: wEmail, zip: "90210", language: "en" }, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
    expect(w.status()).toBe(201);
    expect(await channelOf("waitlist", wEmail)).toBe("direct");

    const b = await book(request, bookingFields({ name: "Dee Direct" }));
    const { data: order } = await db().from("orders").select("channel").eq("id", b.orderId).single();
    expect(order?.channel).toBe("direct");

    const aEmail = uniqueEmail("s22-direct-apply");
    await page.goto("/apply?full=1");
    await fillApplication(page, "Dee Direct", aEmail);
    expect(await channelOf("runners", aEmail)).toBe("direct");
  });

  test("a bad tag is cleaned: lowercase letters, digits and hyphens, 30 characters at most", async ({ page, request }) => {
    const wEmail = uniqueEmail("s22-bad-wait");
    const w = await request.post("/api/waitlist", {
      multipart: { name: "Bea Bad", email: wEmail, zip: "89101", language: "en", src: "  FB_Groups!! <b>Summer</b> 2026 extra long tag here" },
      headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" },
    });
    expect(w.status()).toBe(201);
    expect(await channelOf("waitlist", wEmail)).toBe("fbgroupsbsummerb2026extralongt");

    // Only symbols: nothing left, so "direct".
    const b = await book(request, bookingFields({ src: "!!!***" }));
    const { data: order } = await db().from("orders").select("channel").eq("id", b.orderId).single();
    expect(order?.channel).toBe("direct");

    // On an app page link: the app home with a messy tag, then an application later in the visit.
    await page.goto("/?src=Next%20Door%20AD!");
    const aEmail = uniqueEmail("s22-bad-apply");
    await page.goto("/apply?full=1");
    await fillApplication(page, "Bea Bad", aEmail);
    expect(await channelOf("runners", aEmail)).toBe("nextdoorad");
  });

  test("the admin Sources page counts each tag in the date range and all time; Source lines in admin", async ({ page }) => {
    const tag = `e2e-${Date.now().toString(36)}`;
    const now = new Date();
    const old = new Date(Date.now() - 40 * 24 * 3600_000).toISOString();
    const customer = uniqueEmail("s22-src-cust");
    // 2 waitlist sign-ups (one 40 days ago), 2 applications (one approved), 3 orders by one customer: an old paid
    // first order, a paid second order this week, and an unpaid one (never counted).
    // (Every row of a multi-row insert names the same columns: PostgREST sends null for a missing one.)
    const { error: wError } = await db().from("waitlist").insert([
      { email: uniqueEmail("s22-src-w1"), zip: "89101", channel: tag, source: "not_open", created_at: now.toISOString() },
      { email: uniqueEmail("s22-src-w2"), zip: "89101", channel: tag, source: "not_open", created_at: old },
    ]);
    expect(wError).toBeNull();
    const base = { phone: "7025550111", home_address: { street: "1 A St", city: "Las Vegas", state: "NV", zip: "89101" }, travel_miles: 5, channel: tag };
    const { data: apps } = await db()
      .from("runners")
      .insert([
        { ...base, name: "Src Pending", email: uniqueEmail("s22-src-r1"), status: "pending", approved_at: null },
        { ...base, name: "Src Approved", email: uniqueEmail("s22-src-r2"), status: "approved", approved_at: now.toISOString() },
      ])
      .select("id, name");
    const order = { name: "Src Customer", phone: "7025550112", email: customer, street: "1 B St", city: "Las Vegas", state: "NV", zip: "89101", pickup_date: bookingFields().pickup_date, window: "am" as const, estimated_bags: 2, total_cents: 3598, platform_fee_cents: 360, runner_payout_cents: 3238, source: "e2e", channel: tag };
    const { data: orders, error } = await db()
      .from("orders")
      .insert([
        { ...order, status: "completed" as const, created_at: old },
        { ...order, status: "pending" as const, created_at: now.toISOString() },
        { ...order, status: "awaiting_payment" as const, created_at: now.toISOString() },
      ])
      .select("id, status");
    expect(error).toBeNull();

    await signInAsAdmin(page);
    await page.goto("/admin/sources");
    const row = page.getByTestId(`source-${tag}`);
    const cell = async (key: string) => [await row.getByTestId(`source-${tag}-${key}`).getByTestId("range").innerText(), await row.getByTestId(`source-${tag}-${key}`).getByTestId("all").innerText()];
    expect(await cell("waitlist")).toEqual(["1", "2"]);
    expect(await cell("applications")).toEqual(["2", "2"]);
    expect(await cell("approved")).toEqual(["1", "1"]);
    expect(await cell("firstOrders")).toEqual(["0", "1"]);
    expect(await cell("orders")).toEqual(["1", "2"]);
    // Known tags are listed first, in Robert's order, even with no visits yet.
    const order1 = await page.getByTestId("sources-table").locator("tbody tr td:first-child").allInnerTexts();
    expect(order1.slice(0, 11)).toEqual(["fb-groups", "fb-page", "fb-ad", "instagram", "nextdoor", "nextdoor-ad", "craigslist", "google", "text", "outreach", "direct"]);
    // A range that includes 40 days ago counts the old ones too.
    const from = new Date(Date.now() - 45 * 24 * 3600_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
    await page.goto(`/admin/sources?from=${from}`);
    expect(await cell("orders")).toEqual(["2", "2"]);
    expect(await cell("firstOrders")).toEqual(["1", "1"]);

    // The Source line on an application, an order and the waitlist.
    const approved = apps!.find((a) => a.name === "Src Approved")!;
    await page.goto(`/admin/applications/${approved.id}`);
    await expect(page.locator("body")).toContainText(`Source${tag}`);
    const paid = orders!.find((o) => o.status === "pending")!;
    await page.goto(`/admin/orders/${paid.id}`);
    await expect(page.locator("body")).toContainText(`Source${tag}`);
    await page.goto("/admin/waitlist");
    await expect(page.getByTestId("waitlist-source").filter({ hasText: tag }).first()).toBeVisible();
  });
});

test.describe("What one bag is", () => {
  test("customer pages and the site say it near the price; the Linen Concierge pages say how to count larger bags", async ({ page, baseURL }) => {
    await page.goto("/?lang=en");
    await expect(page.getByTestId("runner-hero").getByTestId("bag-definition")).toHaveText(BAG_CONCIERGE);
    await page.goto("/?lang=es");
    await expect(page.getByTestId("runner-hero").getByTestId("bag-definition")).toContainText("cuente cada 13 galones como una bolsa");

    const b = await book(page.request, bookingFields({ language: "es" }));
    await page.goto(b.checkoutUrl);
    await page.getByRole("button", { name: "Pay (test)" }).click();
    await expect(page.getByTestId("payment-receipt-page")).toBeVisible();
    await expect(page.getByTestId("bag-definition")).toHaveText(BAG_ES);

    if (html) {
      await openSite(page, baseURL!);
      await expect(page.locator('[data-i18n="pricing.bagDef"]')).toHaveText(BAG_EN);
      await expect(page.locator('[data-i18n="form.bagDef"]')).toHaveText(BAG_EN);
      await expect(page.locator("body")).not.toContainText(/\b\d+\s?(lb|lbs|pounds?)\b/i);
    }
  });
});
