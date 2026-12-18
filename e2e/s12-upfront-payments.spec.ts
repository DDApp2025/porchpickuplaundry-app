import { expect, test, type Page } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openCustomerLink, service, signInAsAdmin, signInAsRunner } from "./helpers";
import { book, bookAndPay, bookingFields, DECLINE_TAG, MARKETING_ORIGIN, payOnCheckout, paymentsOf } from "./payment-helpers";

// Robert's 2026-12-17 payment changes (docs/UPFRONT_PAYMENTS.md): $17.99 a bag, the 2-bag minimum ($35.98)
// charged at booking with the card saved, the difference charged at pickup, refunds on cancel, card only,
// receipts after every charge.

const CRON_SECRET = "e2e-cron-secret";

// Paid bookings reach the Available list only once the launch threshold of Stripe-ready Linen Concierges (3) is
// met; seed it so this file does not depend on what ran before it.
test.beforeAll(async () => {
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`launch-${i}`, ["89199"]);
});

async function acceptAndPickUp(page: Page, runnerEmail: string, orderId: string, bags: string, comforters = "") {
  await signInAsRunner(page, runnerEmail);
  const card = page.getByTestId(`available-order-${orderId}`);
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(new RegExp(`/concierge/order/${orderId}`));
  await page.getByLabel("How many bags did you pick up?").fill(bags);
  if (comforters) await page.getByLabel("Number of comforters").fill(comforters);
  await page.getByRole("button", { name: "Mark picked up" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Picked up");
}

test("Upfront: a booking waits for its card payment, then lands on the receipt page and is confirmed", async ({ page, request }) => {
  const runner = await seedApprovedRunner("s12-runner", ["89101"]);
  const b = await book(request, bookingFields());
  const db = service();

  // Not confirmed yet: no emails, no Linen Concierge can see it.
  const { data: waiting } = await db.from("orders").select("status, total_cents").eq("id", b.orderId).single();
  expect(waiting?.status).toBe("awaiting_payment");
  const { data: mails } = await db.from("email_log").select("template").eq("related_order_id", b.orderId);
  expect(mails ?? []).toHaveLength(0);
  const [booking] = await paymentsOf(b.orderId);
  expect(booking).toMatchObject({ kind: "booking", amount_cents: 3598, status: "pending" });

  // Card only: the payment page offers no bank account.
  await page.goto(b.checkoutUrl);
  await expect(page.getByTestId("mock-checkout-amount")).toHaveText("$35.98");
  await expect(page.getByRole("button", { name: "Pay by bank account (test)" })).toHaveCount(0);
  await payOnCheckout(page, b.orderId);

  // The receipt page (a guest: no sign-in needed coming back from Stripe).
  await expect(page.getByTestId("receipt-heading")).toHaveText("Payment received");
  await expect(page.getByTestId("receipt-amount")).toHaveText("$35.98");
  await expect(page.getByTestId("receipt-method")).toHaveText("Visa ending in 4242");
  await expect(page.getByTestId("receipt-lines")).toContainText("2 bags at $17.99");
  await expect(page.getByText("Your pickup is booked.")).toBeVisible();
  await expect(page.getByTestId("receipt-view-order")).toHaveAttribute("href", new RegExp(`^/order/${b.orderId}\\?c=[0-9a-f]{32}$`));
  await expect(page.getByTestId("receipt-back-site")).toHaveText("Back to porchpickuplaundry.com");
  const pdfHref = await page.getByTestId("receipt-download").getAttribute("href");
  const pdf = await request.get(pdfHref!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  // Without the token the PDF is refused.
  expect((await request.get(pdfHref!.replace(/&t=[0-9a-f]+/, ""))).status()).toBe(404);

  const { data: confirmed } = await db.from("orders").select("status, stripe_customer_id, stripe_payment_method_id").eq("id", b.orderId).single();
  expect(confirmed?.status).toBe("pending");
  expect(confirmed?.stripe_customer_id).toMatch(/^cus_mock_/);
  expect(confirmed?.stripe_payment_method_id).toMatch(/^pm_mock_/);
  const [paid] = await paymentsOf(b.orderId);
  expect(paid).toMatchObject({ status: "succeeded", card_brand: "visa", card_last4: "4242" });

  // Now the emails go out: confirmation (with what was paid) and the receipt.
  const confirmation = await latestEmail(b.fields.email, { template: "customer-booking-confirmation" });
  expect(confirmation.body_text).toContain("$35.98");
  const receipt = await latestEmail(b.fields.email, { template: "customer-payment-receipt" });
  expect(receipt.subject).toContain("$35.98");
  expect(receipt.body_text).toContain("Visa ending in 4242");
  expect(receipt.body_text).toContain(`/order/${b.orderId}/receipt/pdf?payment=`);
  await latestEmail(runner.email, { template: "runner-order-available" });

  // The order page tracker shows the payment step with the amount.
  await openCustomerLink(page, extractLink(confirmation.body_text, `/order/${b.orderId}`));
  await expect(page.getByTestId("step-paid")).toContainText("Payment received: $35.98 paid");
  await expect(page.getByTestId("receipt-download")).toBeVisible();
});

test("Upfront: leaving the payment page keeps the booking unconfirmed, and the unpaid booking is canceled after 24 hours", async ({ page, request }) => {
  const b = await book(request, bookingFields());
  await page.goto(b.checkoutUrl);
  await page.getByRole("link", { name: "Cancel and go back" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${b.orderId}/checkout-canceled`));
  await expect(page.getByTestId("checkout-canceled")).toContainText("Your booking is not confirmed yet");
  await expect(page.getByTestId("checkout-canceled")).toContainText("$35.98");
  // Pay and confirm reopens the same payment page.
  await page.getByTestId("checkout-retry").click();
  await expect(page).toHaveURL(/\/dev\/stripe-checkout\/cs_mock_/);
  expect(page.url()).toBe(b.checkoutUrl);

  const db = service();
  await db.from("orders").update({ created_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", b.orderId);
  const run = await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  expect(run.status()).toBe(200);
  expect((await run.json()).unpaidCanceled).toBeGreaterThanOrEqual(1);
  const { data: order } = await db.from("orders").select("status, canceled_reason").eq("id", b.orderId).single();
  expect(order).toMatchObject({ status: "canceled", canceled_reason: "Booking never paid" });
});

test("Upfront: extra bags and a comforter are charged to the saved card at pickup, and the payout is split across both charges", async ({ page, request, browser }) => {
  const runner = await seedApprovedRunner("s12-extra", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { bags: "3 bags" });

  // 4 bags x $17.99 = $71.96 + 1 comforter $30.00 = $101.96; paid $35.98 at booking, so $65.98 more.
  await acceptAndPickUp(page, runner.email, b.orderId, "4", "1");
  await expect(page.getByRole("status")).toContainText("We charged the customer's saved card $65.98 for the extra. The total of $101.96 is paid.");
  const payments = await paymentsOf(b.orderId);
  expect(payments.map((p) => [p.kind, p.amount_cents, p.status])).toEqual([
    ["booking", 3598, "succeeded"],
    ["pickup_extra", 6598, "succeeded"],
  ]);
  const db = service();
  const { data: invoice } = await db.from("invoices").select("status, amount_cents").eq("order_id", b.orderId).single();
  expect(invoice).toMatchObject({ status: "paid", amount_cents: 10196 });
  const pickedUp = await latestEmail(b.fields.email, { template: "customer-order-picked-up" });
  expect(pickedUp.body_text).toContain("We charged the extra $65.98");
  const extraReceipt = await latestEmail(b.fields.email, { template: "customer-payment-receipt" });
  expect(extraReceipt.subject).toContain("$65.98");

  await page.getByRole("button", { name: "Start washing" }).click();
  await page.getByRole("button", { name: "Out for delivery" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Completed");

  // 90 percent of $101.96 = 10196 - round(10196 x 0.10 = 1019.6) = 9176, sent as $35.98 + $55.78.
  const { data: transfers } = await db.from("transfers").select("part, amount_cents, status, source_charge_id").eq("order_id", b.orderId).order("part");
  expect(transfers?.map((t) => [t.part, t.amount_cents, t.status])).toEqual([
    [1, 3598, "transferred"],
    [2, 5578, "transferred"],
  ]);
  expect(transfers?.[0].source_charge_id).toBe(payments[0].stripe_charge_id);
  expect(transfers?.[1].source_charge_id).toBe(payments[1].stripe_charge_id);
  await expect(page.getByTestId("order-transfer-status")).toHaveText("Sent");

  // The customer's order page: tracker amount, the latest receipt and both payments.
  const confirmation = await latestEmail(b.fields.email, { template: "customer-booking-confirmation" });
  await openCustomerLink(customer, extractLink(confirmation.body_text, `/order/${b.orderId}`));
  // Completed order: the receipt card's big number is the order total, not the last payment ($65.98).
  await expect(customer.getByTestId("receipt-amount")).toHaveText("$101.96");
  await expect(customer.getByTestId("receipt-lines")).toContainText("$65.98");
  await expect(customer.getByTestId("payments-list")).toContainText("$35.98");
  await expect(customer.getByTestId("paid-so-far")).toContainText("$101.96");
  await expect(customer.getByTestId("receipt-back")).toContainText("Your laundry was delivered");
  await customer.close();
});

test("Upfront: fewer than 2 bags costs the minimum, so nothing more is charged at pickup", async ({ page, request, browser }) => {
  const runner = await seedApprovedRunner("s12-one", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request);
  await customer.close();
  await acceptAndPickUp(page, runner.email, b.orderId, "1");
  await expect(page.getByRole("status")).toContainText("Nothing more to charge");
  await expect(page.getByText("2 bags (minimum) at $17.99")).toBeVisible();
  const { data: order } = await service().from("orders").select("total_cents, delivery_fee_cents").eq("id", b.orderId).single();
  expect(order).toMatchObject({ total_cents: 3598, delivery_fee_cents: 0 });
  expect((await paymentsOf(b.orderId)).map((p) => p.kind)).toEqual(["booking"]);
});

test("Upfront: a declined extra charge warns the Linen Concierge and emails the customer a link to pay with another card", async ({ page, request, browser }) => {
  const runner = await seedApprovedRunner("s12-decline", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${DECLINE_TAG}-${Date.now()}@example.com` });

  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  await expect(page.getByTestId("charge-declined")).toContainText("The customer's card was declined for the extra $17.99");
  await expect(page.getByTestId("charge-declined")).toContainText(
    "We emailed the customer and will try the card again once a day for 3 days. Take the bags. After delivery you are paid 90 percent of what was collected now, and the rest once the customer pays.",
  );
  const [, extra] = await paymentsOf(b.orderId);
  expect(extra).toMatchObject({ kind: "pickup_extra", amount_cents: 1799, status: "failed" });
  const declined = await latestEmail(b.fields.email, { template: "customer-card-declined" });
  expect(declined.subject).toContain("$17.99");
  expect(declined.body_text).toContain("We will try your card again once a day, 3 more times.");
  const payLink = declined.body_text.match(/https?:\/\/\S+\/order\/[0-9a-f-]+\/pay/)![0];

  // While the balance is unpaid, the same customer (any letter case) cannot book again: no order, no charge.
  const again = await request.post("/api/bookings", {
    multipart: bookingFields({ email: b.fields.email.toUpperCase() }),
    headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" },
  });
  expect(again.status()).toBe(409);
  // Nothing about the earlier order is in the answer (anyone can type an email): the Pay link is emailed instead.
  const message = "You have an unpaid balance from an earlier order. We emailed you a link to pay it.";
  expect(await again.json()).toEqual({ ok: false, blocked: true, message, errors: [{ field: "form", message }] });
  const balanceMail = await latestEmail(b.fields.email, { template: "customer-balance-before-booking" });
  expect(balanceMail.body_text).toContain("$17.99");
  expect(balanceMail.body_text).toContain(`/order/${b.orderId}/pay`);
  const es = await request.post("/api/bookings", { multipart: bookingFields({ email: b.fields.email, language: "es" }), headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(es.status()).toBe(409);
  expect((await es.json()).message).toBe("Tiene un saldo sin pagar de un pedido anterior. Le enviamos por correo un enlace para pagarlo.");
  // At most one Pay link email an hour, however many tries.
  const { count: balanceMails } = await service().from("email_log").select("id", { count: "exact", head: true }).eq("to_email", b.fields.email).eq("template", "customer-balance-before-booking");
  expect(balanceMails).toBe(1);
  // A plain form post lands on a page that says the same, with no order details.
  const plain = await request.post("/api/bookings", { multipart: bookingFields({ email: b.fields.email }), headers: { Origin: MARKETING_ORIGIN }, maxRedirects: 0 });
  expect(plain.status()).toBe(303);
  expect(plain.headers()["location"]).toMatch(/\/booking-blocked\?lang=en$/);
  const { count: newOrders } = await service().from("orders").select("id", { count: "exact", head: true }).ilike("email", b.fields.email);
  expect(newOrders).toBe(1);

  // The admin sees the unpaid balance on the order and in the list.
  const admin = await browser.newPage();
  await signInAsAdmin(admin);
  await admin.goto(`/admin/orders/${b.orderId}`);
  await expect(admin.getByTestId("admin-balance-due")).toContainText("$17.99 due ($35.98 collected so far). Card retries: 0 of 3, last try");
  await admin.goto(`/admin/orders?q=${encodeURIComponent(b.fields.email)}`);
  await expect(admin.getByTestId("balance-due")).toHaveText("Balance due $17.99 (card declined)");
  await admin.close();

  // The customer pays the balance with another card (the Pay link needs no sign-in).
  await customer.goto(payLink);
  await expect(customer.getByTestId("mock-checkout-amount")).toHaveText("$17.99");
  await payOnCheckout(customer, b.orderId);
  await expect(customer.getByTestId("receipt-amount")).toHaveText("$17.99");
  await expect(customer.getByTestId("receipt-lines")).toContainText("Paid before");
  const { data: invoice } = await service().from("invoices").select("status").eq("order_id", b.orderId).single();
  expect(invoice?.status).toBe("paid");
  await page.reload();
  await expect(page.getByTestId("charge-declined")).toHaveCount(0);
  // Paid: the customer can book again.
  const ok = await request.post("/api/bookings", { multipart: bookingFields({ email: b.fields.email }), headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(ok.status()).toBe(201);
  await customer.close();
});

test("Upfront: after a decline the Linen Concierge is paid 90 percent of what was collected; the card is retried daily, 3 times; the rest is paid when it goes through", async ({ page, request, browser }) => {
  const db = service();
  const runner = await seedApprovedRunner("s12-retry", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${DECLINE_TAG}-retry-${Date.now()}@example.com` });
  await customer.close();

  // 3 bags: $53.97, Linen Concierge share 4857. $35.98 collected; the extra $17.99 is declined.
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  await expect(page.getByTestId("charge-declined")).toBeVisible();
  await page.getByRole("button", { name: "Start washing" }).click();
  await page.getByRole("button", { name: "Out for delivery" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Delivered");
  // After delivery: 90 percent of the $35.98 collected = 3598 - round(359.8) = 3238.
  let { data: transfers } = await db.from("transfers").select("part, amount_cents, status").eq("order_id", b.orderId).order("part");
  expect(transfers).toEqual([{ part: 1, amount_cents: 3238, status: "transferred" }]);
  await expect(page.getByTestId("order-transfer-status")).toHaveText("$32.38 sent. The other $16.19 is sent once the customer pays.");

  const cron = () => request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const dayLater = () => db.from("orders").update({ extra_charge_last_attempt_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", b.orderId);

  // Less than 24 hours after the pickup attempt: no retry yet.
  await cron();
  expect((await db.from("orders").select("extra_charge_retries").eq("id", b.orderId).single()).data?.extra_charge_retries).toBe(0);

  // Day 1: declined again; the customer is emailed with 2 tries left.
  await dayLater();
  const since = new Date();
  expect((await (await cron()).json()).cardRetries).toBeGreaterThanOrEqual(1);
  const retry1 = await latestEmail(b.fields.email, { template: "customer-card-declined", since });
  expect(retry1.body_text).toContain("We will try your card again once a day, 2 more times.");
  // A second run the same day does not try again.
  await cron();
  expect((await db.from("orders").select("extra_charge_retries").eq("id", b.orderId).single()).data?.extra_charge_retries).toBe(1);

  // Day 2: the card goes through (the fake charges this saved card): the receipt is emailed, the order
  // completes, and the rest of the share (4857 - 3238 = 1619) is sent.
  await db.from("orders").update({ stripe_payment_method_id: "pm_mock_ok_retry" }).eq("id", b.orderId);
  await dayLater();
  const since2 = new Date();
  await cron();
  const receipt = await latestEmail(b.fields.email, { template: "customer-payment-receipt", since: since2 });
  expect(receipt.subject).toContain("$17.99");
  const { data: order } = await db.from("orders").select("status, extra_charge_retries").eq("id", b.orderId).single();
  expect(order).toMatchObject({ status: "completed", extra_charge_retries: 2 });
  ({ data: transfers } = await db.from("transfers").select("part, amount_cents, status").eq("order_id", b.orderId).order("part"));
  expect(transfers).toEqual([
    { part: 1, amount_cents: 3238, status: "transferred" },
    { part: 2, amount_cents: 1619, status: "transferred" },
  ]);
  await page.reload();
  await expect(page.getByTestId("order-transfer-status")).toHaveText("Sent");
  // Nothing more after it is paid.
  await dayLater();
  await cron();
  expect((await db.from("orders").select("extra_charge_retries").eq("id", b.orderId).single()).data?.extra_charge_retries).toBe(2);
});

test("Upfront: the card is tried at most 3 times after the pickup decline, the last email says it will not be tried again", async ({ page, request, browser }) => {
  const db = service();
  const runner = await seedApprovedRunner("s12-retry3", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request, { email: `${DECLINE_TAG}-three-${Date.now()}@example.com` });
  await customer.close();
  await acceptAndPickUp(page, runner.email, b.orderId, "3");
  const cron = () => request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  for (let i = 1; i <= 4; i++) {
    await db.from("orders").update({ extra_charge_last_attempt_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", b.orderId);
    await cron();
  }
  const { data: order } = await db.from("orders").select("extra_charge_retries").eq("id", b.orderId).single();
  expect(order?.extra_charge_retries).toBe(3);
  const failed = (await paymentsOf(b.orderId)).filter((p) => p.kind === "pickup_extra" && p.status === "failed");
  // The pickup attempt plus 3 retries.
  expect(failed).toHaveLength(4);
  const last = await latestEmail(b.fields.email, { template: "customer-card-declined" });
  expect(last.body_text).toContain("We will not try that card again.");
});

test("Upfront: one reminder 1 hour after a booking that was not paid, with the Pay link", async ({ request }) => {
  const db = service();
  const b = await book(request, bookingFields({ language: "es" }));
  const cron = () => request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  await cron();
  const none = await db.from("email_log").select("id").eq("related_order_id", b.orderId).eq("template", "customer-booking-payment-reminder");
  expect(none.data ?? []).toHaveLength(0);
  await db.from("orders").update({ created_at: new Date(Date.now() - 2 * 3600_000).toISOString() }).eq("id", b.orderId);
  expect((await (await cron()).json()).unpaidReminded).toBeGreaterThanOrEqual(1);
  const mail = await latestEmail(b.fields.email, { template: "customer-booking-payment-reminder" });
  expect(mail.subject).toBe("Termine de reservar su recogida: falta el pago");
  expect(mail.body_text).toContain("$35.98");
  expect(mail.body_text).toContain(`/order/${b.orderId}/pay`);
  // Once only.
  await cron();
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", b.orderId).eq("template", "customer-booking-payment-reminder");
  expect(count).toBe(1);
  // The Pay link opens the booking payment.
  const pay = await request.get(`/order/${b.orderId}/pay`, { maxRedirects: 0 });
  expect(pay.headers()["location"]).toMatch(/\/dev\/stripe-checkout\/cs_mock_/);
});

test("Upfront: cancel before acceptance refunds in full; after acceptance the $10 fee is kept and the rest refunded", async ({ page, request, browser }) => {
  const db = service();
  // Before a Linen Concierge accepts: full refund.
  const free = await bookAndPay(page, request);
  const freeMail = await latestEmail(free.fields.email, { template: "customer-booking-confirmation" });
  await openCustomerLink(page, extractLink(freeMail.body_text, `/order/${free.orderId}`));
  await expect(page.getByText("You can cancel for a full refund until a Linen Concierge accepts your pickup.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel pickup" }).click();
  await expect(page.getByText("Your order is canceled.")).toBeVisible();
  expect((await paymentsOf(free.orderId))[0]).toMatchObject({ amount_cents: 3598, refunded_cents: 3598 });
  const refundMail = await latestEmail(free.fields.email, { template: "customer-order-canceled" });
  expect(refundMail.subject).toContain("$35.98 refunded");

  // After acceptance: the $10 fee is kept, $25.98 refunded, and the Linen Concierge gets their $7.
  const runner = await seedApprovedRunner("s12-cancel", ["89101"]);
  const customer = await browser.newPage();
  const late = await bookAndPay(customer, request);
  await db.from("orders").update({ status: "accepted", runner_id: runner.id, accepted_at: new Date().toISOString() }).eq("id", late.orderId);
  const lateMail = await latestEmail(late.fields.email, { template: "customer-booking-confirmation" });
  await openCustomerLink(customer, extractLink(lateMail.body_text, `/order/${late.orderId}`));
  await customer.getByRole("button", { name: "Cancel ($10.00 fee, rest refunded)" }).click();
  await expect(customer.getByText("Your order is canceled.")).toBeVisible();
  expect((await paymentsOf(late.orderId))[0]).toMatchObject({ amount_cents: 3598, refunded_cents: 2598 });
  const { data: inv } = await db.from("invoices").select("status, amount_cents").eq("order_id", late.orderId).single();
  expect(inv).toMatchObject({ status: "paid", amount_cents: 1000 });
  const { data: tr } = await db.from("transfers").select("amount_cents, status").eq("order_id", late.orderId);
  expect(tr).toEqual([{ amount_cents: 700, status: "transferred" }]);
  const lateRefund = await latestEmail(late.fields.email, { template: "customer-order-canceled" });
  expect(lateRefund.body_text).toContain("We kept the $10.00 fee and refunded $25.98 to your card.");
  await customer.close();
});

test("Upfront: a no-show keeps the $10 fee and refunds the rest", async ({ page, request, browser }) => {
  const runner = await seedApprovedRunner("s12-noshow", ["89101"]);
  const customer = await browser.newPage();
  const b = await bookAndPay(customer, request);
  await customer.close();
  await signInAsRunner(page, runner.email);
  await page.getByTestId(`available-order-${b.orderId}`).getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(new RegExp(`/concierge/order/${b.orderId}`));
  await page.getByRole("button", { name: "Customer not there" }).click();
  await expect(page.getByText(/^Reported\./)).toBeVisible();
  expect((await paymentsOf(b.orderId))[0]).toMatchObject({ refunded_cents: 2598 });
  const mail = await latestEmail(b.fields.email, { template: "customer-order-canceled" });
  expect(mail.body_text).toContain("refunded $25.98");
});

test("Upfront: the receipt page and emails are in Spanish for a Spanish booking", async ({ page, request }) => {
  // Booked in Spanish on the marketing site; no language cookie on this site: the receipt follows the order.
  const b = await book(request, bookingFields({ language: "es" }));
  await page.goto(b.checkoutUrl);
  await payOnCheckout(page, b.orderId);
  await expect(page.getByTestId("receipt-heading")).toHaveText("Pago recibido");
  await expect(page.getByTestId("receipt-method")).toHaveText("Visa terminada en 4242");
  await expect(page.getByTestId("receipt-download")).toHaveText("Descargar recibo");
  await expect(page.getByTestId("receipt-view-order")).toHaveText("Ver mi pedido");
  await expect(page.getByTestId("receipt-back-site")).toHaveText("Volver a porchpickuplaundry.com");
  const mail = await latestEmail(b.fields.email, { template: "customer-payment-receipt" });
  expect(mail.subject).toContain("Recibo: $35.98");
  expect(mail.body_text).toContain("Visa terminada en 4242");
});
