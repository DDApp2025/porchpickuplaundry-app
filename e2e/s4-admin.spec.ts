import { expect, test } from "@playwright/test";
import { seedApprovedRunner, seedDeliveredOrderLastWeek, signInAsRunnerViaLink } from "./admin-helpers";
import { service, signInAsAdmin } from "./helpers";

test("Session 4: admin home, payout report, invoices and settings", async ({ page }) => {
  const runner = await seedApprovedRunner();
  const { order, period } = await seedDeliveredOrderLastWeek(runner.id);

  await signInAsAdmin(page);

  // Home shows stats and the launch indicator (one of the two states).
  await expect(page.getByTestId("stat-open-orders")).toBeVisible();
  await expect(page.getByTestId("stat-runners")).toBeVisible();
  await expect(page.getByTestId("stat-revenue")).toBeVisible();
  await expect(page.getByTestId("launch-ready").or(page.getByTestId("launch-not-ready"))).toBeVisible();

  // Orders list and detail with audit trail section.
  await page.goto(`/admin/orders?q=${encodeURIComponent(order.email!)}`);
  await page.getByTestId("orders-table").getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/orders/${order.id}$`));
  await page.getByLabel("Add a note").fill("E2E note");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByTestId("audit-trail")).toContainText("E2E note");

  // Payouts: the delivered order waits for the customer's payment.
  await page.goto(`/admin/payouts?period=${period.start}`);
  const line = page.getByTestId(`transfer-${order.id}`);
  await expect(line.getByTestId("transfer-state")).toHaveText("Waiting for customer payment");
  await expect(line.getByTestId("transfer-amount")).toHaveText("$60.20");

  // Invoice: mark paid outside Stripe (escape hatch). The order completes and the Linen Concierge's share (stored on this older order) is
  // transferred through Stripe (the test fake).
  await page.goto("/admin/invoices");
  const inv = page.getByTestId(`invoice-${order.id}`);
  await inv.getByLabel(/Paid outside Stripe/).fill("CASH-E2E");
  await inv.getByRole("button", { name: "Mark paid outside Stripe" }).click();
  await expect(page.getByRole("status")).toContainText("Invoice marked paid outside Stripe");
  const db = service();
  const { data: after } = await db.from("orders").select("status").eq("id", order.id).single();
  expect(after?.status).toBe("completed");
  const { data: transfer } = await db.from("transfers").select("status, amount_cents, stripe_transfer_id").eq("order_id", order.id).single();
  expect(transfer).toMatchObject({ status: "transferred", amount_cents: 6020 });
  expect(transfer?.stripe_transfer_id).toMatch(/^tr_mock_/);

  await page.goto(`/admin/payouts?period=${period.start}`);
  await expect(line.getByTestId("transfer-state")).toHaveText("Transferred");
  await expect(line).toContainText(transfer!.stripe_transfer_id!);

  // Settings: no payment handles any more; saving still works and shows the Stripe mode.
  await page.goto("/admin/settings");
  await expect(page.getByTestId("stripe-mode")).toHaveText("test fake (STRIPE_MOCK)");
  await expect(page.getByText(/Venmo|Zelle/)).toHaveCount(0);
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status")).toContainText("Settings saved");
});

test("Session 4 (Stripe): a transfer waits for the Linen Concierge's Stripe setup, then Refresh from Stripe sends it", async ({ page }) => {
  const runner = await seedApprovedRunner("s4-notready", ["89101"], false);
  const { order, period } = await seedDeliveredOrderLastWeek(runner.id, "paid");
  const db = service();

  await signInAsAdmin(page);
  await page.goto(`/admin/payouts?period=${period.start}`);
  const line = page.getByTestId(`transfer-${order.id}`);
  await expect(line.getByTestId("transfer-state")).toHaveText("Not sent yet");
  await line.getByRole("button", { name: "Send transfer" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "cannot receive transfers yet" })).toBeVisible();
  await expect(page.getByTestId(`transfer-${order.id}`).getByTestId("transfer-state")).toHaveText("Waiting for the Linen Concierge's Stripe setup");
  await expect(page.getByTestId(`attention-${order.id}`)).toBeVisible();

  // The Linen Concierge finished onboarding at Stripe; the admin refreshes their status, and the waiting transfer goes out.
  await page.goto(`/admin/concierges?q=${encodeURIComponent(runner.email)}`);
  const row = page.getByTestId(`runner-${runner.email}`);
  await expect(row.getByTestId("stripe-status")).toContainText("In progress");
  await row.getByRole("button", { name: "Refresh from Stripe" }).click();
  await expect(page.getByRole("status")).toContainText("Ready");
  await expect(page.getByTestId(`runner-${runner.email}`).getByTestId("stripe-status")).toContainText("Ready");

  const { data: transfer } = await db.from("transfers").select("status, amount_cents").eq("order_id", order.id).single();
  expect(transfer).toMatchObject({ status: "transferred", amount_cents: 6020 });
  await page.goto(`/admin/payouts?period=${period.start}`);
  await expect(page.getByTestId(`transfer-${order.id}`).getByTestId("transfer-state")).toHaveText("Transferred");
});

test("Session 4: a signed-in non-admin is sent away from /admin", async ({ page }) => {
  const runner = await seedApprovedRunner("s4-nonadmin");
  await signInAsRunnerViaLink(page, runner.email);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/settings");
  await expect(page).toHaveURL(/\/$/);
});

test("Session 4: an admin sign-in lasts 30 days on the device, and survives a reload with no new link", async ({ page, context }) => {
  await signInAsAdmin(page);
  const auth = (await context.cookies()).filter((c) => /^sb-.*-auth-token/.test(c.name));
  expect(auth.length).toBeGreaterThan(0);
  const days = (auth[0].expires * 1000 - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThan(30.1);

  // A new page in the same browser opens the admin area without asking for a link.
  const again = await context.newPage();
  await again.goto("/admin/settings");
  await expect(again).toHaveURL(/\/admin\/settings$/);
  await expect(page.getByText("this device stays signed in for 30 days")).toHaveCount(0);
});
