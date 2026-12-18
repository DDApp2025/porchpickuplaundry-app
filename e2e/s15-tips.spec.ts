import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openSignInLink, service, signInAsAdmin, signInAsRunner, stripeReadyColumns } from "./helpers";
import { bookAndPay, DECLINE_TAG, paymentsOf, sendStripeEvent } from "./payment-helpers";

// Tips (LAUNCH_PLAN.md section 12): optional, never pre-selected, open 7 days after delivery, one per order,
// charged on the saved card (or another card through Checkout), 100% sent to the Linen Concierge as its own
// transfer, never part of the order total, the 90/10 split or the order's transfers, and never pulled back by a refund.

const CRON_SECRET = "e2e-cron-secret";
const cron = (request: APIRequestContext) => request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });

test.beforeAll(async () => {
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`s15-launch-${i}`, ["89199"]);
});

async function orderRow(orderId: string) {
  const { data } = await service().from("orders").select("*").eq("id", orderId).single();
  return data!;
}

async function tipsOf(orderId: string) {
  const { data } = await service().from("tips").select("*").eq("order_id", orderId);
  return data ?? [];
}

async function transfersOf(orderId: string) {
  const { data } = await service().from("transfers").select("part, amount_cents, status").eq("order_id", orderId).order("part");
  return data ?? [];
}

/** Marks a paid order delivered by the Linen Concierge (directly in the database: the tip box only needs that). */
async function deliverInDb(orderId: string, runnerId: string, deliveredAt = new Date()) {
  const at = deliveredAt.toISOString();
  const { error } = await service()
    .from("orders")
    .update({ status: "delivered", runner_id: runnerId, accepted_at: at, picked_up_at: at, delivered_at: at, actual_bags: 2 })
    .eq("id", orderId);
  if (error) throw new Error(error.message);
}

/** A paid booking whose customer is back on the receipt page Stripe returned them to (no sign-in needed). */
async function paidOrder(page: Page, request: APIRequestContext, prefix: string, overrides: Record<string, string> = {}) {
  const runner = await seedApprovedRunner(prefix, ["89101"]);
  const b = await bookAndPay(page, request, overrides);
  return { runner, b, receiptUrl: page.url() };
}

/** The hidden receipt access (payment id and token) the receipt page's tip box carries. */
async function receiptAccess(page: Page) {
  const box = page.getByTestId("tip-box");
  return {
    payment: (await box.locator('input[name="payment"]').getAttribute("value"))!,
    t: (await box.locator('input[name="t"]').getAttribute("value"))!,
  };
}

function postTip(request: APIRequestContext, origin: string, orderId: string, amountCents: string, access: { payment: string; t: string }) {
  return request.post(`/order/${orderId}/tip/charge`, { form: { amount_cents: amountCents, ...access }, headers: { Origin: origin }, maxRedirects: 0 });
}

test("Tips: a $5 preset tip from the receipt page goes on the saved card, once, and 100% is sent to the Linen Concierge", async ({ page, request }) => {
  const { runner, b, receiptUrl } = await paidOrder(page, request, "s15-preset");
  // Before delivery there is no tip box.
  await expect(page.getByTestId("tip-box")).toHaveCount(0);
  await deliverInDb(b.orderId, runner.id);
  const before = await orderRow(b.orderId);

  await page.goto(receiptUrl);
  const box = page.getByTestId("tip-box");
  await expect(box).toBeVisible();
  await expect(page.getByTestId("tip-all-yours")).toHaveText("100% of your tip goes to your Linen Concierge.");
  // Nothing pre-selected.
  for (const id of ["tip-choice-300", "tip-choice-500", "tip-choice-1000", "tip-choice-other"]) await expect(page.getByTestId(id)).not.toBeChecked();
  // Continue with nothing chosen: asked to choose, nothing charged.
  await page.getByTestId("tip-continue").click();
  await expect(page.getByTestId("tip-error")).toHaveText("Choose a tip amount.");
  expect(await tipsOf(b.orderId)).toHaveLength(0);

  await page.getByTestId("tip-choice-500").check();
  await page.getByTestId("tip-continue").click();
  await expect(page.getByTestId("tip-confirm-amount")).toHaveText("$5.00");
  await expect(page.getByTestId("tip-card")).toContainText("4242");
  expect(await tipsOf(b.orderId)).toHaveLength(0);
  await page.getByTestId("tip-confirm").click();
  await expect(page).toHaveURL(new RegExp(`/order/${b.orderId}/receipt\\?tip=`));
  await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $5.00. Thank you.");

  const [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ amount_cents: 500, status: "succeeded", method: "saved_card", runner_id: runner.id, card_last4: "4242", transfer_status: "transferred", transferred_cents: 500 });
  expect(tip.stripe_transfer_id).toBeTruthy();
  // The order's money is untouched: same total, same 90/10 split, no new payment row.
  const after = await orderRow(b.orderId);
  expect([after.total_cents, after.platform_fee_cents, after.runner_payout_cents]).toEqual([before.total_cents, before.platform_fee_cents, before.runner_payout_cents]);
  expect((await paymentsOf(b.orderId)).map((p) => p.kind)).toEqual(["booking"]);

  // The customer's receipt email and the Linen Concierge's "You received a $5.00 tip."
  const receipt = await latestEmail(b.fields.email, { template: "customer-tip-receipt" });
  expect(receipt.subject).toContain("$5.00 tip");
  expect(receipt.body_text).toContain("100% of it goes to your Linen Concierge");
  const runnerMail = await latestEmail(runner.email, { template: "runner-tip-received" });
  expect(runnerMail.subject).toBe("You received a $5.00 tip");

  // The tip receipt PDF downloads.
  const pdfUrl = new URL((await page.getByTestId("receipt-download").getAttribute("href"))!, page.url());
  const pdf = await request.get(pdfUrl.pathname + pdfUrl.search);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");

  // Back on the receipt page: "You tipped $5.00. Thank you.", no second box.
  await page.goto(receiptUrl);
  await expect(page.getByTestId("tip-box").getByTestId("tip-thanks")).toHaveText("You tipped $5.00. Thank you.");
  await expect(page.getByTestId("tip-continue")).toHaveCount(0);
});

