import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openSignInLink, service, uniqueEmail } from "./helpers";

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

test("Session 5: booking API accepts the marketing form fields with CORS", async ({ request }) => {
  const form = bookingForm();
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(res.status()).toBe(201);
  expect(res.headers()["access-control-allow-origin"]).toBe(MARKETING_ORIGIN);
  const json = await res.json();
  expect(json.statusUrl).toContain(`/order/${json.orderId}`);

  const { data: order } = await service().from("orders").select("*").eq("id", json.orderId).single();
  expect(["pending", "waiting_for_runners"]).toContain(order?.status);
  expect(order?.estimated_bags).toBe(3);
  expect(order?.window).toBe("am");
  expect(order?.total_cents).toBe(10500);
  expect(order?.runner_payout_cents).toBe(9030);

  const mail = await latestEmail(form.email, { template: "customer-booking-confirmation" });
  expect(extractLink(mail.body_text)).toContain("/auth/verify?token=");
});

test("Session 5: out of area ZIP is flagged and admin is emailed", async ({ request }) => {
  const res = await request.post("/api/bookings", {
    multipart: bookingForm({ zip: "90210", city: "Beverly Hills", state: "CA" }),
    headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" },
  });
  expect(res.status()).toBe(201);
  const json = await res.json();
  expect(json.status).toBe("pending_out_of_area");
  const { data } = await service().from("email_log").select("template").eq("related_order_id", json.orderId).eq("template", "admin-out-of-area");
  expect(data?.length).toBeGreaterThan(0);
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

test("Session 5: customer opens the status link, sees the order, and cancels for free", async ({ page, request }) => {
  const form = bookingForm();
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  const { orderId, statusUrl } = await res.json();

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
});

test("Session 5 (Stripe): a late cancel fee is paid by Stripe link and the Linen Concierge gets their share", async ({ page, request }) => {
  const form = bookingForm();
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  const { orderId } = await res.json();

  // A Linen Concierge (set up with Stripe) has accepted the pickup.
  const runner = await seedApprovedRunner("s5-runner", ["89101"]);
  const db = service();
  await db.from("orders").update({ status: "accepted", runner_id: runner.id, accepted_at: new Date().toISOString() }).eq("id", orderId);

  const mail = await latestEmail(form.email, { template: "customer-booking-confirmation" });
  await openSignInLink(page, extractLink(mail.body_text));
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}$`));
  await page.getByRole("button", { name: "Cancel and pay $10.00 fee" }).click();
  await expect(page.getByText("Your order is canceled.")).toBeVisible();

  // The customer is emailed the fee with the Stripe Pay link, and the order page shows the same Pay button.
  const fee = await latestEmail(form.email, { template: "customer-late-fee" });
  expect(fee.body_text).toContain(`/order/${orderId}/pay`);
  expect(fee.body_text).toContain("$10.00");
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  await expect(page.getByTestId("mock-checkout-amount")).toHaveText("$10.00");
  await page.getByRole("button", { name: "Pay (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?paid=1$`));
  await expect(page.getByTestId("payment-notice")).toContainText("payment went through");
  await expect(page.getByTestId("invoice-paid")).toHaveText("Payment received");
  await expect(page.getByTestId("receipt-amount")).toHaveText("$10.00");
  await expect(page.getByTestId("receipt-method")).toHaveText("Visa ending in 4242");
  await expect(page.getByTestId("receipt-date")).toContainText("Paid ");
  await expect(page.getByTestId("receipt-lines")).toContainText("$10.00");
  await expect(page.getByTestId("receipt-link")).toHaveAttribute("href", /\/dev\/stripe-receipt\/ch_mock_/);
  // A canceled order has no laundry coming back, so no return line.
  await expect(page.getByTestId("receipt-back")).toHaveCount(0);

  const { data: invoice } = await db.from("invoices").select("status, method, amount_cents, stripe_charge_id").eq("order_id", orderId).single();
  expect(invoice).toMatchObject({ status: "paid", method: "stripe", amount_cents: 1000 });
  expect(invoice?.stripe_charge_id).toMatch(/^ch_mock_/);
  const { data: transfer } = await db.from("transfers").select("status, amount_cents").eq("order_id", orderId).single();
  expect(transfer).toMatchObject({ status: "transferred", amount_cents: 700 });
});

