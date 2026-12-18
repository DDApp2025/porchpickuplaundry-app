import { expect, test, type Page } from "@playwright/test";
import { extractLink, latestEmail, openSignInLink, service, uniqueEmail } from "./helpers";
import { book, bookingFields } from "./payment-helpers";

// Robert, 2026-12-18: the app home page gets "Linen Concierge sign in" and "My order" at the top right, visible on
// phones, in English and Spanish. "My order": enter your email, get a sign-in link, see your orders. The answer
// never reveals whether an email has orders, and links are limited to 3 per email per hour.

const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];

const TEXT = {
  en: { myOrder: "My order", concierge: "Linen Concierge sign in" },
  es: { myOrder: "Mi pedido", concierge: "Iniciar sesión Linen Concierge" },
} as const;

async function signInLinksSince(email: string, since: Date) {
  const { count } = await service()
    .from("email_log")
    .select("id", { count: "exact", head: true })
    .eq("to_email", email)
    .eq("template", "sign-in-link")
    .gte("created_at", since.toISOString());
  return count ?? 0;
}

async function askForLink(page: Page, email: string) {
  await page.goto("/my-orders");
  await page.getByTestId("my-orders-email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByTestId("my-orders-sent")).toHaveText(
    "If we have orders for that email, we sent a sign-in link. It works once and expires in 30 minutes.",
  );
}

for (const size of SIZES) {
  for (const lang of ["en", "es"] as const) {
    test(`Home page links at ${size.name} width (${size.width}px) in ${lang === "en" ? "English" : "Spanish"}: My order and Linen Concierge sign in, top right`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
      const page = await ctx.newPage();
      await page.goto(`/?lang=${lang}`);
      const myOrder = page.getByTestId("site-link-my-order");
      const concierge = page.getByTestId("site-link-concierge");
      await expect(myOrder).toBeVisible();
      await expect(concierge).toBeVisible();
      await expect(myOrder).toHaveText(TEXT[lang].myOrder);
      await expect(concierge).toHaveText(TEXT[lang].concierge);
      await expect(myOrder).toHaveAttribute("href", "/my-orders");
      await expect(concierge).toHaveAttribute("href", "/concierge/login");
      // Top right, inside the screen: both in the header, side by side on one line, fully within the width, and the
      // pair ends at the right edge (on a phone the pair wraps under the wordmark, still right-aligned).
      const a = (await myOrder.boundingBox())!;
      const c = (await concierge.boundingBox())!;
      for (const box of [a, c]) {
        expect(box.y).toBeLessThan(220);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      }
      expect(Math.abs(a.y - c.y)).toBeLessThan(4);
      expect(c.x).toBeGreaterThan(a.x);
      // Desktop: right half of the header (the language switch sits after it). Phone: at the right edge.
      expect(c.x + c.width).toBeGreaterThan(size.width > 800 ? size.width / 2 : size.width - 40);
      await concierge.click();
      await expect(page).toHaveURL(/\/concierge\/login$/);
      await page.goto("/");
      await page.getByTestId("site-link-my-order").click();
      await expect(page).toHaveURL(/\/my-orders$/);
      await expect(page.getByTestId("my-orders-signed-out")).toBeVisible();
      await ctx.close();
    });
  }
}

test("My order: enter your email, get a link, see your orders, open one", async ({ browser, request }) => {
  const email = uniqueEmail("s19-my-order");
  const first = await book(request, bookingFields({ email }));
  const second = await book(request, bookingFields({ email: email.toUpperCase() }));
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const since = new Date(Date.now() - 1000);
  await askForLink(page, email);
  const mail = await latestEmail(email, { template: "sign-in-link", since });
  await openSignInLink(page, extractLink(mail.body_text));
  await expect(page).toHaveURL(/\/my-orders$/);
  await expect(page.getByTestId("my-orders-signed-in-as")).toContainText(email);
  // Both orders (the second booked with the email in capitals), newest first.
  const items = page.getByTestId("my-orders-list").locator("li");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveAttribute("data-testid", `my-order-${second.orderId}`);
  await expect(items.nth(1)).toHaveAttribute("data-testid", `my-order-${first.orderId}`);
  await page.getByTestId(`my-order-${first.orderId}`).getByTestId("my-order-view").click();
  await expect(page).toHaveURL(new RegExp(`/order/${first.orderId}\\?c=[0-9a-f]{32}$`));
  await expect(page.getByTestId("order-public")).toHaveCount(0);
  // Sign out returns to the signed-out form.
  await page.goto("/my-orders");
  await page.getByTestId("my-orders-sign-out").click();
  await page.goto("/my-orders");
  await expect(page.getByTestId("my-orders-signed-out")).toBeVisible();
  await ctx.close();
});

test("My order: an email with no orders gets the same answer and no email; a bad email is refused", async ({ page }) => {
  const email = uniqueEmail("s19-nobody");
  const since = new Date(Date.now() - 1000);
  await askForLink(page, email);
  await page.waitForTimeout(1500);
  expect(await signInLinksSince(email, since)).toBe(0);

  await page.goto("/my-orders");
  // Skip the browser's own email check, so the server's answer is tested.
  await page.getByTestId("my-orders-form").evaluate((el) => el.setAttribute("novalidate", ""));
  await page.getByTestId("my-orders-email").fill("not-an-email");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByTestId("my-orders-error")).toHaveText("Enter a valid email address.");
});

test("My order: at most 3 sign-in links per email per hour, with the same answer every time", async ({ page, request }) => {
  const email = uniqueEmail("s19-throttle");
  await book(request, bookingFields({ email }));
  const since = new Date(Date.now() - 1000);
  for (let i = 0; i < 4; i++) await askForLink(page, email);
  await expect.poll(() => signInLinksSince(email, since)).toBe(3);
  await page.waitForTimeout(1500);
  expect(await signInLinksSince(email, since)).toBe(3);
});

test("My order page in Spanish", async ({ page }) => {
  await page.goto("/my-orders?lang=es");
  await expect(page.getByRole("heading", { name: "Mi pedido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Envíenme un enlace para entrar" })).toBeVisible();
  await expect(page.getByTestId("site-link-concierge")).toHaveText("Iniciar sesión Linen Concierge");
});
