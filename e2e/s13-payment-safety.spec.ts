import { expect, test, type Page } from "@playwright/test";
import Stripe from "stripe";
import { seedApprovedRunner, seedDeliveredOrderLastWeek } from "./admin-helpers";
import { latestEmail, service, signInAsAdmin, signInAsRunner } from "./helpers";
import { book, bookAndPay, bookingFields, DECLINE_TAG, MARKETING_ORIGIN, paymentsOf } from "./payment-helpers";

// The payment safety fixes from the independent review of the upfront payments work (docs/UPFRONT_PAYMENTS.md):
// no double charge, no lost charge, no paid booking left unconfirmed or canceled, refunds through every cancel path,
// and nothing about one customer's order told to whoever types their email.

const CRON_SECRET = "e2e-cron-secret";

// Paid bookings reach the Available list only once the launch threshold of Stripe-ready Linen Concierges (3) is
// met; seed it so this file does not depend on what ran before it.
test.beforeAll(async () => {
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`launch-${i}`, ["89199"]);
});
/** Emails with this tag make the Stripe fake charge off-session but lose the answer (src/lib/stripe.ts MOCK_LOST_RESPONSE_EMAIL_TAG). */
const LOST_RESPONSE_TAG = "stripe-timeout";
/** The fake's webhook signing secret (src/lib/stripe.ts MOCK_WEBHOOK_SECRET; a fixed test value, not a secret). */
const MOCK_WEBHOOK_SECRET = "whsec_mock_porch_pickup_laundry";

const cron = (request: import("@playwright/test").APIRequestContext) =>
  request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });

