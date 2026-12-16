import { expect, test } from "@playwright/test";
import { seedApprovedRunner, seedDeliveredOrderLastWeek, signInAsRunnerViaLink } from "./admin-helpers";
import { latestEmail, service, signInAsAdmin } from "./helpers";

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

  // Payout report for last completed week.
  await page.goto(`/admin/payouts?period=${period.start}`);
  await page.getByRole("button", { name: "Generate payout report" }).click();
  await expect(page.getByRole("status")).toContainText("Added");
  const row = page.getByTestId(`payout-${runner.email}`);
  await expect(row.getByTestId("payout-amount")).toHaveText("$62.30");
  await row.getByLabel("Reference or confirmation number").fill("ZELLE-E2E-1");
  await row.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("status")).toContainText("Marked paid");
  await expect(page.getByTestId(`payout-${runner.email}`)).toContainText("ZELLE-E2E-1");
  const payoutMail = await latestEmail(runner.email, { template: "runner-weekly-payout-sent" });
  expect(payoutMail.body_text).toContain("62.30");

  // Invoice: mark paid, order becomes completed.
  await page.goto("/admin/invoices");
  const inv = page.getByTestId(`invoice-${order.id}`);
  await inv.getByLabel("Reference (optional)").fill("VENMO-E2E");
  await inv.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("status")).toContainText("Invoice marked paid");
  const { data: after } = await service().from("orders").select("status").eq("id", order.id).single();
  expect(after?.status).toBe("completed");

  // Settings: change the Venmo handle, see it saved, then restore it.
  const db = service();
  const { data: original } = await db.from("settings").select("value").eq("key", "payment_venmo").single();
  await page.goto("/admin/settings");
  await page.getByLabel("Venmo username").fill("@E2ETestHandle");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status")).toContainText("Settings saved");
  await expect(page.getByLabel("Venmo username")).toHaveValue("@E2ETestHandle");
  await db.from("settings").update({ value: original?.value ?? "@PorchPickupLaundry" }).eq("key", "payment_venmo");
});

test("Session 4: a signed-in non-admin is sent away from /admin", async ({ page }) => {
  const runner = await seedApprovedRunner("s4-nonadmin");
  await signInAsRunnerViaLink(page, runner.email);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/settings");
  await expect(page).toHaveURL(/\/$/);
});
