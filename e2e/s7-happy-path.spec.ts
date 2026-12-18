import { expect, test } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openCustomerLink, openSignInLink, service, signInAsAdmin, submitRunnerApplication, uniqueEmail } from "./helpers";

/** Sunday that starts the current Las Vegas week, as YYYY-MM-DD. */
function thisWeekSunday() {
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }) + "T12:00:00Z");
  const sunday = new Date(today.getTime() - today.getUTCDay() * 86_400_000);
  return sunday.toISOString().slice(0, 10);
}

function tomorrow() {
  return new Date(Date.now() + 36 * 3600_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

test("Session 7: full marketplace happy path", async ({ browser, request }) => {
  test.setTimeout(240_000);
  const db = service();

  // Launch gating needs 3 approved Linen Concierges set up with Stripe. Top up with seeded Linen Concierges outside this test's ZIP if needed.
  const { count } = await db.from("runners").select("id", { count: "exact", head: true }).eq("status", "approved").eq("stripe_ready", true);
  for (let i = count ?? 0; i < 2; i++) await seedApprovedRunner("s7-filler", ["89002"]);

  const admin = await (await browser.newContext()).newPage();
  const runner = await (await browser.newContext()).newPage();
  const customer = await (await browser.newContext()).newPage();

  // 1. Linen Concierge applies.
  const runnerEmail = uniqueEmail("s7-runner");
  await submitRunnerApplication(runner, { name: "Taylor Linen Concierge", email: runnerEmail, travelMiles: 10 });

  // 2. Admin approves.
  await signInAsAdmin(admin);
  await admin.goto("/admin/applications");
  await admin.getByRole("link", { name: new RegExp(runnerEmail) }).click();
  await admin.getByRole("button", { name: "Approve and email sign-in link" }).click();
  await expect(admin.getByRole("status")).toContainText("Approved");
  await expect(admin.getByTestId("stripe-status")).toContainText("Not started");

  // 3. Linen Concierge signs in from the approval email. Its first lines and main button are about adding the bank account.
  const approval = await latestEmail(runnerEmail, { template: "application-approved" });
  expect(approval.body_text).toContain("Your next step is to add the bank account where you want to be paid. You cannot accept orders until it is done.");
  expect(approval.body_text).toContain("Social Security number");
  expect(approval.body_text).not.toContain("Stripe");
  await openSignInLink(runner, extractLink(approval.body_text));

  // 3a. First sign-in lands on "Get ready to earn": 1. Application approved (checked), 2. Add your bank account.
  await expect(runner).toHaveURL(/\/concierge\/get-ready$/);
  await expect(runner.getByRole("heading", { name: "Get ready to earn" })).toBeVisible();
  await expect(runner.getByTestId("get-ready-step-1")).toHaveAttribute("data-done", "true");
  await expect(runner.getByTestId("get-ready-step-2")).toHaveAttribute("data-done", "false");
  await expect(runner.getByTestId("get-ready")).toContainText("Have your bank routing number and account number ready (or a debit card).");
  await expect(runner.getByTestId("stripe-setup-needed")).toHaveCount(0); // no competing banner on this screen

  // 3b. Going to the portal now shows the open list with the banner (the checklist is shown once).
  await runner.goto("/concierge");
  await expect(runner).toHaveURL(/\/concierge$/);
  await expect(runner.getByTestId("stripe-setup-needed")).toContainText("One step left: add your bank account to start accepting orders.");

  // 3c. Quitting the secure form partway: the banner says Finish adding, and the button resumes.
  await runner.getByTestId("bank-banner-button").click();
  await expect(runner).toHaveURL(/\/dev\/stripe-onboarding\/acct_mock_/);
  await runner.goto("/concierge");
  await expect(runner.getByTestId("stripe-setup-needed")).toContainText("Finish adding your bank account");
  await expect(runner.getByTestId("bank-banner-button")).toHaveText("Finish adding your bank account");

  // 3d. Back on the checklist, the one button finishes the bank step (Stripe fake), and the Linen Concierge returns to the portal.
  await runner.goto("/concierge/get-ready");
  await runner.getByTestId("get-ready-bank-button").click();
  await expect(runner).toHaveURL(/\/dev\/stripe-onboarding\/acct_mock_/);
  await runner.getByRole("button", { name: "Finish onboarding (test)" }).click();
  await expect(runner).toHaveURL(/\/concierge\?notice=/);
  await expect(runner.getByRole("status")).toContainText("Bank account added. You can now accept orders.");
  await expect(runner.getByTestId("stripe-setup-needed")).toHaveCount(0);
  await runner.goto("/concierge/profile");
  await expect(runner.getByTestId("stripe-card")).toContainText("Bank account added");
  const { data: runnerRow } = await db.from("runners").select("id, stripe_ready, stripe_account_id").eq("email", runnerEmail).single();
  expect(runnerRow?.stripe_ready).toBe(true);
  await admin.goto("/admin");
  await expect(admin.getByTestId("launch-ready")).toBeVisible();

  // 4. Customer books through the public booking API (same fields as the marketing site form).
  const customerEmail = uniqueEmail("s7-customer");
  const res = await request.post("/api/bookings", {
    headers: { Origin: "http://marketing.test", Accept: "application/json" },
    multipart: {
      name: "Jamie Customer",
      phone: "7025550123",
      email: customerEmail,
      street: "777 Las Vegas Blvd",
      city: "Las Vegas",
      state: "NV",
      zip: "89103",
      pickup_date: tomorrow(),
      window: "PM (12pm to 8pm)",
      bags: "2 bags",
      details: "",
      _gotcha: "",
    },
  });
  expect(res.status()).toBe(201);
  const booking = await res.json();
  // 4a. Not confirmed until the 2-bag minimum is paid by card: the customer pays and lands on the receipt page.
  expect(booking.status).toBe("awaiting_payment");
  await customer.goto(booking.checkoutUrl);
  await expect(customer.getByTestId("mock-checkout-amount")).toHaveText("$35.98");
  await customer.getByRole("button", { name: "Pay (test)" }).click();
  await expect(customer).toHaveURL(new RegExp(`/order/${booking.orderId}/receipt\\?session_id=cs_mock_`));
  await expect(customer.getByTestId("receipt-heading")).toHaveText("Payment received");
  await expect(customer.getByTestId("receipt-amount")).toHaveText("$35.98");
  const { data: confirmed } = await db.from("orders").select("status").eq("id", booking.orderId).single();
  expect(confirmed?.status).toBe("pending");

  // 5. Linen Concierge accepts and confirms the bag count at pickup.
  await runner.goto("/concierge");
  const card = runner.getByTestId(`available-order-${booking.orderId}`);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(runner).toHaveURL(new RegExp(`/concierge/order/${booking.orderId}`));
  await runner.getByLabel("How many bags did you pick up?").fill("2");
  await runner.getByRole("button", { name: "Mark picked up" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Picked up");

  // 6. 2 bags: the booking payment covers the final total, so nothing more is charged and the invoice is paid.
  await expect(runner.getByRole("status")).toContainText("Nothing more to charge");
  const pickedUp = await latestEmail(customerEmail, { template: "customer-order-picked-up" });
  expect(pickedUp.body_text).toContain("$35.98");
  expect(pickedUp.body_text).not.toContain(`/order/${booking.orderId}/pay`);
  const { data: paidInvoice } = await db.from("invoices").select("status, method, amount_cents").eq("order_id", booking.orderId).single();
  expect(paidInvoice).toMatchObject({ status: "paid", method: "stripe", amount_cents: 3598 });
  // Paid but not delivered yet: nothing is transferred to the Linen Concierge yet.
  const { count: early } = await db.from("transfers").select("id", { count: "exact", head: true }).eq("order_id", booking.orderId);
  expect(early).toBe(0);

  // 7. Linen Concierge finishes the order. Delivered and paid: the order completes and the Linen Concierge's 90 percent is transferred.
  await runner.reload();
  await expect(runner.getByTestId("order-customer-paid")).toHaveText("Paid");
  await runner.getByRole("button", { name: "Start washing" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Washing");
  await runner.getByRole("button", { name: "Out for delivery" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Out for delivery");
  await runner.getByRole("button", { name: "Mark delivered" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Completed");
  await expect(runner.getByTestId("order-transfer-status")).toHaveText("Sent");
  const { data: transfer } = await db.from("transfers").select("status, amount_cents, stripe_transfer_id, runner_id").eq("order_id", booking.orderId).single();
  // 90 percent of $35.98 = 3598 - round(359.8) = 3238.
  expect(transfer).toMatchObject({ status: "transferred", amount_cents: 3238, runner_id: runnerRow!.id });

  // Customer got every status email; the delivered email says the invoice is paid.
  for (const t of ["customer-order-accepted", "customer-order-picked-up", "customer-order-out-for-delivery"]) {
    await latestEmail(customerEmail, { template: t });
  }
  const delivered = await latestEmail(customerEmail, { template: "customer-order-delivered-invoice" });
  expect(delivered.subject).toContain("is paid");

  // 8. Customer opens the status link and sees the paid invoice and their Linen Concierge.
  const confirmation = await latestEmail(customerEmail, { template: "customer-booking-confirmation" });
  await openCustomerLink(customer, extractLink(confirmation.body_text, `/order/${booking.orderId}`));
  await expect(customer).toHaveURL(new RegExp(`/order/${booking.orderId}\\?c=[0-9a-f]{32}$`));
  // A paid invoice shows as a receipt at the top: amount, date, card, breakdown, receipt link, delivery line.
  const receipt = customer.getByTestId("payment-receipt");
  await expect(receipt).toBeVisible();
  await expect(customer.getByTestId("invoice-paid")).toHaveText("Payment received");
  await expect(receipt.getByTestId("receipt-amount")).toHaveText("$35.98");
  await expect(receipt.getByTestId("receipt-lines")).toContainText("$35.98");
  await expect(customer.getByTestId("step-paid")).toContainText("Payment received: $35.98 paid");
  await expect(receipt.getByTestId("receipt-method")).toHaveText("Visa ending in 4242");
  await expect(receipt.getByTestId("receipt-link")).toHaveAttribute("href", /\/dev\/stripe-receipt\/ch_mock_/);
  await expect(receipt.getByTestId("receipt-back")).toContainText("Your laundry was delivered");
  await expect(customer.getByTestId("invoice")).toHaveCount(0);
  await expect(customer.getByTestId("pay-button")).toHaveCount(0);
  await expect(customer.getByText("Taylor").first()).toBeVisible();

  // 9. Admin payouts shows the Stripe transfer of 90 percent of $35.98.
  await admin.goto(`/admin/payouts?period=${thisWeekSunday()}`);
  const line = admin.getByTestId(`transfer-${booking.orderId}`);
  await expect(line.getByTestId("transfer-amount")).toHaveText("$32.38");
  await expect(line.getByTestId("transfer-state")).toHaveText("Transferred");
  await expect(line).toContainText(transfer!.stripe_transfer_id!);

  // 10. The Linen Concierge sees the transfer on their earnings page.
  await runner.goto("/concierge/earnings");
  await expect(runner.getByTestId("runner-transfers")).toContainText("$32.38");
});
