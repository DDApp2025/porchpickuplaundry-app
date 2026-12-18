import { expect, test, type Page } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, openSignInLink, service, signInAsAdmin, signInAsRunner, uniqueEmail } from "./helpers";
import { payOnCheckout } from "./payment-helpers";

// Every test here opens many pages, several of them routes no earlier test opened. The dev server compiles a route
// on its first visit (20 to 40 seconds apiece on this machine, more when memory is short), so these tests need
// more than the default 90 seconds (as s7 does).
test.describe.configure({ timeout: 240_000 });

// LAUNCH_PLAN.md item 13: English and Spanish with a switch in the top bar.

const EN_HEADLINE = "Get paid to do laundry from home.";
const ES_HEADLINE = "Gane dinero lavando ropa desde su casa.";

/** Fails if the page shows a missing translation marker or an unfilled {placeholder}. */
async function expectFullyTranslated(page: Page, label: string) {
  const text = await page.locator("body").innerText();
  expect(text, `${label}: missing translation`).not.toContain("[missing:");
  expect(text.match(/\{[a-zA-Z]+\}/g), `${label}: unfilled placeholder`).toBeNull();
}

function inDays(days: number) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

test("Languages: the switch changes the page and the choice is remembered", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN_HEADLINE);
  const sw = page.getByTestId("language-switch");
  await expect(sw.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");

  await sw.getByRole("button", { name: "Español" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ES_HEADLINE);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByTestId("runner-stat")).toHaveText(["$60.18", "86%", "$0"]);

  // Remembered after a reload and on other pages.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ES_HEADLINE);
  await page.goto("/apply");
  await expect(page.getByRole("heading", { name: "Su solicitud" })).toBeVisible();

  await page.getByTestId("language-switch").getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Your application" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN_HEADLINE);
});

test.describe("Languages: a Spanish browser", () => {
  test.use({ locale: "es-US" });
  test("starts in Spanish on the first visit", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(ES_HEADLINE);
    await expect(page.getByTestId("language-switch").getByRole("button", { name: "Español" })).toHaveAttribute("aria-pressed", "true");
  });
});

test("Languages: a link with ?lang=es (from porchpickuplaundry.com) opens in Spanish", async ({ page, context }) => {
  await page.goto("/apply?lang=es");
  await expect(page.getByRole("heading", { name: "Su solicitud" })).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "lang")?.value).toBe("es");
});

test("Languages: no public page shows a missing translation, in either language", async ({ page, context, baseURL }) => {
  const pages = ["/", "/apply", "/apply/thanks", "/concierge/login", "/terms", "/privacy", "/concierge-agreement", "/liability", "/no-such-page"];
  for (const lang of ["en", "es"]) {
    await context.addCookies([{ name: "lang", value: lang, url: baseURL! }]);
    for (const path of pages) {
      await page.goto(path);
      await expectFullyTranslated(page, `${lang} ${path}`);
    }
  }
  // Spanish legal pages say the English version governs.
  await page.goto("/terms");
  await expect(page.getByTestId("legal-governing-note")).toBeVisible();
});

test("Languages: the Linen Concierge portal in Spanish, and the choice is saved on the Linen Concierge", async ({ page }) => {
  const runner = await seedApprovedRunner("s9-runner");
  await signInAsRunner(page, runner.email);
  await page.getByTestId("language-switch").getByRole("button", { name: "Español" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  for (const path of ["/concierge", "/concierge/my-orders", "/concierge/earnings", "/concierge/profile"]) {
    await page.goto(path);
    await expectFullyTranslated(page, `es ${path}`);
  }
  await expect
    .poll(async () => (await service().from("runners").select("language").eq("id", runner.id).single()).data?.language)
    .toBe("es");
});

test("Languages: a Spanish booking gets Spanish messages, emails and order page", async ({ page, request }) => {
  const base = {
    name: "Sofía Spanish", phone: "(702) 555-0155", street: "500 Fremont St", city: "Las Vegas", state: "NV", zip: "89101",
    pickup_date: inDays(3), window: "AM (8am to 12pm)", bags: "2 bags", language: "es", _gotcha: "",
  };
  const bad = await request.post("/api/bookings", { multipart: { ...base, phone: "12" }, headers: { Accept: "application/json" } });
  expect(bad.status()).toBe(422);
  expect((await bad.json()).errors).toContainEqual({ field: "phone", message: "Por favor escriba un número de teléfono válido de 10 dígitos." });

  const email = uniqueEmail("s9-es-customer");
  const res = await request.post("/api/bookings", { multipart: { ...base, email }, headers: { Accept: "application/json" } });
  expect(res.status()).toBe(201);
  const { orderId, statusUrl, checkoutUrl } = await res.json();
  expect(statusUrl).toContain("?lang=es");
  const { data: order } = await service().from("orders").select("language").eq("id", orderId).single();
  expect(order?.language).toBe("es");

  // Pay the 2-bag minimum: the receipt page Stripe returns to is in Spanish, then the emails go out.
  await page.goto(checkoutUrl);
  await payOnCheckout(page, orderId);
  await expect(page.getByTestId("receipt-heading")).toHaveText("Pago recibido");
  await expectFullyTranslated(page, "es receipt page");

  const mail = await latestEmail(email, { template: "customer-booking-confirmation" });
  expect(mail.subject).toContain("Recibimos su solicitud");
  await openSignInLink(page, extractLink(mail.body_text));
  await page.goto(`/order/${orderId}?lang=es`);
  await expect(page.getByTestId("order-private")).toBeVisible();
  await expectFullyTranslated(page, "es customer order page");
});

test("Languages: the admin dashboard stays in English", async ({ page, context, baseURL }) => {
  await signInAsAdmin(page);
  // Even with Spanish chosen, /admin renders in English.
  await context.addCookies([{ name: "lang", value: "es", url: baseURL! }]);
  await page.goto("/admin/orders");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("language-switch")).toHaveCount(0);
});
