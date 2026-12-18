import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { service, uniqueEmail } from "./helpers";

// Upfront card payments (docs/UPFRONT_PAYMENTS.md): bookings are charged the 2-bag minimum through Stripe
// Checkout (the STRIPE_MOCK fake in tests) before they are confirmed.

export const MARKETING_ORIGIN = "http://marketing.test";
/** Emails with this tag make the Stripe fake decline off-session charges (src/lib/stripe.ts MOCK_DECLINE_EMAIL_TAG). */
export const DECLINE_TAG = "card-declines";

/** A pickup date at least a day ahead in Las Vegas, YYYY-MM-DD (same rule as the s5 booking tests). */
export function tomorrowVegas() {
  return new Date(Date.now() + 36 * 3600_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

export function bookingFields(overrides: Record<string, string> = {}) {
  return {
    name: "Paige Payer",
    phone: "(702) 555-0177",
    email: uniqueEmail("pay-customer"),
    street: "200 Fremont St",
    city: "Las Vegas",
    state: "NV",
    zip: "89101",
    pickup_date: tomorrowVegas(),
    window: "AM (8am to 12pm)",
    bags: "2 bags",
    details: "",
    _gotcha: "",
    ...overrides,
  };
}

/** Books through the public API. The order waits in awaiting_payment; checkoutUrl is the (mock) Stripe Checkout. */
export async function book(request: APIRequestContext, fields = bookingFields()) {
  const res = await request.post("/api/bookings", { multipart: fields, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(res.status()).toBe(201);
  const json = (await res.json()) as { orderId: string; checkoutUrl: string; statusUrl: string; status: string };
  expect(json.status).toBe("awaiting_payment");
  expect(json.checkoutUrl).toMatch(/\/dev\/stripe-checkout\/cs_mock_/);
  return { ...json, fields };
}

/** Pays the open mock Checkout page by card and waits for the receipt page Stripe returns to. */
export async function payOnCheckout(page: Page, orderId: string) {
  await page.getByRole("button", { name: "Pay (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}/receipt\\?session_id=cs_mock_`));
  await expect(page.getByTestId("payment-receipt-page")).toBeVisible();
}

/** Books and pays the booking charge: the order is confirmed (pending in the default ZIP). */
export async function bookAndPay(page: Page, request: APIRequestContext, overrides: Record<string, string> = {}) {
  const b = await book(request, bookingFields(overrides));
  await page.goto(b.checkoutUrl);
  await payOnCheckout(page, b.orderId);
  return b;
}

export async function paymentsOf(orderId: string) {
  const { data } = await service().from("payments").select("*").eq("order_id", orderId).order("created_at");
  return data ?? [];
}

/** The fake's webhook signing secret (src/lib/stripe.ts MOCK_WEBHOOK_SECRET; a fixed test value, not a secret). */
const MOCK_WEBHOOK_SECRET = "whsec_mock_porch_pickup_laundry";

/** Sends a signed Stripe event to /api/stripe/webhook, as Stripe would, and returns the response status. */
export async function sendStripeEvent(request: APIRequestContext, type: string, object: Record<string, unknown>) {
  const { default: Stripe } = await import("stripe");
  const payload = JSON.stringify({ id: `evt_e2e_${Date.now()}_${Math.floor(Math.random() * 1e6)}`, object: "event", type, data: { object } });
  const signature = new Stripe("sk_test_e2e_signing_only").webhooks.generateTestHeaderString({ payload, secret: MOCK_WEBHOOK_SECRET });
  const res = await request.post("/api/stripe/webhook", { data: payload, headers: { "stripe-signature": signature, "content-type": "application/json" } });
  return res.status();
}