test("Tips: a custom $7.50 tip from the signed-in order page", async ({ page, request, browser }) => {
  const customer = await browser.newPage();
  const { runner, b } = await paidOrder(customer, request, "s15-custom");
  await deliverInDb(b.orderId, runner.id);
  const confirmation = await latestEmail(b.fields.email, { template: "customer-booking-confirmation" });
  await openSignInLink(page, extractLink(confirmation.body_text));
  await page.goto(`/order/${b.orderId}`);
  await page.getByTestId("tip-choice-other").check();
  await page.getByTestId("tip-other-amount").fill("7.50");
  await page.getByTestId("tip-continue").click();
  await expect(page.getByTestId("tip-confirm-amount")).toHaveText("$7.50");
  await page.getByTestId("tip-confirm").click();
  await expect(page).toHaveURL(new RegExp(`/order/${b.orderId}\\?tipped=1`));
  await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $7.50. Thank you.");
  const [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ amount_cents: 750, status: "succeeded", transferred_cents: 750 });
  await customer.close();
});

test("Tips: below $1 and above $100 are refused, in the page and at the server", async ({ page, request }) => {
  const { runner, b, receiptUrl } = await paidOrder(page, request, "s15-range");
  await deliverInDb(b.orderId, runner.id);
  await page.goto(receiptUrl);
  const access = await receiptAccess(page);
  await page.getByTestId("tip-choice-other").check();
  await page.getByTestId("tip-other-amount").fill("0.50");
  await page.getByTestId("tip-continue").click();
  await expect(page.getByTestId("tip-error")).toHaveText("The smallest tip is $1.00.");
  await expect(page.getByTestId("tip-confirm")).toHaveCount(0);

  await page.goto(`/order/${b.orderId}/tip?choice=other&other=100.01&payment=${access.payment}&t=${access.t}`);
  await expect(page.getByTestId("tip-error")).toHaveText("The largest tip is $100.00.");

  // Posting the amounts directly charges nothing.
  const origin = new URL(page.url()).origin;
  for (const cents of ["99", "10001", "abc"]) {
    const res = await postTip(request, origin, b.orderId, cents, access);
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toContain(`/order/${b.orderId}/tip?amount=`);
  }
  expect(await tipsOf(b.orderId)).toHaveLength(0);
  // And the database refuses one too.
  const { error } = await service().from("tips").insert({ order_id: b.orderId, amount_cents: 99, method: "saved_card" });
  expect(error).not.toBeNull();
});