test("Session 5 (Stripe): a bank account (ACH) payment clears, or fails and the customer pays again", async ({ page, request }) => {
  const form = bookingForm();
  const res = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  const { orderId } = await res.json();
  const runner = await seedApprovedRunner("s5-ach-runner", ["89101"]);
  const db = service();
  await db.from("orders").update({ status: "accepted", runner_id: runner.id, accepted_at: new Date().toISOString() }).eq("id", orderId);

  const mail = await latestEmail(form.email, { template: "customer-booking-confirmation" });
  await openSignInLink(page, extractLink(mail.body_text));
  await page.getByRole("button", { name: "Cancel and pay $10.00 fee" }).click();
  await expect(page.getByText("Your order is canceled.")).toBeVisible();
  await expect(page.getByText("Pay securely by card or US bank account.")).toBeVisible();

  // Pay by bank: Checkout completes, but the bank has not cleared it yet.
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  const firstCheckout = page.url();
  await page.getByRole("button", { name: "Pay by bank account (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?paid=1$`));
  await expect(page.getByTestId("payment-notice")).toContainText("bank payment is on its way");
  await expect(page.getByTestId("bank-payment-processing")).toBeVisible();
  await expect(page.getByTestId("pay-button")).toHaveCount(0);
  let { data: invoice } = await db.from("invoices").select("status, bank_payment_pending_since").eq("order_id", orderId).single();
  expect(invoice?.status).toBe("unpaid");
  expect(invoice?.bank_payment_pending_since).toBeTruthy();
  // The Pay link refuses a second payment while the bank payment clears.
  const again = await request.get(`/order/${orderId}/pay`, { maxRedirects: 0 });
  expect(again.status()).toBe(303);
  expect(decodeURIComponent(again.headers()["location"] ?? "")).toContain(`/order/${orderId}?error=Your bank payment is on its way`);

  // The bank payment fails: the customer is emailed and can pay again.
  await page.goto(firstCheckout);
  await expect(page.getByTestId("mock-bank-processing")).toBeVisible();
  await page.getByRole("button", { name: "Bank payment fails (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}$`));
  await expect(page.getByTestId("bank-payment-failed")).toBeVisible();
  const failed = await latestEmail(form.email, { template: "customer-bank-payment-failed" });
  expect(failed.body_text).toContain(`/order/${orderId}/pay`);
  ({ data: invoice } = await db.from("invoices").select("status, bank_payment_pending_since").eq("order_id", orderId).single());
  expect(invoice).toMatchObject({ status: "unpaid", bank_payment_pending_since: null });
  expect((await db.from("transfers").select("id").eq("order_id", orderId)).data ?? []).toHaveLength(0);

  // Second try by bank, which clears: the invoice is paid and the Linen Concierge gets their share.
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  expect(page.url()).not.toBe(firstCheckout);
  const secondCheckout = page.url();
  await page.getByRole("button", { name: "Pay by bank account (test)" }).click();
  await expect(page.getByTestId("bank-payment-processing")).toBeVisible();
  await page.goto(secondCheckout);
  await page.getByRole("button", { name: "Bank payment clears (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}$`));
  await expect(page.getByTestId("invoice-paid")).toBeVisible();
  await expect(page.getByTestId("receipt-method")).toHaveText("Bank account ending in 6789");
  const { data: paid } = await db.from("invoices").select("status, method, stripe_charge_id").eq("order_id", orderId).single();
  expect(paid).toMatchObject({ status: "paid", method: "stripe" });
  expect(paid?.stripe_charge_id).toMatch(/^ch_mock_/);
  const { data: transfer } = await db.from("transfers").select("status, amount_cents").eq("order_id", orderId).single();
  expect(transfer).toMatchObject({ status: "transferred", amount_cents: 700 });
});

test.describe("Session 5: marketing site form", () => {
  const html = marketingHtml();
  test.skip(!html, "marketing site repo (with branch app-backend-form) not checked out next to this repo");

  async function openMarketing(page: import("@playwright/test").Page) {
    await page.route(`${MARKETING_ORIGIN}/`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html! }));
    await page.goto(`${MARKETING_ORIGIN}/`);
  }

  async function fillMarketingForm(page: import("@playwright/test").Page, email: string, opts: { rush?: boolean } = {}) {
    const f = page.locator("#pickupForm");
    await f.locator('[name="name"]').fill("Morgan Marketing");
    await f.locator('[name="phone"]').fill("7025550177");
    await f.locator('[name="email"]').fill(email);
    await f.locator('[name="street"]').fill("300 Main St");
    await f.locator('[name="city"]').fill("Las Vegas");
    await f.locator('[name="zip"]').fill("89101");
    // Rush is morning only and must be booked by 8 PM the evening before, so a Rush booking is 3 days out.
    await f.locator('[name="pickup_date"]').fill(opts.rush ? inDays(3) : tomorrow());
    await f.locator('[name="window"]').selectOption({ index: opts.rush ? 1 : 2 });
    await f.locator('[name="bags"]').selectOption({ label: "2 bags" });
    if (opts.rush) await f.locator('[name="rush"]').check();
    await f.getByRole("button", { name: "Schedule Pickup" }).click();
  }

  test("submits to the app backend and shows a Check status link", async ({ page, baseURL }) => {
    await page.route("https://app.porchpickuplaundry.com/api/bookings", async (route) => {
      const response = await route.fetch({ url: `${baseURL}/api/bookings` });
      await route.fulfill({ response });
    });
    const email = uniqueEmail("s5-marketing");
    await openMarketing(page);
    await fillMarketingForm(page, email);
    await expect(page.locator("#formSuccess")).toHaveClass(/show/);
    await expect(page.locator("#checkStatusLink")).toBeVisible();
    const { data } = await service().from("orders").select("status, window, estimated_bags").eq("email", email).single();
    expect(["pending", "waiting_for_runners"]).toContain(data?.status);
    expect(data?.window).toBe("pm");
  });

  test("sends the Rush choice to the app", async ({ page, baseURL }) => {
    await page.route("https://app.porchpickuplaundry.com/api/bookings", async (route) => {
      const response = await route.fetch({ url: `${baseURL}/api/bookings` });
      await route.fulfill({ response });
    });
    const email = uniqueEmail("s5-marketing-rush");
    await openMarketing(page);
    await fillMarketingForm(page, email, { rush: true });
    await expect(page.locator("#formSuccess")).toHaveClass(/show/);
    const { data } = await service().from("orders").select("rush, rush_fee_cents, total_cents").eq("email", email).single();
    expect(data).toMatchObject({ rush: true, rush_fee_cents: 1750, total_cents: 8750 });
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
  // Picked up with 2 bags, Rush: $70.00 + 25 percent = $87.50, invoiced at pickup.
  await db
    .from("orders")
    .update({
      status: "picked_up", runner_id: runner.id, accepted_at: new Date().toISOString(), picked_up_at: new Date().toISOString(),
      actual_bags: 2, rush: true, rush_fee_cents: 1750, total_cents: 8750, platform_fee_cents: 1225, runner_payout_cents: 7525,
    })
    .eq("id", orderId);
  await db.from("invoices").insert({ order_id: orderId, amount_cents: 8750 });

  const mail = await latestEmail(form.email, { template: "customer-booking-confirmation" });
  await openSignInLink(page, extractLink(mail.body_text));
  await context.addCookies([{ name: "lang", value: "es", url: baseURL! }]);
  await page.goto(`/order/${orderId}`);
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  await page.getByRole("button", { name: "Pay (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?paid=1$`));

  const receipt = page.getByTestId("payment-receipt");
  await expect(page.getByTestId("invoice-paid")).toHaveText("Pago recibido");
  await expect(receipt.getByTestId("receipt-amount")).toHaveText("$87.50");
  await expect(receipt.getByTestId("receipt-date")).toContainText("Pagado el ");
  await expect(receipt.getByTestId("receipt-method")).toHaveText("Visa terminada en 4242");
  await expect(receipt.getByTestId("receipt-lines")).toContainText("$70.00");
  await expect(receipt.getByTestId("receipt-lines")).toContainText("$17.50");
  await expect(receipt.getByTestId("receipt-back")).toContainText("Su ropa estará de vuelta");
  await expect(receipt.getByTestId("receipt-back")).toContainText("8 PM");
  await expect(receipt.getByRole("link", { name: "Ver recibo" })).toHaveAttribute("href", /\/dev\/stripe-receipt\/ch_mock_/);
  // The receipt link opens Stripe's receipt page.
  const stripeReceipt = await request.get((await receipt.getByTestId("receipt-link").getAttribute("href"))!);
  expect(stripeReceipt.status()).toBe(200);
});
