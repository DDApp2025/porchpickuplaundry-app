import fs from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { seedApprovedRunner, signInAsRunnerViaLink } from "./admin-helpers";
import { OPEN_THRESHOLD } from "./global-setup";
import { latestEmail, service, signInAsAdmin, uniqueEmail } from "./helpers";
import { bookAndPay, book, bookingFields, MARKETING_ORIGIN, payOnCheckout, paymentsOf } from "./payment-helpers";
import { cron, orderRow } from "./tip-helpers";

// Robert's launch rules (2026-12-19): the waitlist instead of payment until enough Linen Concierges are ready, the
// opening email, dropping back, a paid order nobody accepts, a Linen Concierge giving an order back, out of area,
// and the admin's real paid test booking. Booking is opened for the other tests by e2e/global-setup.ts; each test
// here that closes it opens it again before it ends.

const WAITLIST_TEXT =
  "We're launching in your area soon. Porch Pickup Laundry isn't picking up at your address just yet. Leave your name, email and ZIP code and we'll email you the day we open near you. No payment is taken today.";
const THANKS_TEXT = "You're on the list. We'll email you as soon as pickups start in your area. Thank you for your interest in Porch Pickup Laundry.";
const OPEN_SUBJECT = "Porch Pickup Laundry is now open in your area";

const db = () => service();

async function adminEmails(): Promise<string[]> {
  const { data } = await db().from("settings").select("value").eq("key", "admin_emails").single();
  return (data?.value as string[]) ?? [];
}

async function setThreshold(n: number) {
  await db().from("settings").upsert({ key: "launch_runner_threshold", value: n });
}

/** Closes booking (more Linen Concierges needed than exist); `notice` runs the 15 minute job so the change is noticed. */
async function closeBooking(request: APIRequestContext, notice = false) {
  await setThreshold(1000);
  if (notice) expect((await cron(request)).status()).toBe(200);
}

/** Opens booking again, as the other tests expect, and lets the 15 minute job notice it. */
async function reopenBooking(request: APIRequestContext) {
  await setThreshold(OPEN_THRESHOLD);
  expect((await cron(request)).status()).toBe(200);
}

async function emailsSince(template: string, since: Date, filter: { to?: string; orderId?: string } = {}) {
  let q = db().from("email_log").select("to_email, subject, body_text").eq("template", template).gte("created_at", since.toISOString());
  if (filter.to) q = q.eq("to_email", filter.to);
  if (filter.orderId) q = q.eq("related_order_id", filter.orderId);
  const { data } = await q;
  return data ?? [];
}

function vegasDays(days: number) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function vegasHour() {
  return Number(new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false })) % 24;
}

const joinWaitlist = (request: APIRequestContext, fields: Record<string, string>) =>
  request.post("/api/waitlist", { multipart: { language: "en", source: "not_open", ...fields }, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });

/** A paid-for order straight in the database: pending, nobody has accepted it. */
async function insertPendingOrder(overrides: Record<string, unknown>) {
  const { data, error } = await db()
    .from("orders")
    .insert({
      name: "Nell Nobody",
      phone: "7025550166",
      email: uniqueEmail("s21-nobody"),
      street: "5 Quiet St",
      city: "Las Vegas",
      state: "NV",
      zip: "89101",
      pickup_date: vegasDays(2),
      window: "pm",
      estimated_bags: 2,
      status: "pending",
      total_cents: 3598,
      platform_fee_cents: 360,
      runner_payout_cents: 3238,
      source: "e2e",
      ...overrides,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(`insert order: ${error?.message}`);
  return data;
}

test.describe("Rule 1: booking not open yet", () => {
  test.afterEach(async ({ request }) => reopenBooking(request));

  test("the booking form takes no order and no payment, and offers the waitlist (English and Spanish)", async ({ request }) => {
    await closeBooking(request);
    const status = await request.get("/api/booking-status", { headers: { Origin: MARKETING_ORIGIN } });
    expect(status.status()).toBe(200);
    expect(status.headers()["access-control-allow-origin"]).toBe(MARKETING_ORIGIN);
    expect(await status.json()).toEqual({ open: false });

    const fields = bookingFields({ name: "Wren Waiting" });
    const res = await request.post("/api/bookings", { multipart: fields, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: false, notOpen: true, zip: "89101", message: WAITLIST_TEXT, waitlistUrl: expect.stringMatching(/\/api\/waitlist$/) });
    const { data: orders } = await db().from("orders").select("id").eq("email", fields.email);
    expect(orders ?? []).toHaveLength(0);

    const es = await request.post("/api/bookings", { multipart: { ...bookingFields(), language: "es" }, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
    expect((await es.json()).message).toBe(
      "Pronto llegaremos a su zona. Porch Pickup Laundry todavía no recoge en su dirección. Déjenos su nombre, correo electrónico y código postal y le escribiremos el día que abramos cerca de usted. Hoy no se cobra nada.",
    );

    // A plain form post (no script) lands on the waitlist page, which takes the sign-up without a script too.
    const plain = await request.post("/api/bookings", { multipart: bookingFields(), headers: { Origin: MARKETING_ORIGIN }, maxRedirects: 0 });
    expect(plain.status()).toBe(303);
    expect(plain.headers()["location"]).toMatch(/\/launching-soon\?zip=89101&lang=en$/);
  });

  test("the waitlist stores each email once, emails the admins once, and thanks the visitor", async ({ request, page }) => {
    await closeBooking(request);
    const email = uniqueEmail("s21-wait");
    const first = await joinWaitlist(request, { name: "Wren Waiting", email: email.toUpperCase(), zip: "89101" });
    expect(first.status()).toBe(201);
    expect(await first.json()).toEqual({ ok: true, alreadyJoined: false, message: THANKS_TEXT });
    const again = await joinWaitlist(request, { name: "Wren W.", email, zip: "89102", language: "es" });
    expect(again.status()).toBe(200);
    expect(await again.json()).toEqual({
      ok: true,
      alreadyJoined: true,
      message: "Ya está en la lista. Le escribiremos en cuanto empecemos a recoger en su zona. Gracias por su interés en Porch Pickup Laundry.",
    });
    const { data: rows } = await db().from("waitlist").select("name, email, zip, language, source").ilike("email", email);
    expect(rows).toEqual([{ name: "Wren W.", email, zip: "89102", language: "es", source: "not_open" }]);
    const { data: alerts } = await db().from("email_log").select("to_email, body_text").eq("template", "admin-waitlist-join").ilike("body_text", `%${email}%`);
    expect(alerts!.map((a) => a.to_email).sort()).toEqual((await adminEmails()).sort());
    expect(alerts![0].body_text).toContain("Wren Waiting");

    // The page for a plain form post: Robert's text, the sign-up, then the thank-you.
    await page.goto("/launching-soon?zip=89101&lang=en");
    await expect(page.getByTestId("launching-soon")).toContainText("We're launching in your area soon.");
    await expect(page.getByTestId("launching-soon")).toContainText("No payment is taken today.");
    const plainEmail = uniqueEmail("s21-wait-plain");
    await page.getByLabel("Name").fill("Pia Plain");
    await page.getByLabel("Email").fill(plainEmail);
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByTestId("waitlist-joined")).toHaveText(THANKS_TEXT);
    const { data: plainRow } = await db().from("waitlist").select("name, zip, source").eq("email", plainEmail).single();
    expect(plainRow).toEqual({ name: "Pia Plain", zip: "89101", source: "not_open" });
  });
});

test.describe("Rule 2 and 3: opening and dropping back", () => {
  test.afterEach(async ({ request }) => reopenBooking(request));

  test("opening emails each waitlisted person in the service area once, in their language, and emails the admins", async ({ request }) => {
    await closeBooking(request, true);
    const en = uniqueEmail("s21-open-en");
    const es = uniqueEmail("s21-open-es");
    const far = uniqueEmail("s21-open-far");
    expect((await joinWaitlist(request, { name: "Olive Opening", email: en, zip: "89101" })).ok()).toBe(true);
    expect((await joinWaitlist(request, { name: "Elena Apertura", email: es, zip: "89102", language: "es" })).ok()).toBe(true);
    expect((await joinWaitlist(request, { name: "Fay Far", email: far, zip: "90210", source: "out_of_area" })).ok()).toBe(true);

    const since = new Date(Date.now() - 1000);
    await reopenBooking(request);
    const enMail = await latestEmail(en, { template: "customer-waitlist-open", since });
    expect(enMail.subject).toBe(OPEN_SUBJECT);
    expect(enMail.body_text).toContain("$17.99");
    expect(enMail.body_text).toContain("24 hours");
    expect(enMail.body_text).toContain("Book your first pickup");
    expect(enMail.body_text).toContain("/#get-started");
    const esMail = await latestEmail(es, { template: "customer-waitlist-open", since });
    expect(esMail.body_text).toContain("Reserve su primera recogida");
    // Outside the service area: not told "now open in your area".
    expect(await emailsSince("customer-waitlist-open", since, { to: far })).toHaveLength(0);
    // The admins hear that booking opened.
    const opened = (await emailsSince("admin-launch-status", since)).filter((m) => m.subject.startsWith("Booking is open"));
    expect(opened.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());

    // Once only: another run sends nothing more.
    expect((await cron(request)).status()).toBe(200);
    expect(await emailsSince("customer-waitlist-open", since, { to: en })).toHaveLength(1);
    expect((await emailsSince("admin-launch-status", since)).filter((m) => m.subject.startsWith("Booking is open"))).toHaveLength(opened.length);
    const { data: row } = await db().from("waitlist").select("notified_at").eq("email", en).single();
    expect(row?.notified_at).toBeTruthy();
  });

  test("dropping back: new bookings go to the waitlist, the admins are emailed, and an order already booked carries on when paid", async ({ page, request }) => {
    // Booked while open, paid after booking closed.
    const booked = await book(request, bookingFields());
    const since = new Date(Date.now() - 1000);
    await closeBooking(request, true);
    const closed = (await emailsSince("admin-launch-status", since)).filter((m) => m.subject.startsWith("Booking is back on the waitlist"));
    expect(closed.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
    const res = await request.post("/api/bookings", { multipart: bookingFields(), headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
    expect((await res.json()).notOpen).toBe(true);

    await page.goto(booked.checkoutUrl);
    await payOnCheckout(page, booked.orderId);
    // Straight to the Linen Concierges: paid orders never wait as "Waiting for Linen Concierges" now.
    expect((await orderRow(booked.orderId)).status).toBe("pending");
  });
});

test.describe("Rule 4: a paid order nobody accepts", () => {
  test("12 hours without a Linen Concierge: the admins are emailed once", async ({ request }) => {
    const order = await insertPendingOrder({ pickup_date: vegasDays(3) });
    await db().from("orders").update({ pending_since: new Date(Date.now() - 11 * 3600_000).toISOString() }).eq("id", order.id);
    await cron(request);
    expect(await emailsSince("admin-order-unaccepted", new Date(0), { orderId: order.id })).toHaveLength(0);
    await db().from("orders").update({ pending_since: new Date(Date.now() - 12.5 * 3600_000).toISOString() }).eq("id", order.id);
    await cron(request);
    await cron(request);
    const alerts = await emailsSince("admin-order-unaccepted", new Date(0), { orderId: order.id });
    expect(alerts.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
    expect(alerts[0].body_text).toContain("refunds the customer in full");
  });

  test("6 PM the evening before pickup comes first when it is sooner than 12 hours", async ({ request }) => {
    // Only real clock times can be used here: before 10 AM a pickup this afternoon is checked (6 PM yesterday has
    // passed, the cancel time has not), from 6 PM a pickup tomorrow afternoon; in between, a pickup tomorrow is
    // checked to be not due yet (6 PM today has not come). The unit tests check every hour (src/lib/unaccepted.test.ts).
    const hour = vegasHour();
    const pickup = hour < 10 ? vegasDays(0) : vegasDays(1);
    const due = hour < 10 || hour >= 18;
    const order = await insertPendingOrder({ pickup_date: pickup, window: "pm" });
    await db().from("orders").update({ pending_since: new Date(Date.now() - 3600_000).toISOString() }).eq("id", order.id);
    await cron(request);
    const alerts = await emailsSince("admin-order-unaccepted", new Date(0), { orderId: order.id });
    expect(alerts.length > 0).toBe(due);
    expect((await orderRow(order.id)).status).toBe("pending");
  });

  test("2 hours before the window: canceled, refunded in full once, and the customer and admins are emailed", async ({ page, request }) => {
    const b = await bookAndPay(page, request);
    expect((await orderRow(b.orderId)).status).toBe("pending");
    // The pickup window has come within 2 hours with nobody accepting (moved to yesterday so it is due at any hour).
    await db().from("orders").update({ pickup_date: vegasDays(-1) }).eq("id", b.orderId);
    expect((await cron(request)).status()).toBe(200);
    expect((await cron(request)).status()).toBe(200);

    const after = await orderRow(b.orderId);
    expect(after.status).toBe("canceled");
    const payments = await paymentsOf(b.orderId);
    expect(payments[0]).toMatchObject({ kind: "booking", amount_cents: 3598, refunded_cents: 3598 });
    const mail = await latestEmail(b.fields.email, { template: "customer-order-canceled" });
    expect(mail.body_text).toContain(
      "We're sorry. We could not schedule a Linen Concierge for your pickup, so we have canceled it and refunded your $35.98 in full. Nothing more is needed from you.",
    );
    expect(await emailsSince("customer-order-canceled", new Date(0), { orderId: b.orderId })).toHaveLength(1);
    const admin = await emailsSince("admin-order-auto-canceled", new Date(0), { orderId: b.orderId });
    expect(admin.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
    expect(admin[0].body_text).toContain("$35.98");
  });

  test("an accepted order is never canceled by the 2 hour rule", async ({ request }) => {
    const runner = await seedApprovedRunner("s21-keeper");
    const order = await insertPendingOrder({ pickup_date: vegasDays(-1) });
    await db().from("orders").update({ status: "accepted", runner_id: runner.id, accepted_at: new Date().toISOString() }).eq("id", order.id);
    await cron(request);
    expect((await orderRow(order.id)).status).toBe("accepted");
  });
});

test("Rule 5: a Linen Concierge gives an order back: on Available again, the others and the admins are emailed", async ({ page, request }) => {
  const b = await bookAndPay(page, request, { pickup_date: vegasDays(3) });
  const leaving = await seedApprovedRunner("s21-leaving");
  const other = await seedApprovedRunner("s21-other");
  await db().from("orders").update({ status: "accepted", runner_id: leaving.id, accepted_at: new Date().toISOString() }).eq("id", b.orderId);
  const since = new Date(Date.now() - 1000);

  await signInAsRunnerViaLink(page, leaving.email);
  await page.goto(`/concierge/order/${b.orderId}`);
  await page.getByLabel("Give this order back (optional reason)").fill("Car trouble");
  await page.getByRole("button", { name: "Release order" }).click();
  await expect(page).toHaveURL(/\/concierge/);

  const after = await orderRow(b.orderId);
  expect(after).toMatchObject({ status: "pending", runner_id: null });
  // Rule 4 counts again from the release.
  expect(new Date(after.pending_since!).getTime()).toBeGreaterThanOrEqual(since.getTime());
  expect(await emailsSince("runner-order-available", since, { to: other.email, orderId: b.orderId })).toHaveLength(1);
  expect(await emailsSince("runner-order-available", since, { to: leaving.email })).toHaveLength(0);
  const admin = await emailsSince("admin-order-released", since, { orderId: b.orderId });
  expect(admin.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
  expect(admin[0].body_text).toContain("Car trouble");
});

test("Rule 6: out of area never charges and takes the same waitlist sign-up, even while booking is closed", async ({ page, request }) => {
  await closeBooking(request);
  try {
    const fields = bookingFields({ zip: "90210", city: "Beverly Hills", state: "CA" });
    const res = await request.post("/api/bookings", { multipart: fields, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
    expect((await res.json()).outOfArea).toBe(true);
    const { data: orders } = await db().from("orders").select("id").eq("email", fields.email);
    expect(orders ?? []).toHaveLength(0);

    await page.goto("/out-of-area?zip=90210&lang=en");
    await expect(page.getByTestId("out-of-area")).toContainText("Leave your name, email and ZIP code");
    const email = uniqueEmail("s21-area");
    await page.getByLabel("Name").fill("Andy Area");
    await page.getByLabel("Email").fill(email);
    await expect(page.getByLabel("ZIP code")).toHaveValue("90210");
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByTestId("waitlist-joined")).toHaveText(THANKS_TEXT);
    const { data: row } = await db().from("waitlist").select("name, zip, source").eq("email", email).single();
    expect(row).toEqual({ name: "Andy Area", zip: "90210", source: "out_of_area" });

    // A "not open" sign-up with a ZIP we do not serve is kept as out of area (not told "now open" later).
    const farEmail = uniqueEmail("s21-area-far");
    await joinWaitlist(request, { email: farEmail, zip: "90210" });
    const { data: farRow } = await db().from("waitlist").select("source").eq("email", farEmail).single();
    expect(farRow?.source).toBe("out_of_area");
  } finally {
    await reopenBooking(request);
  }
});

test.describe("Rule 8: the admin's real paid test booking", () => {
  test.afterEach(async ({ request }) => reopenBooking(request));

  test("works while the waitlist shows, and is marked as a test", async ({ page, request }) => {
    await closeBooking(request);
    await signInAsAdmin(page);
    await page.goto("/admin");
    await page.getByTestId("test-booking-link").click();
    await expect(page.getByTestId("test-booking-page")).toBeVisible();
    const email = uniqueEmail("s21-admin-test");
    await page.getByLabel("Email (gets the customer emails)").fill(email);
    await page.getByLabel("Street address").fill("1 Test Booking Way");
    await page.getByTestId("test-booking-submit").click();
    await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
    const { data: order } = await db().from("orders").select("id, status, source, order_details").eq("email", email).single();
    expect(order).toMatchObject({ status: "awaiting_payment", source: "admin_test" });
    expect(order?.order_details).toMatch(/^TEST BOOKING by admin /);
    await payOnCheckout(page, order!.id);
    expect((await orderRow(order!.id)).status).toBe("pending");

    // Even with the admin's sign-in, a post from another site is refused.
    const cross = await page.request.post("/admin/test-booking/start", {
      form: { ...bookingFields({ email: uniqueEmail("s21-cross") }), street: "3 Cross St" },
      headers: { Origin: "https://evil.example" },
      maxRedirects: 0,
    });
    expect(cross.status()).toBe(403);
  });

  test("cannot be reached by anyone else", async ({ page, request }) => {
    await closeBooking(request);
    // Not signed in: the form posts nothing through.
    const email = uniqueEmail("s21-sneaky");
    const anon = await request.post("/admin/test-booking/start", {
      form: { ...bookingFields({ email }), street: "2 Sneaky St" },
      maxRedirects: 0,
    });
    expect(anon.status()).toBeGreaterThanOrEqual(300);
    expect(anon.headers()["location"] ?? "").not.toMatch(/stripe-checkout/);
    // From another site, not signed in: sent to sign in, nothing booked.
    const cross = await request.post("/admin/test-booking/start", { form: bookingFields({ email }), headers: { Origin: "https://evil.example" }, maxRedirects: 0 });
    expect(cross.headers()["location"] ?? "").not.toMatch(/stripe-checkout/);
    // A signed-in Linen Concierge is sent away from the page and the form.
    const runner = await seedApprovedRunner("s21-not-admin");
    await signInAsRunnerViaLink(page, runner.email);
    await page.goto("/admin/test-booking");
    await expect(page).toHaveURL(/\/$/);
    const viaRunner = await page.request.post("/admin/test-booking/start", { form: bookingFields({ email }), maxRedirects: 0 });
    expect(viaRunner.headers()["location"] ?? "").not.toMatch(/stripe-checkout/);
    const { data: orders } = await db().from("orders").select("id").eq("email", email);
    expect(orders ?? []).toHaveLength(0);
  });
});

test.describe("Rules 1 and 6 on porchpickuplaundry.com", () => {
  const MARKETING_INDEX = path.resolve(__dirname, "../../porchpickuplaundry.com/index.html");
  const html = fs.existsSync(MARKETING_INDEX) ? fs.readFileSync(MARKETING_INDEX, "utf8") : "";
  const I18N = path.join(path.dirname(MARKETING_INDEX), "js", "i18n.js");
  test.skip(!html.includes("launchBox"), "the marketing site with the waitlist box is not checked out next to this repo");
  const APP = "https://app.porchpickuplaundry.com";

  async function openSite(page: Page, baseURL: string) {
    await page.route(`${APP}/**`, async (route) => {
      const response = await route.fetch({ url: route.request().url().replace(APP, baseURL) });
      return route.fulfill({ response });
    });
    await page.route(`${MARKETING_ORIGIN}/`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
    // The site's translations (English and Spanish), served as the live site serves them.
    await page.route(`${MARKETING_ORIGIN}/js/i18n.js`, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: fs.readFileSync(I18N, "utf8") }));
    await page.goto(`${MARKETING_ORIGIN}/`);
  }

  test.afterEach(async ({ request }) => reopenBooking(request));

  test("closed: the site shows the waitlist instead of the payment form, in English and Spanish", async ({ page, baseURL, request }) => {
    await closeBooking(request);
    await openSite(page, baseURL!);
    await expect(page.locator("#launchBox")).toHaveClass(/show/);
    await expect(page.locator("#launchBox")).toContainText(WAITLIST_TEXT);
    await expect(page.locator("#pickupForm")).toBeHidden();
    const email = uniqueEmail("s21-site-wait");
    await page.locator("#launchName").fill("Sam Site");
    await page.locator("#launchEmail").fill(email);
    await page.locator("#launchZip").fill("89101");
    await page.locator("#launchForm").getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.locator("#launchThanks")).toBeVisible();
    await expect(page.locator("#launchThanks")).toHaveText(THANKS_TEXT);
    const { data: row } = await db().from("waitlist").select("name, zip, source, language").eq("email", email).single();
    expect(row).toEqual({ name: "Sam Site", zip: "89101", source: "not_open", language: "en" });

    await page.locator('[data-lang="es"]').first().click();
    await expect(page.locator("#launchThanks")).toContainText("Ya está en la lista.");
  });

  test("open: the normal payment form shows; a booking answered as not open turns into the waitlist", async ({ page, baseURL, request }) => {
    await openSite(page, baseURL!);
    await expect(page.locator("#pickupForm")).toBeVisible();
    await expect(page.locator("#launchBox")).not.toHaveClass(/show/);
    // Booking closes while the page is open: the booking is answered "not open" and nothing is charged.
    await closeBooking(request);
    const f = page.locator("#pickupForm");
    const email = uniqueEmail("s21-site-late");
    await f.locator('[name="name"]').fill("Lou Late");
    await f.locator('[name="phone"]').fill("7025550178");
    await f.locator('[name="email"]').fill(email);
    await f.locator('[name="street"]').fill("300 Main St");
    await f.locator('[name="city"]').fill("Las Vegas");
    await f.locator('[name="zip"]').fill("89101");
    await f.locator('[name="pickup_date"]').fill(vegasDays(2));
    await f.locator('[name="window"]').selectOption({ index: 2 });
    await f.locator('[name="bags"]').selectOption({ value: "2 bags" });
    await f.getByRole("button", { name: "Continue to payment" }).click();
    await expect(page.locator("#launchBox")).toHaveClass(/show/);
    await expect(page.locator("#launchEmail")).toHaveValue(email);
    await expect(page.locator("#launchName")).toHaveValue("Lou Late");
    const { data: orders } = await db().from("orders").select("id").eq("email", email);
    expect(orders ?? []).toHaveLength(0);
  });

  test("out of area: the waitlist box takes name, email and ZIP", async ({ page, baseURL }) => {
    await openSite(page, baseURL!);
    const f = page.locator("#pickupForm");
    const email = uniqueEmail("s21-site-area");
    await f.locator('[name="name"]').fill("Ada Away");
    await f.locator('[name="phone"]').fill("7025550179");
    await f.locator('[name="email"]').fill(email);
    await f.locator('[name="street"]').fill("1 Rodeo Dr");
    await f.locator('[name="city"]').fill("Beverly Hills");
    await f.locator('[name="zip"]').fill("90210");
    await f.locator('[name="pickup_date"]').fill(vegasDays(2));
    await f.locator('[name="window"]').selectOption({ index: 2 });
    await f.locator('[name="bags"]').selectOption({ value: "2 bags" });
    await f.getByRole("button", { name: "Continue to payment" }).click();
    await expect(page.locator("#areaBox")).toHaveClass(/show/);
    await expect(page.locator("#areaZip")).toHaveValue("90210");
    await page.locator("#areaForm").getByRole("button").click();
    await expect(page.locator("#areaThanks")).toBeVisible();
    await expect(page.locator("#areaThanks")).toHaveText(THANKS_TEXT);
    const { data: row } = await db().from("waitlist").select("name, zip, source").eq("email", email).single();
    expect(row).toEqual({ name: "Ada Away", zip: "90210", source: "out_of_area" });
  });

  test("the Formspree backup is used only when the app cannot be reached", async ({ page, baseURL }) => {
    let formspree = false;
    await page.route("https://formspree.io/**", (route) => {
      formspree = true;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await openSite(page, baseURL!);
    await page.route(`${APP}/api/bookings`, (route) => route.abort("connectionrefused"));
    const f = page.locator("#pickupForm");
    await f.locator('[name="name"]').fill("Fran Fallback");
    await f.locator('[name="phone"]').fill("7025550180");
    await f.locator('[name="email"]').fill(uniqueEmail("s21-site-fallback"));
    await f.locator('[name="street"]').fill("300 Main St");
    await f.locator('[name="city"]').fill("Las Vegas");
    await f.locator('[name="zip"]').fill("89101");
    await f.locator('[name="pickup_date"]').fill(vegasDays(2));
    await f.locator('[name="window"]').selectOption({ index: 2 });
    await f.locator('[name="bags"]').selectOption({ value: "2 bags" });
    await f.getByRole("button", { name: "Continue to payment" }).click();
    await expect(page.locator("#formSuccess")).toHaveClass(/show/);
    expect(formspree).toBe(true);
  });
});
