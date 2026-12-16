import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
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
  expect(order?.runner_payout_cents).toBe(9345);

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

test.describe("Session 5: marketing site form", () => {
  const html = marketingHtml();
  test.skip(!html, "marketing site repo (with branch app-backend-form) not checked out next to this repo");

  async function openMarketing(page: import("@playwright/test").Page) {
    await page.route(`${MARKETING_ORIGIN}/`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html! }));
    await page.goto(`${MARKETING_ORIGIN}/`);
  }

  async function fillMarketingForm(page: import("@playwright/test").Page, email: string) {
    const f = page.locator("#pickupForm");
    await f.locator('[name="name"]').fill("Morgan Marketing");
    await f.locator('[name="phone"]').fill("7025550177");
    await f.locator('[name="email"]').fill(email);
    await f.locator('[name="street"]').fill("300 Main St");
    await f.locator('[name="city"]').fill("Las Vegas");
    await f.locator('[name="zip"]').fill("89101");
    await f.locator('[name="pickup_date"]').fill(tomorrow());
    await f.locator('[name="window"]').selectOption({ label: "PM (12pm to 8pm)" });
    await f.locator('[name="bags"]').selectOption({ label: "2 bags" });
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