async function acceptAndPickUp(page: Page, runnerEmail: string, orderId: string, bags: string) {
  await signInAsRunner(page, runnerEmail);
  await page.getByTestId(`available-order-${orderId}`).getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(new RegExp(`/concierge/order/${orderId}`));
  await page.getByLabel("How many bags did you pick up?").fill(bags);
  await page.getByRole("button", { name: "Mark picked up" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Picked up");
}

async function orderRow(orderId: string) {
  const { data } = await service().from("orders").select("*").eq("id", orderId).single();
  return data!;
}

const refundedTotal = async (orderId: string) => (await paymentsOf(orderId)).reduce((sum, p) => sum + p.refunded_cents, 0);

test("Safety: the daily retry closes the open Pay link page first, and a payment that still lands is refunded automatically", async ({ page, request, browser }) => {
  const db = service();
  const runner = await seedApprovedRunner("s13-overpay", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${DECLINE_TAG}-overpay-${Date.now()}@example.com` });
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  await expect(page.getByTestId("charge-declined")).toBeVisible();

  // The customer opens the Pay link (a $34.99 payment page) but does not pay yet.
  await customer.goto(`/order/${b.orderId}/pay`);
  await expect(customer.getByTestId("mock-checkout-amount")).toHaveText("$34.99");
  const payPage = customer.url();

  // A day later the retry goes through. It closed the open payment page before charging.
  await db.from("orders").update({ stripe_payment_method_id: "pm_mock_ok_overpay", extra_charge_last_attempt_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", b.orderId);
  await cron(request);
  const { data: invoice } = await db.from("invoices").select("status, amount_cents").eq("order_id", b.orderId).single();
  expect(invoice).toEqual({ status: "paid", amount_cents: 10497 });
  const closed = (await paymentsOf(b.orderId)).find((p) => p.kind === "balance");
  expect(closed).toMatchObject({ status: "failed", failure_message: "Payment page closed" });
  await customer.goto(payPage);
  await expect(customer.getByTestId("mock-session-expired")).toBeVisible();
  await expect(customer.getByRole("button", { name: "Pay (test)" })).toHaveCount(0);

  // The race the close cannot rule out: a payment that went through just as the page closed. It is refunded.
  const since = new Date();
  await customer.getByRole("button", { name: "Payment lands anyway (test)" }).click();
  await expect(customer.getByTestId("payment-receipt-page")).toBeVisible();
  expect(await refundedTotal(b.orderId)).toBe(3499);
  const net = (await paymentsOf(b.orderId)).filter((p) => p.status === "succeeded").reduce((sum, p) => sum + p.amount_cents - p.refunded_cents, 0);
  expect(net).toBe(10497);
  const refundMail = await latestEmail(b.fields.email, { template: "customer-overpayment-refund", since });
  expect(refundMail.subject).toBe("We refunded $34.99 to your card");
  expect(refundMail.body_text).toContain("$104.97");
  // Seeing the receipt again changes nothing (the refund is made once).
  await customer.reload();
  expect(await refundedTotal(b.orderId)).toBe(3499);
  await customer.close();
});

test("Safety: when Stripe's answer to the pickup charge is lost, the charge is looked up, never made again", async ({ page, request, browser }) => {
  const db = service();
  const runner = await seedApprovedRunner("s13-lost", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${LOST_RESPONSE_TAG}-${Date.now()}@example.com` });
  await customer.close();
  await acceptAndPickUp(page, runner.email, b.orderId, "3");

  // Not a decline: the Linen Concierge is told it is being confirmed, the customer gets no decline email.
  await expect(page.getByText("We are confirming the charge of $34.99 with the card company.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("charge-declined")).toHaveCount(0);
  let extras = (await paymentsOf(b.orderId)).filter((p) => p.kind === "pickup_extra");
  expect(extras).toHaveLength(1);
  expect(extras[0]).toMatchObject({ amount_cents: 3499, status: "pending" });
  const { count: declineMails } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", b.orderId).eq("template", "customer-card-declined");
  expect(declineMails).toBe(0);

  // The cron looks it up at Stripe (by the payment id in its metadata) and records it: one charge, one receipt.
  await db.from("payments").update({ created_at: new Date(Date.now() - 2 * 60_000).toISOString() }).eq("id", extras[0].id);
  const since = new Date();
  await cron(request);
  extras = (await paymentsOf(b.orderId)).filter((p) => p.kind === "pickup_extra");
  expect(extras).toHaveLength(1);
  expect(extras[0]).toMatchObject({ status: "succeeded", amount_cents: 3499 });
  expect(extras[0].stripe_payment_intent_id).toMatch(/^pi_mock_/);
  const receipt = await latestEmail(b.fields.email, { template: "customer-payment-receipt", since });
  expect(receipt.subject).toContain("$34.99");
  const { data: invoice } = await db.from("invoices").select("status").eq("order_id", b.orderId).single();
  expect(invoice?.status).toBe("paid");
  expect((await orderRow(b.orderId)).extra_charge_retries).toBe(0);
});

test("Safety: Stripe's payment_intent.succeeded webhook records a charge whose answer was lost", async ({ page, request, browser }) => {
  const runner = await seedApprovedRunner("s13-webhook", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${LOST_RESPONSE_TAG}-hook-${Date.now()}@example.com` });
  await customer.close();
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  const pending = (await paymentsOf(b.orderId)).find((p) => p.kind === "pickup_extra")!;
  expect(pending.status).toBe("pending");

  const intentId = `pi_e2e_lost_${Date.now()}`;
  const payload = JSON.stringify({
    id: `evt_e2e_${Date.now()}`,
    object: "event",
    type: "payment_intent.succeeded",
    data: { object: { id: intentId, object: "payment_intent", status: "succeeded", amount: 3499, latest_charge: null, metadata: { order_id: b.orderId, payment_id: pending.id, kind: "pickup_extra" } } },
  });
  const signature = new Stripe("sk_test_e2e_signing_only").webhooks.generateTestHeaderString({ payload, secret: MOCK_WEBHOOK_SECRET });
  const res = await request.post("/api/stripe/webhook", { data: payload, headers: { "stripe-signature": signature, "content-type": "application/json" } });
  expect(res.status()).toBe(200);
  const extra = (await paymentsOf(b.orderId)).find((p) => p.kind === "pickup_extra")!;
  expect(extra).toMatchObject({ status: "succeeded", stripe_payment_intent_id: intentId });
  // Sent again (Stripe retries webhooks): nothing changes.
  const again = await request.post("/api/stripe/webhook", { data: payload, headers: { "stripe-signature": signature, "content-type": "application/json" } });
  expect(again.status()).toBe(200);
  const { count } = await service().from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", b.orderId).eq("template", "customer-payment-receipt");
  // The booking receipt and this one.
  expect(count).toBe(2);
});

test("Safety: a paid booking left waiting for payment (an error part way) is confirmed, never reminded, re-charged or canceled", async ({ page, request }) => {
  const db = service();
  const b = await bookAndPay(page, request);
  const stuck = (createdHoursAgo: number) =>
    db.from("orders").update({ status: "awaiting_payment", created_at: new Date(Date.now() - createdHoursAgo * 3600_000).toISOString() }).eq("id", b.orderId);

  // The Pay link opens no second payment page: it confirms the booking and goes to the order page (sign-in), not a receipt.
  await stuck(0);
  const pay = await request.get(`/order/${b.orderId}/pay`, { maxRedirects: 0 });
  expect(pay.status()).toBe(303);
  expect(pay.headers()["location"]).toMatch(new RegExp(`/order/${b.orderId}\\?paid=1$`));
  expect(["pending", "waiting_for_runners"]).toContain((await orderRow(b.orderId)).status);

  // After an hour: confirmed, not reminded to pay again.
  await stuck(2);
  await cron(request);
  expect(["pending", "waiting_for_runners"]).toContain((await orderRow(b.orderId)).status);
  const { count: reminders } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", b.orderId).eq("template", "customer-booking-payment-reminder");
  expect(reminders).toBe(0);

  // After 24 hours: confirmed, not canceled, nothing refunded.
  await stuck(25);
  await cron(request);
  expect(["pending", "waiting_for_runners"]).toContain((await orderRow(b.orderId)).status);
  expect(await refundedTotal(b.orderId)).toBe(0);
  expect((await paymentsOf(b.orderId)).filter((p) => p.kind === "booking")).toHaveLength(1);
});

test("Safety: a booking's payment page closes with its 24 hours; a payment that lands on the canceled booking is refunded with the cancel notice", async ({ page, request }) => {
  const db = service();
  const b = await book(request, bookingFields());
  await page.goto(b.checkoutUrl);
  await expect(page.getByTestId("mock-checkout-amount")).toHaveText("$69.98");

  // 24 hours later the cron cancels it and closes its payment page.
  await db.from("orders").update({ created_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", b.orderId);
  await cron(request);
  expect((await orderRow(b.orderId)).status).toBe("canceled");
  await page.reload();
  await expect(page.getByTestId("mock-session-expired")).toBeVisible();

  // A payment that went through anyway goes straight back, with the cancel notice instead of a receipt.
  await page.getByRole("button", { name: "Payment lands anyway (test)" }).click();
  await expect(page.getByTestId("receipt-canceled")).toHaveText("This booking was canceled, so your payment of $69.98 was refunded to your card.");
  expect(await refundedTotal(b.orderId)).toBe(6998);
  const notice = await latestEmail(b.fields.email, { template: "customer-order-canceled" });
  expect(notice.body_text).toContain("$69.98");
  const { count: receipts } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", b.orderId).eq("template", "customer-payment-receipt");
  expect(receipts).toBe(0);
  expect((await orderRow(b.orderId)).status).toBe("canceled");

  // With less than 30 minutes of its 24 hours left, a booking gets no new payment page.
  const late = await book(request, bookingFields());
  await db.from("orders").update({ created_at: new Date(Date.now() - (24 * 60 - 20) * 60_000).toISOString() }).eq("id", late.orderId);
  const pay = await request.get(`/order/${late.orderId}/pay`, { maxRedirects: 0 });
  expect(decodeURIComponent(pay.headers()["location"] ?? "")).toContain("This booking was not paid within 24 hours, so it is closed and nothing was charged.");
});

test("Safety: the admin status override cancels with the refund rules and never sets awaiting payment", async ({ page, request, browser }) => {
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request);
  await customer.close();
  await signInAsAdmin(page);
  await page.goto(`/admin/orders/${b.orderId}`);
  const select = page.locator('select[name="status"]');
  await expect(select.locator('option[value="awaiting_payment"]')).toHaveCount(0);
  await select.selectOption("canceled");
  await page.getByRole("button", { name: "Save status" }).click();
  // Canceled before a Linen Concierge accepted: the full booking payment is refunded and the customer told.
  await expect.poll(() => refundedTotal(b.orderId)).toBe(6998);
  expect((await orderRow(b.orderId)).status).toBe("canceled");
  const notice = await latestEmail(b.fields.email, { template: "customer-order-canceled" });
  expect(notice.body_text).toContain("$69.98");
});

test("Safety: an ordinary unpaid invoice from before upfront payments does not block booking; out of area admin emails are limited", async ({ request }) => {
  const db = service();
  const runner = await seedApprovedRunner("s13-legacy", ["89101"]);
  const { order } = await seedDeliveredOrderLastWeek(runner.id, "unpaid");
  const res = await request.post("/api/bookings", { multipart: bookingFields({ email: order.email! }), headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(res.status()).toBe(201);

  // Two attempts from the same person and ZIP in a day: the admins hear about it once.
  const form = bookingFields({ zip: "90210", city: "Beverly Hills", state: "CA" });
  for (let i = 0; i < 2; i++) {
    const out = await request.post("/api/bookings", { multipart: form, headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
    expect((await out.json()).outOfArea).toBe(true);
  }
  const { data: admins } = await db.from("settings").select("value").eq("key", "admin_emails").single();
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("template", "admin-out-of-area").ilike("body_text", `%${form.email}%`);
  expect(count).toBe(((admins?.value as string[]) ?? []).length);
});
