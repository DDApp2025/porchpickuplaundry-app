import { expect, test } from "@playwright/test";

// LAUNCH_PLAN item 18: the role is "Linen Concierge"; the visible paths moved from /runner to /concierge.
// Item 19: the app header has a slim bar back to porchpickuplaundry.com for customers.

test("Linen Concierge: old /runner addresses permanently redirect to /concierge", async ({ request }) => {
  for (const [from, to] of [
    ["/runner", "/concierge"],
    ["/runner/login", "/concierge/login"],
    ["/runner/profile/stripe/return", "/concierge/profile/stripe/return"],
    ["/runner-agreement", "/concierge-agreement"],
    ["/admin/runners", "/admin/concierges"],
  ]) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(308);
    expect(new URL(res.headers()["location"], "http://x").pathname, from).toBe(to);
  }
});

test("Linen Concierge: the public pages use the new name in English and Spanish, never Runner", async ({ page }) => {
  for (const path of ["/", "/apply", "/concierge/login", "/concierge-agreement"]) {
    for (const lang of ["en", "es"]) {
      await page.goto(`${path}?lang=${lang}`);
      const text = await page.locator("body").innerText();
      expect(text, `${path} ${lang}`).toContain("Linen Concierge");
      expect(text, `${path} ${lang}`).not.toMatch(/runner|corredor/i);
      await expect(page).toHaveTitle(/^(?!.*Runner).*$/);
    }
  }
});

test("Linen Concierge: customers get a bar back to the main site; the portal sign-in does not", async ({ page }) => {
  await page.goto("/?lang=en");
  const bar = page.getByTestId("customer-site-bar");
  await expect(bar).toContainText("Need laundry picked up?");
  await expect(bar.getByRole("link", { name: /Book a pickup at porchpickuplaundry\.com/ })).toHaveAttribute("href", /porchpickuplaundry\.com/);
  await page.goto("/concierge/login");
  await expect(page.getByTestId("customer-site-bar")).toHaveCount(0);
});