test("Tips: one tip per order, also with two requests at the same moment and a later retry", async ({ page, request }) => {
  const { runner, b, receiptUrl } = await paidOrder(page, request, "s15-once");
  await deliverInDb(b.orderId, runner.id);
  await page.goto(receiptUrl);
  const access = await receiptAccess(page);
  const origin = new URL(page.url()).origin;

  const [one, two] = await Promise.all([postTip(request, origin, b.orderId, "300", access), postTip(request, origin, b.orderId, "1000", access)]);
  expect([one.status(), two.status()]).toEqual([303, 303]);
  const tips = await tipsOf(b.orderId);
  expect(tips).toHaveLength(1);
  expect(tips[0].status).toBe("succeeded");
  expect([300, 1000]).toContain(tips[0].amount_cents);
  expect(tips[0].transferred_cents).toBe(tips[0].amount_cents);

  // A third try with another amount, and the Checkout route, both get the tip already there.
  const again = await postTip(request, origin, b.orderId, "500", access);
  expect(again.headers()["location"]).toContain("tip=");
  const card = await request.get(`/order/${b.orderId}/tip/card?amount=500&payment=${access.payment}&t=${access.t}`, { maxRedirects: 0 });
  expect(card.headers()["location"]).not.toContain("stripe-checkout");
  const final = await tipsOf(b.orderId);
  expect(final).toHaveLength(1);
  expect(final[0].amount_cents).toBe(tips[0].amount_cents);
  expect(final[0].stripe_payment_intent_id).toBe(tips[0].stripe_payment_intent_id);
  // The database holds one row per order.
  const { error } = await service().from("tips").insert({ order_id: b.orderId, amount_cents: 500, method: "saved_card" });
  expect(error?.code).toBe("23505");
  // Without the receipt token, nobody else can tip on this order.
  const stranger = await postTip(request, origin, b.orderId, "500", { payment: access.payment, t: "0".repeat(32) });
  expect(stranger.headers()["location"]).toContain("/tip?amount=");
});

test("Tips: the box closes 7 days after delivery, and the server refuses a late tip", async ({ page, request }) => {
  const { runner, b, receiptUrl } = await paidOrder(page, request, "s15-late");
  await page.goto(receiptUrl);
  const origin = new URL(page.url()).origin;
  await deliverInDb(b.orderId, runner.id);
  await page.goto(receiptUrl);
  const access = await receiptAccess(page);
  await deliverInDb(b.orderId, runner.id, new Date(Date.now() - 8 * 24 * 3600_000));

  await page.goto(receiptUrl);
  await expect(page.getByTestId("tip-box")).toHaveCount(0);
  await page.goto(`/order/${b.orderId}/tip?amount=500&payment=${access.payment}&t=${access.t}`);
  await expect(page.getByTestId("tip-error")).toContainText("Tipping for this order is closed");
  const res = await postTip(request, origin, b.orderId, "500", access);
  expect(res.status()).toBe(303);
  expect(await tipsOf(b.orderId)).toHaveLength(0);
});

test("Tips: a declined saved card shows a plain message, and the tip is paid with another card through Checkout", async ({ page, request }) => {
  const { runner, b, receiptUrl } = await paidOrder(page, request, "s15-declined", { email: `${DECLINE_TAG}-tip-${Date.now()}@example.com` });
  await deliverInDb(b.orderId, runner.id);
  await page.goto(receiptUrl);
  await page.getByTestId("tip-choice-1000").check();
  await page.getByTestId("tip-continue").click();
  await page.getByTestId("tip-confirm").click();
  await expect(page.getByTestId("tip-error")).toHaveText(
    "Your card on file did not go through for the $10.00 tip. Nothing was charged. You can pay the tip with a different card.",
  );
  let [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ status: "failed", amount_cents: 1000, transfer_status: "none", transferred_cents: 0 });

  await page.getByTestId("tip-pay-card").click();
  await expect(page.getByTestId("mock-checkout-amount")).toHaveText("$10.00");
  await page.getByRole("button", { name: "Pay (test)" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${b.orderId}/receipt\\?session_id=cs_mock_`));
  await expect(page.getByTestId("receipt-heading")).toHaveText("Thank you for your tip");
  await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $10.00. Thank you.");
  [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ status: "succeeded", method: "checkout", amount_cents: 1000, transfer_status: "transferred", transferred_cents: 1000 });
  expect(await tipsOf(b.orderId)).toHaveLength(1);
});

test("Tips: the full tip reaches the Linen Concierge as its own transfer; the order's transfer is unchanged; a not-ready account is paid later", async ({ page, request, browser }) => {
  const db = service();
  const customer = await browser.newPage();
  const { runner, b, receiptUrl } = await paidOrder(customer, request, "s15-transfer");
  // The real flow: accept, pick up 2 bags, deliver. The order share (90 percent) is transferred at delivery.
  await signInAsRunner(page, runner.email);
  await page.getByTestId(`available-order-${b.orderId}`).getByRole("button", { name: "Accept" }).click();
  await page.getByLabel("How many bags did you pick up?").fill("2");
  await page.getByRole("button", { name: "Mark picked up" }).click();
  await page.getByRole("button", { name: "Start washing" }).click();
  await page.getByRole("button", { name: "Out for delivery" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  // Paid in full, so delivered orders show as Completed.
  await expect(page.getByTestId("order-status")).toContainText(/Delivered|Completed/);
  const order = await orderRow(b.orderId);
  await expect.poll(() => transfersOf(b.orderId)).toEqual([{ part: 1, amount_cents: order.runner_payout_cents, status: "transferred" }]);
  // The "your laundry is back" email has the "Add a tip" button to the order page's tip box.
  const deliveredMail = await latestEmail(b.fields.email, { template: "customer-order-delivered-invoice" });
  expect(deliveredMail.body_text).toContain("Add a tip for your Linen Concierge");
  expect(deliveredMail.body_text).toContain(`/order/${b.orderId}#tip`);

  // The Linen Concierge's Stripe account stops being able to receive money: the tip waits.
  await db.from("runners").update({ stripe_payouts_enabled: false, stripe_transfers_active: false, stripe_requirements: ["external_account"] }).eq("id", runner.id);
  await customer.goto(receiptUrl);
  await customer.getByTestId("tip-choice-1000").check();
  await customer.getByTestId("tip-continue").click();
  await customer.getByTestId("tip-confirm").click();
  await expect(customer.getByTestId("tip-thanks")).toHaveText("You tipped $10.00. Thank you.");
  let [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ status: "succeeded", transfer_status: "pending", transferred_cents: 0 });

  // Account ready again: the daily job sends the whole tip, once.
  await db.from("runners").update(stripeReadyColumns()).eq("id", runner.id);
  expect((await cron(request)).status()).toBe(200);
  [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ transfer_status: "transferred", transferred_cents: 1000 });
  expect((await cron(request)).status()).toBe(200);
  expect((await tipsOf(b.orderId))[0].stripe_transfer_id).toBe(tip.stripe_transfer_id);
  // The order's transfers and the 90/10 split are exactly as before the tip.
  expect(await transfersOf(b.orderId)).toEqual([{ part: 1, amount_cents: order.runner_payout_cents, status: "transferred" }]);
  const after = await orderRow(b.orderId);
  expect([after.total_cents, after.platform_fee_cents, after.runner_payout_cents]).toEqual([order.total_cents, order.platform_fee_cents, order.runner_payout_cents]);

  // The Linen Concierge sees "Tip (100% yours)" on the order and in the earnings.
  await page.goto(`/concierge/order/${b.orderId}`);
  await expect(page.getByTestId("order-tip")).toContainText("$10.00");
  await page.goto("/concierge/earnings");
  await expect(page.getByTestId("earnings-tips")).toContainText("$10.00");
  await expect(page.getByTestId("earnings-year")).toContainText("$10.00 in tips");
  await customer.close();
});

