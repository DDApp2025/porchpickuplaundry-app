import { expect, test } from "@playwright/test";

for (const [path, heading] of [
  ["/terms", /terms/i],
  ["/privacy", /privacy/i],
  ["/concierge-agreement", /contractor/i],
  ["/liability", /liability/i],
] as const) {
  test(`Session 6: ${path} renders with the pending legal review banner`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText("Draft terms, pending legal review. Not yet in force.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    await expect(page.getByText("REQUIRES ATTORNEY REVIEW")).toHaveCount(0);
  });
}

test("Session 6: unknown pages show the branded 404", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("Porch Pickup Laundry").first()).toBeVisible();
});

test("Session 6: application form explains problems in plain words", async ({ page }) => {
  await page.goto("/apply?full=1");
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByText("Please enter your full name.")).toBeVisible();
  await expect(page.getByText("Choose how far you will travel for a pickup.")).toBeVisible();
});
