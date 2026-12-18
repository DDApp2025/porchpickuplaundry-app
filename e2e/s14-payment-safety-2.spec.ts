import { expect, test, type Page } from "@playwright/test";
import { seedApprovedRunner, seedDeliveredOrderLastWeek } from "./admin-helpers";
import { service, signInAsAdmin, signInAsRunner } from "./helpers";
import { book, bookAndPay, bookingFields, DECLINE_TAG, payOnCheckout, paymentsOf, sendStripeEvent } from "./payment-helpers";

// The second review of the upfront payments work: the saved card when Stripe's events arrive in the other order,
// transfers never paid twice, no reopening of canceled orders, refunds of only what landed after a cancel, the
// card retry list, the booking amount as charged, and the transfer safety net.

const CRON_SECRET = "e2e-cron-secret";
/** Emails with this tag make the Stripe fake charge off-session but lose the answer (src/lib/stripe.ts). */
const LOST_RESPONSE_TAG = "stripe-timeout";
/** A destination account id with this makes the fake make each order's first transfer but lose the answer. */
const LOSE_FIRST_TRANSFER_TAG = "losefirst";

const cron = (request: import("@playwright/test").APIRequestContext) =>
  request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });

// Paid bookings reach the Available list only once 3 Stripe-ready Linen Concierges exist (the launch threshold).
test.beforeAll(async () => {
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`launch-${i}`, ["89199"]);
});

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

async function transfersOf(orderId: string) {
  const { data } = await service().from("transfers").select("part, amount_cents, status").eq("order_id", orderId).order("part");
  return data ?? [];
}

test("Safety 2: payment_intent.succeeded before checkout.session.completed still saves the card, so the pickup extra is charged and the order leaves the retry list", async ({ page, request }) => {
  const runner = await seedApprovedRunner("s14-pi-first", ["89101"]);
  const b = await book(request, bookingFields());
  const [booking] = await paymentsOf(b.orderId);
  const order = await orderRow(b.orderId);
  expect(order.stripe_customer_id).toBeTruthy();
  expect(order.stripe_payment_method_id).toBeNull();

  // Stripe's payment_intent.succeeded arrives first; checkout.session.completed never comes in this test.
  const card = `pm_mock_ok_first_${Date.now()}`;
  const status = await sendStripeEvent(request, "payment_intent.succeeded", {
    id: `pi_e2e_first_${Date.now()}`,
    object: "payment_intent",
    status: "succeeded",
    amount: booking.amount_cents,
    latest_charge: null,
    payment_method: card,
    customer: order.stripe_customer_id,
    metadata: { order_id: b.orderId, payment_id: booking.id, kind: "booking" },
  });
  expect(status).toBe(200);
  const confirmed = await orderRow(b.orderId);
  expect(["pending", "waiting_for_runners"]).toContain(confirmed.status);
  expect(confirmed.stripe_payment_method_id).toBe(card);

  // 3 bags: the extra $34.99 goes on that card.
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  const extra = (await paymentsOf(b.orderId)).find((p) => p.kind === "pickup_extra");
  expect(extra).toMatchObject({ amount_cents: 3499, status: "succeeded" });
  await expect(page.getByTestId("charge-declined")).toHaveCount(0);
  // Charged at pickup: nothing to retry, so the order is not on the daily retry list.
  expect((await orderRow(b.orderId)).extra_charge_last_attempt_at).toBeNull();
});

