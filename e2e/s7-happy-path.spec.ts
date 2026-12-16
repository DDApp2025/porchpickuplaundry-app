import { expect, test } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openSignInLink, service, signInAsAdmin, submitRunnerApplication, uniqueEmail } from "./helpers";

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

  // Launch gating needs 3 approved Runners. Top up with seeded Runners outside this test's ZIP if needed.
  const { count } = await db.from("runners").select("id", { count: "exact", head: true }).eq("status", "approved");
  for (let i = count ?? 0; i < 2; i++) await seedApprovedRunner("s7-filler", ["89002"]);

  const admin = await (await browser.newContext()).newPage();
  const runner = await (await browser.newContext()).newPage();
  const customer = await (await browser.newContext()).newPage();

  // 1. Runner applies.
  const runnerEmail = uniqueEmail("s7-runner");
  await submitRunnerApplication(runner, { name: "Taylor Runner", email: runnerEmail, areas: ["Las Vegas"] });

  // 2. Admin approves.
  await signInAsAdmin(admin);
  await admin.goto("/admin/applications");
  await admin.getByRole("link", { name: new RegExp(runnerEmail) }).click();
  await admin.getByRole("button", { name: "Approve and email sign-in link" }).click();
  await expect(admin.getByRole("status")).toContainText("Approved");
  await admin.goto("/admin");
  await expect(admin.getByTestId("launch-ready")).toBeVisible();

  // 3. Runner signs in from the approval email.
  const approval = await latestEmail(runnerEmail, { template: "application-approved" });
  await openSignInLink(runner, extractLink(approval.body_text));
  await expect(runner).toHaveURL(/\/runner$/);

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
  expect(booking.status).toBe("pending");

  // 5. Runner accepts and works the order to delivered.
  await runner.goto("/runner");
  const card = runner.getByTestId(`available-order-${booking.orderId}`);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(runner).toHaveURL(new RegExp(`/runner/order/${booking.orderId}`));
  await runner.getByLabel("How many bags did you pick up?").fill("2");
  await runner.getByRole("button", { name: "Mark picked up" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Picked up");
  await runner.getByRole("button", { name: "Start washing" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Washing");
  await runner.getByRole("button", { name: "Out for delivery" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Out for delivery");
  await runner.getByRole("button", { name: "Mark delivered" }).click();
  await expect(runner.getByTestId("order-status")).toContainText("Delivered");

  // Customer got every status email.
  for (const t of ["customer-order-accepted", "customer-order-picked-up", "customer-order-out-for-delivery", "customer-order-delivered-invoice"]) {
    await latestEmail(customerEmail, { template: t });
  }

  // 6. Customer opens the status link and sees the delivered invoice with payment instructions.
  const confirmation = await latestEmail(customerEmail, { template: "customer-booking-confirmation" });
  await openSignInLink(customer, extractLink(confirmation.body_text));
  await expect(customer).toHaveURL(new RegExp(`/order/${booking.orderId}$`));
  const invoice = customer.getByTestId("invoice");
  await expect(invoice).toBeVisible();
  await expect(invoice).toContainText("$70.00");
  await expect(invoice).toContainText("Zelle");
  await expect(customer.getByText("Taylor").first()).toBeVisible();

  // 7. Admin generates the weekly payout report: the Runner is owed 89 percent of $70.00.
  await admin.goto(`/admin/payouts?period=${thisWeekSunday()}`);
  await admin.getByRole("button", { name: "Generate payout report" }).click();
  await expect(admin.getByRole("status")).toBeVisible();
  await expect(admin.getByTestId(`payout-${runnerEmail}`).getByTestId("payout-amount")).toHaveText("$62.30");
});
