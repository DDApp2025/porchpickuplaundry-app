import { expect, test, type Browser, type APIRequestContext } from "@playwright/test";
import { extractLink, latestEmail, signInAsAdmin, signInAsRunner } from "./helpers";
import { seedApprovedRunner } from "./admin-helpers";
import { paidOrder, tipsOf } from "./tip-helpers";

// The tip box on a delivered order's page (LAUNCH_PLAN.md section 12), at phone and desktop width.
// Robert's report (2026-12-18): the "Add a tip" button from the "your laundry is back" email showed the tip box on
// his iPhone but not on his PC. The PC was signed in as an admin, and the email link carried no tipping code, so the
// page showed the admin view with no box. Now the email link carries the tipping code (works signed out, on any
// device), the box sits right under "Your laundry was delivered" above the receipt buttons, and an admin sees a
// plain note instead of nothing.

test.beforeAll(async () => {
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`s18-launch-${i}`, ["89199"]);
});

const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];

async function deliveredOrderWithEmailLink(browser: Browser, request: APIRequestContext, prefix: string) {
  const booking = await browser.newPage();
  const { runner, b } = await paidOrder(booking, request, prefix);
  await booking.close();
  const concierge = await browser.newPage();
  await signInAsRunner(concierge, runner.email);
  await concierge.getByTestId(`available-order-${b.orderId}`).getByRole("button", { name: "Accept" }).click();
  await concierge.getByLabel("How many bags did you pick up?").fill("2");
  await concierge.getByRole("button", { name: "Mark picked up" }).click();
  await concierge.getByRole("button", { name: "Start washing" }).click();
  await concierge.getByRole("button", { name: "Out for delivery" }).click();
  await concierge.getByRole("button", { name: "Mark delivered" }).click();
  await expect(concierge.getByTestId("order-status")).toContainText(/Delivered|Completed/);
  await concierge.close();
  const mail = await latestEmail(b.fields.email, { template: "customer-order-delivered-invoice" });
  expect(mail.body_text).toContain("Add a tip for your Linen Concierge");
  const tipLink = extractLink(mail.body_text, `/order/${b.orderId}?payment=`);
  expect(tipLink).toMatch(/[?&]k=[0-9a-f]{32}/);
  return { b, tipLink, runner };
}

for (const size of SIZES) {
  test(`Tip box at ${size.name} width (${size.width}px): the email's tip button opens it signed out, under the delivered line, above the receipt buttons`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const { b, tipLink } = await deliveredOrderWithEmailLink(browser, request, `s18-${size.name}`);

    // The customer, signed out, in a fresh browser at this width.
    const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
    const page = await ctx.newPage();
    await page.goto(tipLink);
    const box = page.getByTestId("tip-box");
    await expect(box).toBeVisible();
    await expect(page.getByTestId("receipt-amount")).toHaveText("$35.98");
    // Order on the page: "Your laundry was delivered" line, then the tip box, then Download receipt.
    const back = await page.getByTestId("receipt-back").boundingBox();
    const tipBox = await box.boundingBox();
    const download = await page.getByTestId("receipt-download").boundingBox();
    expect(back && tipBox && download).toBeTruthy();
    expect(tipBox!.y).toBeGreaterThan(back!.y);
    expect(download!.y).toBeGreaterThan(tipBox!.y);
    // Near the top: the box starts within the first two screens.
    expect(tipBox!.y).toBeLessThan(size.height * 2);

    // Tip $5 from the order page.
    await page.getByTestId("tip-choice-500").check();
    await page.getByTestId("tip-continue").click();
    await expect(page.getByTestId("tip-confirm-amount")).toHaveText("$5.00");
    await page.getByTestId("tip-confirm").click();
    await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $5.00. Thank you.");
    const [tip] = await tipsOf(b.orderId);
    expect(tip).toMatchObject({ amount_cents: 500, status: "succeeded", transfer_status: "transferred", transferred_cents: 500 });
    await ctx.close();
  });
}

test("Tip box: signed in as an admin, the customer's tip link shows the tip box (the link decides, not the sign-in), at phone and desktop width", async ({ browser, request }) => {
  test.setTimeout(240_000);
  const { b, tipLink } = await deliveredOrderWithEmailLink(browser, request, "s18-admin");
  for (const size of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
    const page = await ctx.newPage();
    await signInAsAdmin(page);
    await page.goto(tipLink);
    await expect(page.getByTestId("payment-receipt")).toBeVisible();
    await expect(page.getByTestId("tip-box")).toBeVisible();
    await expect(page.getByTestId("tip-staff-note")).toHaveCount(0);
    // Without the code, the admin sees the plain note instead.
    await page.goto(`/order/${b.orderId}`);
    await expect(page.getByTestId("tip-staff-note")).toBeVisible();
    await expect(page.getByTestId("tip-box")).toHaveCount(0);
    await ctx.close();
  }
  // The admin tips $5 through the link.
  const page = await browser.newPage();
  await signInAsAdmin(page);
  await page.goto(tipLink);
  await page.getByTestId("tip-choice-500").check();
  await page.getByTestId("tip-continue").click();
  await page.getByTestId("tip-confirm").click();
  await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $5.00. Thank you.");
  expect((await tipsOf(b.orderId))[0]).toMatchObject({ amount_cents: 500, status: "succeeded", transferred_cents: 500 });
  await page.close();
});

test("Tip box: the Linen Concierge who did the order cannot tip themselves, even with the customer's tip link", async ({ browser, request }) => {
  test.setTimeout(240_000);
  const { b, tipLink, runner } = await deliveredOrderWithEmailLink(browser, request, "s18-self");
  const page = await browser.newPage();
  await signInAsRunner(page, runner.email);
  await page.goto(tipLink);
  await expect(page.getByTestId("tip-own-order-note")).toBeVisible();
  await expect(page.getByTestId("tip-box")).toHaveCount(0);
  // The server refuses too.
  const url = new URL(tipLink);
  const res = await page.request.post(`/order/${b.orderId}/tip/charge`, {
    form: { amount_cents: "500", payment: url.searchParams.get("payment")!, k: url.searchParams.get("k")! },
    headers: { Origin: url.origin },
    maxRedirects: 0,
  });
  expect(res.headers()["location"] ?? "").not.toContain("tip=");
  expect(await tipsOf(b.orderId)).toHaveLength(0);
  await page.close();
});

test("Admin can resend the \"your laundry is back\" email; the new one carries the tipping code", async ({ browser, request }) => {
  test.setTimeout(240_000);
  const { b } = await deliveredOrderWithEmailLink(browser, request, "s18-resend");
  const since = new Date();
  const page = await browser.newPage();
  await signInAsAdmin(page);
  await page.goto(`/admin/orders/${b.orderId}`);
  await page.getByRole("button", { name: 'Resend "your laundry is back" email' }).click();
  await expect(page.getByText("Email sent again to the customer.")).toBeVisible();
  const mail = await latestEmail(b.fields.email, { template: "customer-order-delivered-invoice", since });
  expect(extractLink(mail.body_text, `/order/${b.orderId}?payment=`)).toMatch(/[?&]k=[0-9a-f]{32}/);
  await page.close();
});