test("Tips: a full refund after a tip flags the order for the admin and never pulls the tip back", async ({ page, request }) => {
  const { runner, b, receiptUrl } = await paidOrder(page, request, "s15-refund");
  await deliverInDb(b.orderId, runner.id);
  await page.goto(receiptUrl);
  await page.getByTestId("tip-choice-300").check();
  await page.getByTestId("tip-continue").click();
  await page.getByTestId("tip-confirm").click();
  await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $3.00. Thank you.");

  // The booking payment is refunded in full in the Stripe dashboard.
  const [booking] = await paymentsOf(b.orderId);
  const status = await sendStripeEvent(request, "charge.refunded", {
    id: booking.stripe_charge_id,
    object: "charge",
    amount: booking.amount_cents,
    amount_refunded: booking.amount_cents,
    refunded: true,
    payment_intent: booking.stripe_payment_intent_id,
  });
  expect(status).toBe(200);
  const [tip] = await tipsOf(b.orderId);
  expect(tip.refund_flagged_at).toBeTruthy();
  expect(tip).toMatchObject({ status: "succeeded", transfer_status: "transferred", transferred_cents: 300 });
  // One email to each admin address.
  const { data: mails } = await service().from("email_log").select("to_email, subject").eq("template", "admin-tip-after-refund").eq("related_order_id", b.orderId);
  expect(mails!.length).toBeGreaterThan(0);
  expect(new Set(mails!.map((m) => m.to_email)).size).toBe(mails!.length);
  // A second refund event does not alert again.
  await sendStripeEvent(request, "charge.refunded", { id: booking.stripe_charge_id, object: "charge", amount_refunded: booking.amount_cents, payment_intent: booking.stripe_payment_intent_id });
  const { data: again } = await service().from("email_log").select("id").eq("template", "admin-tip-after-refund").eq("related_order_id", b.orderId);
  expect(again).toHaveLength(mails!.length);

  await signInAsAdmin(page);
  await page.goto(`/admin/orders/${b.orderId}`);
  await expect(page.getByTestId("admin-tip")).toContainText("$3.00");
  await expect(page.getByTestId("admin-tip-refund-flag")).toBeVisible();
  await page.goto("/admin/payouts");
  await expect(page.getByTestId(`tip-${b.orderId}`)).toContainText("$3.00");
});
