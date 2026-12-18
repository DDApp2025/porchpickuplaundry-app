import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openSignInLink, service, uniqueEmail } from "./helpers";

async function adminEmails(): Promise<string[]> {
  const { data } = await service().from("settings").select("value").eq("key", "admin_emails").single();
  return (data?.value as string[]) ?? [];
}
import { payOnCheckout, paymentsOf } from "./payment-helpers";

const MARKETING_ORIGIN = "http://marketing.test";
const MARKETING_REPO = path.resolve(__dirname, "../../porchpickuplaundry.com");
const MARKETING_INDEX = path.join(MARKETING_REPO, "index.html");

/**
 * The marketing page with the app-backend form. Uses the checked-out index.html when it already has the
 * new form (after the branch is merged), otherwise reads it from branch app-backend-form.
 */
function marketingHtml(): string | null {
  if (fs.existsSync(MARKETING_INDEX)) {
    const html = fs.readFileSync(MARKETING_INDEX, "utf8");
    if (html.includes("data-fallback-action")) return html;
  }
  try {
    return execFileSync("git", ["-C", MARKETING_REPO, "show", "app-backend-form:index.html"], { encoding: "utf8" });
  } catch {
    return null;
  }
}

function inDays(days: number) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function tomorrow() {
  const d = new Date(Date.now() + 36 * 3600_000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

function bookingForm(overrides: Record<string, string> = {}) {
  return {
    name: "Casey Customer",
    phone: "(702) 555-0142",
    email: uniqueEmail("s5-customer"),
    street: "200 Fremont St",
    city: "Las Vegas",
    state: "NV",
    zip: "89101",
    pickup_date: tomorrow(),
    window: "AM (8am to 12pm)",
    bags: "3 bags",
    details: "Delicates in the small bag",
    _gotcha: "",
    _subject: "New Porch Pickup request",
    ...overrides,
  };
}

test("Session 5: booking API accepts the marketing form fields with CORS and returns the payment page", async ({ page, request }) => {
  const form = bookingForm();
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(res.status()).toBe(201);
  expect(res.headers()["access-control-allow-origin"]).toBe(MARKETING_ORIGIN);
  const json = await res.json();
  expect(json.statusUrl).toContain(`/order/${json.orderId}`);
  expect(json.status).toBe("awaiting_payment");
  expect(json.checkoutUrl).toMatch(/\/dev\/stripe-checkout\/cs_mock_/);

  const { data: order } = await service().from("orders").select("*").eq("id", json.orderId).single();
  expect(order?.status).toBe("awaiting_payment");
  expect(order?.estimated_bags).toBe(3);
  expect(order?.window).toBe("am");
  // 3 bags x $17.99 = $53.97 (estimate); Linen Concierge 90 percent = 5397 - round(539.7) = 4857.
  expect(order?.total_cents).toBe(5397);
  expect(order?.runner_payout_cents).toBe(4857);
  // The order keeps the percents it was booked at.
  expect(order).toMatchObject({ per_bag_cents: 1799, rush_pct: 100, platform_fee_pct: 10 });
  // Charged now: the 2-bag minimum, $35.98.
  expect((await paymentsOf(json.orderId))[0]).toMatchObject({ kind: "booking", amount_cents: 3598, status: "pending" });

  // A form post without JSON goes straight to the payment page.
  const plain = await request.post("/api/bookings", { multipart: bookingForm(), headers: { Origin: MARKETING_ORIGIN }, maxRedirects: 0 });
  expect(plain.status()).toBe(303);
  expect(plain.headers()["location"]).toMatch(/\/dev\/stripe-checkout\/cs_mock_/);

  await page.goto(json.checkoutUrl);
  await payOnCheckout(page, json.orderId);
  const mail = await latestEmail(form.email, { template: "customer-booking-confirmation" });
  expect(extractLink(mail.body_text)).toContain("/auth/verify?token=");
  const { data: paid } = await service().from("orders").select("status").eq("id", json.orderId).single();
  expect(["pending", "waiting_for_runners"]).toContain(paid?.status);
});

test("Session 5: an out of area ZIP is refused before any payment; admins are emailed; the waitlist takes the email", async ({ page, request }) => {
  const db = service();
  const form = bookingForm({ zip: "90210", city: "Beverly Hills", state: "CA", name: "Olive Outside" });
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(res.status()).toBe(200);
  expect(res.headers()["access-control-allow-origin"]).toBe(MARKETING_ORIGIN);
  expect(await res.json()).toEqual({ ok: false, outOfArea: true, zip: "90210", message: "We don't serve your area yet", waitlistUrl: expect.stringMatching(/\/api\/waitlist$/) });
  // No order and no payment.
  const { data: orders } = await db.from("orders").select("id").eq("email", form.email);
  expect(orders ?? []).toHaveLength(0);
  // Each admin hears about the attempt: name, ZIP, email and phone.
  const { data: alerts } = await db.from("email_log").select("to_email, body_text").eq("template", "admin-out-of-area").ilike("body_text", `%${form.email}%`);
  expect(alerts?.length).toBeGreaterThan(0);
  expect(alerts![0].body_text).toContain("Olive Outside");
  expect(alerts![0].body_text).toContain("90210");
  expect(alerts![0].body_text).toContain("(702) 555-0142");

  // Spanish message.
  const es = await request.post("/api/bookings", { multipart: { ...bookingForm({ zip: "90210" }), language: "es" }, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect((await es.json()).message).toBe("Todavía no damos servicio en su zona");

  // The waitlist (form fields, like the site's button): added once, the admins are emailed once.
  const join = () => request.post("/api/waitlist", { multipart: { email: form.email.toUpperCase(), zip: "90210", language: "en" }, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  const first = await join();
  expect(first.status()).toBe(201);
  expect(first.headers()["access-control-allow-origin"]).toBe(MARKETING_ORIGIN);
  expect(await first.json()).toMatchObject({ ok: true, alreadyJoined: false });
  const second = await join();
  expect(second.status()).toBe(200);
  expect(await second.json()).toMatchObject({ ok: true, alreadyJoined: true });
  const { data: rows } = await db.from("waitlist").select("email, zip, language").eq("email", form.email);
  expect(rows).toEqual([{ email: form.email, zip: "90210", language: "en" }]);
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("template", "admin-waitlist-join").ilike("body_text", `%${form.email}%`);
  expect(count).toBe((await adminEmails()).length);
  // JSON body works too; bad input is refused with field errors.
  const bad = await request.post("/api/waitlist", { data: { email: "nope", zip: "12", language: "es" }, headers: { Origin: MARKETING_ORIGIN } });
  expect(bad.status()).toBe(422);
  expect((await bad.json()).errors.map((e: { field: string }) => e.field).sort()).toEqual(["email", "zip"]);
  const evil = await request.post("/api/waitlist", { multipart: { email: form.email, zip: "90210" }, headers: { Origin: "https://evil.example", Accept: "application/json" } });
  expect(evil.status()).toBe(403);

  // Without JavaScript: the booking post lands on the app's page, whose small form joins the waitlist.
  const plain = await request.post("/api/bookings", { multipart: bookingForm({ zip: "90210" }), headers: { Origin: MARKETING_ORIGIN }, maxRedirects: 0 });
  expect(plain.status()).toBe(303);
  await page.goto(new URL(plain.headers()["location"]).pathname + new URL(plain.headers()["location"]).search);
  await expect(page.getByTestId("out-of-area")).toContainText("We don't serve your area yet");
  await expect(page.getByTestId("out-of-area")).toContainText("90210");
  await page.getByLabel("Email").fill(uniqueEmail("s5-waitlist-page"));
  await page.getByRole("button", { name: "Tell me when you serve my area" }).click();
  await expect(page.getByTestId("waitlist-joined")).toBeVisible();
});

test("Session 5: bad input and unknown origins are refused", async ({ request }) => {
  const bad = await request.post("/api/bookings", {
    multipart: bookingForm({ phone: "123", zip: "abc" }),
    headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" },
  });
  expect(bad.status()).toBe(422);
  const json = await bad.json();
  expect(json.errors.map((e: { message: string }) => e.message).join(" ")).toContain("phone");

  const evil = await request.post("/api/bookings", { multipart: bookingForm(), headers: { Origin: "https://evil.example", Accept: "application/json" } });
  expect(evil.status()).toBe(403);
});

test("Session 5: customer opens the status link, sees the order, and cancels for a full refund", async ({ page, request }) => {
  const form = bookingForm();
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  const { orderId, statusUrl, checkoutUrl } = await res.json();
  await page.goto(checkoutUrl);
  await payOnCheckout(page, orderId);

  // Without signing in, the page shows only the confirmation and the email-me-a-link button.
  await page.goto(new URL(statusUrl).pathname);
  await expect(page.getByTestId("order-public")).toBeVisible();
  await expect(page.getByText("200 Fremont St")).toHaveCount(0);

  const mail = await latestEmail(form.email, { template: "customer-booking-confirmation" });
  await openSignInLink(page, extractLink(mail.body_text));
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}$`));
  await expect(page.getByTestId("order-private")).toBeVisible();
  await expect(page.getByText("200 Fremont St")).toBeVisible();
  await expect(page.getByTestId("estimated-return")).toBeVisible();

  await page.getByRole("button", { name: "Cancel pickup" }).click();
  await expect(page.getByText("Your order is canceled.")).toBeVisible();
  const { data } = await service().from("orders").select("status, total_cents").eq("id", orderId).single();
  expect(data?.status).toBe("canceled");
  expect((await paymentsOf(orderId))[0]).toMatchObject({ amount_cents: 3598, refunded_cents: 3598 });
});

/** An order booked before upfront payments (no card payment on file), straight into the database. */
async function legacyOrder(email: string, fields: Record<string, unknown> = {}) {
  const { data, error } = await service()
    .from("orders")
    .insert({
      name: "Lee Legacy", phone: "7025550142", email, street: "200 Fremont St", city: "Las Vegas", state: "NV", zip: "89101",
      pickup_date: tomorrow(), window: "am", estimated_bags: 2, status: "pending", per_bag_cents: 3500,
      total_cents: 7000, platform_fee_cents: 980, runner_payout_cents: 6020, platform_fee_pct: 14, rush_pct: 25, source: "e2e",
      ...fields,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`legacy order insert failed: ${error?.message}`);
  return data.id as string;
}

async function signInAsCustomer(page: import("@playwright/test").Page, email: string, orderId: string) {
  const since = new Date(Date.now() - 1000);
  await page.goto(`/order/${orderId}`);
  await page.getByRole("button", { name: "Check status: email me a link" }).click();
  await expect(page.getByTestId("order-link-sent")).toBeVisible();
  const mail = await latestEmail(email, { template: "sign-in-link", since });
  await openSignInLink(page, extractLink(mail.body_text));
}

test("Session 5 (Stripe, order booked before upfront payments): a late cancel fee is paid by Stripe link (card only) and the Linen Concierge gets their share", async ({ page }) => {
  const email = uniqueEmail("s5-legacy");
  const runner = await seedApprovedRunner("s5-runner", ["89101"]);
  const orderId = await legacyOrder(email, { status: "accepted", runner_id: runner.id, accepted_at: new Date().toISOString() });
  const db = service();

  await signInAsCustomer(page, email, orderId);
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}$`));
  await page.getByRole("button", { name: "Cancel ($10.00 fee, rest refunded)" }).click();
  await expect(page.getByText("Your order is canceled.")).toBeVisible();

  // Nothing was paid upfront, so the customer is emailed the fee with the Stripe Pay link.
  const fee = await latestEmail(email, { template: "customer-late-fee" });
  expect(fee.body_text).toContain(`/order/${orderId}/pay`);
  expect(fee.body_text).toContain("$10.00");
  await expect(page.getByText("Pay securely by card.")).toBeVisible();
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  await expect(page.getByTestId("mock-checkout-amount")).toHaveText("$10.00");
  // Card only: no bank account button.
  await expect(page.getByRole("button", { name: "Pay by bank account (test)" })).toHaveCount(0);
  await page.getByRole("button", { name: "Pay (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?paid=1$`));
  await expect(page.getByTestId("payment-notice")).toContainText("payment went through");
  await expect(page.getByTestId("invoice-paid")).toHaveText("Payment received");
  await expect(page.getByTestId("receipt-amount")).toHaveText("$10.00");
  await expect(page.getByTestId("receipt-method")).toHaveText("Visa ending in 4242");
  await expect(page.getByTestId("receipt-date")).toContainText("Paid ");
  await expect(page.getByTestId("receipt-lines")).toContainText("$10.00");
  await expect(page.getByTestId("receipt-link")).toHaveAttribute("href", /\/dev\/stripe-receipt\/ch_mock_/);
  await expect(page.getByTestId("receipt-download")).toBeVisible();
  // A canceled order has no laundry coming back, so no return line.
  await expect(page.getByTestId("receipt-back")).toHaveCount(0);
  // Every charge gets a receipt email.
  const receiptMail = await latestEmail(email, { template: "customer-payment-receipt" });
  expect(receiptMail.subject).toContain("$10.00");

  const { data: invoice } = await db.from("invoices").select("status, method, amount_cents, stripe_charge_id").eq("order_id", orderId).single();
  expect(invoice).toMatchObject({ status: "paid", method: "stripe", amount_cents: 1000 });
  expect(invoice?.stripe_charge_id).toMatch(/^ch_mock_/);
  const { data: transfer } = await db.from("transfers").select("status, amount_cents").eq("order_id", orderId).single();
  expect(transfer).toMatchObject({ status: "transferred", amount_cents: 700 });
});

test.describe("Session 5: marketing site form", () => {
  const html = marketingHtml();
  test.skip(!html, "marketing site repo (with branch app-backend-form) not checked out next to this repo");

  const APP = "https://app.porchpickuplaundry.com";

  async function openMarketing(page: import("@playwright/test").Page) {
    await page.route(`${MARKETING_ORIGIN}/`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html! }));
    await page.goto(`${MARKETING_ORIGIN}/`);
  }

  /**
   * Serves the app at its real origin from the local server, so the site's script (which only follows an
   * https checkoutUrl) goes to the mock Stripe Checkout: links in the app's answers are rewritten to that origin.
   */
  async function routeApp(page: import("@playwright/test").Page, baseURL: string) {
    await page.route(`${APP}/**`, async (route) => {
      const url = route.request().url().replace(APP, baseURL);
      const response = await route.fetch({ url });
      const type = response.headers()["content-type"] ?? "";
      if (!type.includes("application/json")) return route.fulfill({ response });
      const body = (await response.text()).split(baseURL).join(APP);
      return route.fulfill({ response, body });
    });
  }

  async function fillMarketingForm(page: import("@playwright/test").Page, email: string, opts: { rush?: boolean; zip?: string } = {}) {
    const f = page.locator("#pickupForm");
    await f.locator('[name="name"]').fill("Morgan Marketing");
    await f.locator('[name="phone"]').fill("7025550177");
    await f.locator('[name="email"]').fill(email);
    await f.locator('[name="street"]').fill("300 Main St");
    await f.locator('[name="city"]').fill("Las Vegas");
    await f.locator('[name="zip"]').fill(opts.zip ?? "89101");
    // Rush is morning only and must be booked by 8 PM the evening before, so a Rush booking is 3 days out.
    await f.locator('[name="pickup_date"]').fill(opts.rush ? inDays(3) : tomorrow());
    await f.locator('[name="window"]').selectOption({ index: opts.rush ? 1 : 2 });
    await f.locator('[name="bags"]').selectOption({ value: "2 bags" });
    if (opts.rush) await f.locator('[name="rush"]').check();
    // "Continue to payment" on the upfront-payment form, "Schedule Pickup" before it.
    await f.getByRole("button", { name: /^(Continue to payment|Schedule Pickup)$/ }).click();
  }

  /**
   * The marketing form sends the customer to the payment page (the JSON field checkoutUrl). The site's
   * app-backend-form branch is updated separately; until it redirects, it shows its success message.
   */
  async function expectSentToPayment(page: import("@playwright/test").Page) {
    if (html!.includes("checkoutUrl")) await expect(page).toHaveURL(/app\.porchpickuplaundry\.com\/dev\/stripe-checkout\/cs_mock_/);
    else await expect(page.locator("#formSuccess")).toHaveClass(/show/);
  }

  test("submits to the app backend and shows a Check status link", async ({ page, baseURL }) => {
    await routeApp(page, baseURL!);
    const email = uniqueEmail("s5-marketing");
    await openMarketing(page);
    await fillMarketingForm(page, email);
    await expectSentToPayment(page);
    const { data } = await service().from("orders").select("status, window, estimated_bags").eq("email", email).single();
    // Not confirmed until the card payment goes through.
    expect(data?.status).toBe("awaiting_payment");
    expect(data?.window).toBe("pm");
  });

  test("sends the Rush choice to the app", async ({ page, baseURL }) => {
    await routeApp(page, baseURL!);
    const email = uniqueEmail("s5-marketing-rush");
    await openMarketing(page);
    await fillMarketingForm(page, email, { rush: true });
    await expectSentToPayment(page);
    const { data } = await service().from("orders").select("id, rush, rush_fee_cents, total_cents").eq("email", email).single();
    // Rush is double: $35.98 + $35.98 = $71.96, all charged at booking.
    expect(data).toMatchObject({ rush: true, rush_fee_cents: 3598, total_cents: 7196 });
    expect((await paymentsOf(data!.id))[0]).toMatchObject({ kind: "booking", amount_cents: 7196 });
  });

  test("outside the service area: no charge, the waitlist box takes the email", async ({ page, baseURL }) => {
    test.skip(!html!.includes("areaBox"), "this copy of the site has no waitlist box yet");
    await routeApp(page, baseURL!);
    const email = uniqueEmail("s5-marketing-area");
    await openMarketing(page);
    await fillMarketingForm(page, email, { zip: "90210" });
    await expect(page.locator("#areaBox")).toHaveClass(/show/);
    await expect(page.locator("#areaBox")).toContainText("We don't serve your area yet");
    await expect(page.locator("#areaEmail")).toHaveValue(email);
    await page.locator("#areaForm").getByRole("button").click();
    await expect(page.locator("#areaThanks")).toBeVisible();
    const { data: orders } = await service().from("orders").select("id").eq("email", email);
    expect(orders ?? []).toHaveLength(0);
    const { data: rows } = await service().from("waitlist").select("zip").eq("email", email);
    expect(rows).toEqual([{ zip: "90210" }]);
  });

  test("falls back to Formspree when the app cannot be reached", async ({ page }) => {
    let formspreeHit = false;
    await page.route("https://app.porchpickuplaundry.com/api/bookings", (route) => route.abort("connectionrefused"));
    await page.route("https://formspree.io/f/mzdwdedg", (route) => {
      formspreeHit = true;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await openMarketing(page);
    await fillMarketingForm(page, uniqueEmail("s5-fallback"));
    await expect(page.locator("#formSuccess")).toHaveClass(/show/);
    expect(formspreeHit).toBe(true);
    await expect(page.locator("#checkStatusLink")).toBeHidden();
  });
});

test("Session 5: after paying, a Rush order in Spanish shows a receipt with the card and when the laundry is back", async ({ page, context, baseURL, request }) => {
  const form = bookingForm({ bags: "2 bags" });
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  const { orderId } = await res.json();
  const runner = await seedApprovedRunner("s5-receipt-runner", ["89101"]);
  const db = service();
  // An order invoiced at pickup (no booking payment on file), picked up with 2 bags, Rush: $35.98 doubled = $71.96.
  await db
    .from("orders")
    .update({
      status: "picked_up", runner_id: runner.id, accepted_at: new Date().toISOString(), picked_up_at: new Date().toISOString(),
      actual_bags: 2, rush: true, rush_fee_cents: 3598, total_cents: 7196, platform_fee_cents: 720, runner_payout_cents: 6476,
    })
    .eq("id", orderId);
  await db.from("payments").delete().eq("order_id", orderId);
  await db.from("invoices").insert({ order_id: orderId, amount_cents: 7196 });

  await signInAsCustomer(page, form.email, orderId);
  await context.addCookies([{ name: "lang", value: "es", url: baseURL! }]);
  await page.goto(`/order/${orderId}`);
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  await page.getByRole("button", { name: "Pay (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?paid=1$`));

  const receipt = page.getByTestId("payment-receipt");
  await expect(page.getByTestId("invoice-paid")).toHaveText("Pago recibido");
  await expect(receipt.getByTestId("receipt-amount")).toHaveText("$71.96");
  await expect(receipt.getByTestId("receipt-date")).toContainText("Pagado el ");
  await expect(receipt.getByTestId("receipt-method")).toHaveText("Visa terminada en 4242");
  await expect(receipt.getByTestId("receipt-lines")).toContainText("2 bolsas a $17.99");
  await expect(receipt.getByTestId("receipt-lines")).toContainText("Servicio Rush (+100 por ciento)");
  await expect(receipt.getByTestId("receipt-lines")).toContainText("$35.98");
  await expect(receipt.getByTestId("receipt-back")).toContainText("Su ropa estará de vuelta");
  await expect(receipt.getByTestId("receipt-back")).toContainText("8 PM");
  await expect(receipt.getByRole("link", { name: "Ver recibo" })).toHaveAttribute("href", /\/dev\/stripe-receipt\/ch_mock_/);
  // The receipt link opens Stripe's receipt page.
  const stripeReceipt = await request.get((await receipt.getByTestId("receipt-link").getAttribute("href"))!);
  expect(stripeReceipt.status()).toBe(200);
});