test("Safety 2: a transfer whose answer was lost is found at Stripe and never paid again when the share grows", async ({ page, request, browser }) => {
  const db = service();
  const runner = await seedApprovedRunner("s14-lost-transfer", ["89101"]);
  await db.from("runners").update({ stripe_account_id: `acct_e2e_${LOSE_FIRST_TRANSFER_TAG}_${Date.now()}` }).eq("id", runner.id);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${DECLINE_TAG}-lost-transfer-${Date.now()}@example.com` });

  // 3 bags ($104.97, share 9027), the extra is declined; delivered with the balance unpaid: 86 percent of the
  // $69.98 collected (6018) is sent, but Stripe's answer is lost.
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  await expect(page.getByTestId("charge-declined")).toBeVisible();
  await page.getByRole("button", { name: "Start washing" }).click();
  await page.getByRole("button", { name: "Out for delivery" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Delivered");
  let rows = await transfersOf(b.orderId);
  expect(rows).toEqual([{ part: 1, amount_cents: 6018, status: "failed" }]);

  // The customer pays the balance: the share is now the whole 9027. The lost 6018 is found at Stripe and recorded
  // as it was sent; only the other 3009 is sent. Never 6018 + 9027.
  await customer.goto(`/order/${b.orderId}/pay`);
  await expect(customer.getByTestId("mock-checkout-amount")).toHaveText("$34.99");
  await payOnCheckout(customer, b.orderId);
  await customer.close();
  await expect.poll(() => transfersOf(b.orderId)).toEqual([
    { part: 1, amount_cents: 6018, status: "transferred" },
    { part: 2, amount_cents: 3009, status: "transferred" },
  ]);
  rows = await transfersOf(b.orderId);
  expect(rows.reduce((sum, r) => sum + r.amount_cents, 0)).toBe((await orderRow(b.orderId)).runner_payout_cents);
  const { data: ids } = await db.from("transfers").select("stripe_transfer_id").eq("order_id", b.orderId);
  expect(new Set((ids ?? []).map((r) => r.stripe_transfer_id)).size).toBe(2);
});

test("Safety 2: a canceled order cannot be reopened by the admin, and its Pay link takes nothing", async ({ page, request, browser }) => {
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request);
  await customer.close();
  await signInAsAdmin(page);
  await page.goto(`/admin/orders/${b.orderId}`);
  const select = page.locator('select[name="status"]');
  await select.selectOption("canceled");
  await page.getByRole("button", { name: "Save status" }).click();
  await expect.poll(async () => (await orderRow(b.orderId)).status).toBe("canceled");

  await page.goto(`/admin/orders/${b.orderId}`);
  await select.selectOption("pending");
  await page.getByRole("button", { name: "Save status" }).click();
  await expect(page.getByText("A canceled or no-show order cannot be reopened")).toBeVisible();
  expect((await orderRow(b.orderId)).status).toBe("canceled");

  const pay = await request.get(`/order/${b.orderId}/pay`, { maxRedirects: 0 });
  expect(pay.status()).toBe(303);
  expect(decodeURIComponent(pay.headers()["location"] ?? "")).toContain("This order was canceled, so there is nothing to pay.");
});

test("Safety 2: a pickup charge that resolves after an admin cancel refunds only that charge, not the booking payment the admin kept", async ({ page, request, browser }) => {
  const db = service();
  const runner = await seedApprovedRunner("s14-cancel-late", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${LOST_RESPONSE_TAG}-cancel-${Date.now()}@example.com` });
  await customer.close();
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  const extra = (await paymentsOf(b.orderId)).find((p) => p.kind === "pickup_extra")!;
  expect(extra.status).toBe("pending");

  // The admin cancels after pickup (no refund: that is the admin's call).
  const admin = await browser.newPage();
  await signInAsAdmin(admin);
  await admin.goto(`/admin/orders/${b.orderId}`);
  await admin.locator('select[name="status"]').selectOption("canceled");
  await admin.getByRole("button", { name: "Save status" }).click();
  await expect.poll(async () => (await orderRow(b.orderId)).status).toBe("canceled");
  await admin.close();
  expect((await paymentsOf(b.orderId)).reduce((sum, p) => sum + p.refunded_cents, 0)).toBe(0);

  // The unclear charge turns out to have gone through: only it goes back.
  await db.from("payments").update({ created_at: new Date(Date.now() - 2 * 60_000).toISOString() }).eq("id", extra.id);
  await cron(request);
  const after = await paymentsOf(b.orderId);
  expect(after.find((p) => p.kind === "pickup_extra")).toMatchObject({ status: "succeeded", refunded_cents: 3499 });
  expect(after.find((p) => p.kind === "booking")).toMatchObject({ status: "succeeded", refunded_cents: 0 });
});

test("Safety 2: before pickup the order owes what was charged at booking, even if the minimum is changed later", async ({ page, request }) => {
  const db = service();
  const b = await bookAndPay(page, request);
  const receiptUrl = page.url();
  const { data: before } = await db.from("settings").select("value").eq("key", "min_bags").single();
  try {
    await db.from("settings").update({ value: 1 }).eq("key", "min_bags");
    // Seeing the receipt again runs the payment's follow-up again (as a repeated webhook would).
    await page.goto(receiptUrl);
    await expect(page.getByTestId("payment-receipt-page")).toBeVisible();
    expect((await paymentsOf(b.orderId)).reduce((sum, p) => sum + p.refunded_cents, 0)).toBe(0);
  } finally {
    await db.from("settings").update({ value: before?.value ?? 2 }).eq("key", "min_bags");
  }
});

test("Safety 2: the cron sends a share that is due but was never sent, and the payouts report shows a partly sent share", async ({ page, request }) => {
  const db = service();
  const runner = await seedApprovedRunner("s14-sweep", ["89101"]);
  // Delivered, invoice paid, no transfer (for example the call that should have sent it gave up).
  const { order } = await seedDeliveredOrderLastWeek(runner.id, "paid");
  expect(await transfersOf(order.id)).toEqual([]);
  await cron(request);
  await expect.poll(() => transfersOf(order.id)).toEqual([{ part: 1, amount_cents: 6020, status: "transferred" }]);

  // A share partly sent (6018 of 9027, the rest waits for a balance) shows as Partly transferred, not Transferred.
  const { order: partial, period } = await seedDeliveredOrderLastWeek(runner.id, "unpaid");
  await db.from("orders").update({ runner_payout_cents: 9027 }).eq("id", partial.id);
  await db.from("transfers").insert({ order_id: partial.id, part: 1, runner_id: runner.id, amount_cents: 6018, status: "transferred", stripe_transfer_id: `tr_e2e_${Date.now()}`, transferred_at: new Date().toISOString() });
  await signInAsAdmin(page);
  await page.goto(`/admin/payouts?period=${period.start}`);
  await expect(page.getByTestId(`transfer-${partial.id}`).getByTestId("transfer-state")).toHaveText("Partly transferred");
});
