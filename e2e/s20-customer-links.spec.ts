import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { extractLink, latestEmail, service, signInAsAdmin, signInAsRunner } from "./helpers";
import { seedApprovedRunner } from "./admin-helpers";
import { book, bookingFields, MARKETING_ORIGIN, payOnCheckout } from "./payment-helpers";
import { tipsOf } from "./tip-helpers";

// Robert, 2026-12-18: "the "View my order" button on the payment receipt page took me to the admin order page,
// because my Chrome is signed in as admin. ... any link a customer gets (receipt page buttons, every customer email,
// the tracker) must carry the customer's own access and always open the customer's order page, no matter who is
// signed in on the device."
//
// Cause: the button was a bare /order/<id> link. The order page chose its view from the session: Robert's admin
// session got the admin (staff) view of the order. Now every customer link carries the order's customer access
// (c), and a valid c always opens the customer's view: signed out, as an admin, as another Linen Concierge, and as
// the order's own Linen Concierge (who still cannot tip themselves).
//
// Every link below is opened by all four viewers, at phone width; Robert's case and the delivered email link also at
// desktop width.

test.describe.configure({ mode: "serial" });

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const C = /^[0-9a-f]{32}$/;
const NOT_FOUND = "We could not find that page";

type Viewer = { name: string; ctx: BrowserContext; page: Page };
let viewers: Viewer[] = [];
let ownRunner: { id: string; email: string };
let delivered: { orderId: string; email: string; receiptUrl: string };

async function viewer(browser: Browser, name: string, signIn: (page: Page) => Promise<void>): Promise<Viewer> {
  const ctx = await browser.newContext({ viewport: PHONE });
  const page = await ctx.newPage();
  await signIn(page);
  return { name, ctx, page };
}

/** The customer's own view of the order: never an admin or Linen Concierge page, never the staff view. */
async function expectCustomerView(page: Page, orderId: string, who: string) {
  await expect(page, who).toHaveURL(new RegExp(`/order/${orderId}(\\?|#|$)`));
  const path = new URL(page.url()).pathname;
  expect(path.startsWith("/admin"), who).toBe(false);
  expect(path.startsWith("/concierge"), who).toBe(false);
  await expect(page.getByTestId("order-private"), who).toHaveAttribute("data-view", "customer");
  expect(new URL(page.url()).searchParams.get("c"), `${who}: the page keeps the customer's access`).toMatch(C);
}

/** Opens `url` (or clicks through `open`) for each of the four viewers and checks the customer view. */
async function forEachViewer(orderId: string, open: (page: Page) => Promise<void>, size = PHONE) {
  for (const v of viewers) {
    await v.page.setViewportSize(size);
    await open(v.page);
    await expectCustomerView(v.page, orderId, `${v.name} at ${size.width}px`);
  }
}

function path(url: string) {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
}

test("Setup: a paid, delivered order, and four viewers (signed out, admin, another Linen Concierge, the order's own Linen Concierge)", async ({ browser, request }) => {
  test.setTimeout(300_000);
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`s20-launch-${i}`, ["89199"]);
  ownRunner = await seedApprovedRunner("s20-own", ["89101"]);
  const other = await seedApprovedRunner("s20-other", ["89101"]);

  // The customer books and pays signed out; Stripe returns to the receipt page (Robert's case starts here).
  const customer = await browser.newPage();
  const b = await book(request, bookingFields());
  await customer.goto(b.checkoutUrl);
  await payOnCheckout(customer, b.orderId);
  const receiptUrl = customer.url();
  await customer.close();

  const concierge = await browser.newPage();
  await signInAsRunner(concierge, ownRunner.email);
  await concierge.getByTestId(`available-order-${b.orderId}`).getByRole("button", { name: "Accept" }).click();
  await concierge.getByLabel("How many bags did you pick up?").fill("2");
  await concierge.getByRole("button", { name: "Mark picked up" }).click();
  await concierge.getByRole("button", { name: "Start washing" }).click();
  await concierge.getByRole("button", { name: "Out for delivery" }).click();
  await concierge.getByRole("button", { name: "Mark delivered" }).click();
  await expect(concierge.getByTestId("order-status")).toContainText(/Delivered|Completed/);
  await concierge.close();
  delivered = { orderId: b.orderId, email: b.fields.email, receiptUrl };

  viewers = [
    await viewer(browser, "signed out", async () => {}),
    await viewer(browser, "admin", (p) => signInAsAdmin(p)),
    await viewer(browser, "another Linen Concierge", (p) => signInAsRunner(p, other.email)),
    await viewer(browser, "the order's own Linen Concierge", (p) => signInAsRunner(p, ownRunner.email)),
  ];
});

for (const size of [PHONE, DESKTOP]) {
  test(`Robert's case at ${size.width}px: "View my order" on the receipt page Stripe returns to opens the customer's order page for every viewer`, async () => {
    test.setTimeout(180_000);
    await forEachViewer(
      delivered.orderId,
      async (page) => {
        await page.goto(path(delivered.receiptUrl));
        await expect(page.getByTestId("receipt-view-order")).toHaveAttribute("href", new RegExp(`^/order/${delivered.orderId}\\?c=[0-9a-f]{32}$`));
        await page.getByTestId("receipt-view-order").click();
      },
      size,
    );
  });
}

for (const size of [PHONE, DESKTOP]) {
  test(`"Your laundry is back" email at ${size.width}px: the order link and the tip button open the customer's order page for every viewer`, async () => {
    test.setTimeout(180_000);
    const mail = await latestEmail(delivered.email, { template: "customer-order-delivered-invoice" });
    const orderLink = extractLink(mail.body_text, `/order/${delivered.orderId}?c=`);
    const tipLink = extractLink(mail.body_text, `/order/${delivered.orderId}?payment=`);
    await forEachViewer(delivered.orderId, (page) => page.goto(path(orderLink)).then(() => undefined), size);
    await forEachViewer(delivered.orderId, (page) => page.goto(path(tipLink)).then(() => undefined), size);
    // The tip box: every viewer but the order's own Linen Concierge may tip through the customer's link.
    for (const v of viewers) {
      await v.page.goto(path(tipLink));
      if (v.name === "the order's own Linen Concierge") {
        await expect(v.page.getByTestId("tip-own-order-note")).toBeVisible();
        await expect(v.page.getByTestId("tip-box")).toHaveCount(0);
      } else {
        await expect(v.page.getByTestId("tip-continue"), v.name).toBeVisible();
      }
    }
  });
}

const EMAILS: { template: string; label: string }[] = [
  { template: "customer-booking-confirmation", label: "Booking confirmation: \"Check your order status\"" },
  { template: "customer-order-accepted", label: "Pickup accepted: \"View order\"" },
  { template: "customer-order-picked-up", label: "Picked up: order link" },
  { template: "customer-order-out-for-delivery", label: "On its way back: \"View order\"" },
];
for (const e of EMAILS) {
  test(`${e.label} email opens the customer's order page for every viewer`, async () => {
    test.setTimeout(120_000);
    const mail = await latestEmail(delivered.email, { template: e.template });
    const link = extractLink(mail.body_text, `/order/${delivered.orderId}?c=`);
    await forEachViewer(delivered.orderId, (page) => page.goto(path(link)).then(() => undefined));
  });
}

test("Payment receipt email: the receipt link, then \"View my order\", opens the customer's order page for every viewer", async () => {
  test.setTimeout(120_000);
  const mail = await latestEmail(delivered.email, { template: "customer-payment-receipt" });
  const link = extractLink(mail.body_text, `/order/${delivered.orderId}/receipt?payment=`);
  await forEachViewer(delivered.orderId, async (page) => {
    await page.goto(path(link));
    await page.getByTestId("receipt-view-order").click();
  });
});

test("Tracker: on the customer's order page, Download receipt opens the PDF and the tip form keeps the customer's access, for every viewer", async () => {
  test.setTimeout(120_000);
  const mail = await latestEmail(delivered.email, { template: "customer-order-delivered-invoice" });
  const link = extractLink(mail.body_text, `/order/${delivered.orderId}?c=`);
  await forEachViewer(delivered.orderId, (page) => page.goto(path(link)).then(() => undefined));
  for (const v of viewers) {
    await v.page.goto(path(link));
    const pdf = await v.page.getByTestId("receipt-download").getAttribute("href");
    const res = await v.page.request.get(pdf!);
    expect(res.status(), v.name).toBe(200);
    expect(res.headers()["content-type"], v.name).toContain("application/pdf");
    if (v.name !== "the order's own Linen Concierge") {
      await expect(v.page.getByTestId("tip-box").locator('input[name="c"]'), v.name).toHaveValue(C);
    }
  }
});

test("Tip receipt: after tipping through the customer's link signed in as another Linen Concierge, \"View my order\" opens the customer's order page for every viewer", async () => {
  test.setTimeout(180_000);
  const mail = await latestEmail(delivered.email, { template: "customer-order-delivered-invoice" });
  const orderLink = extractLink(mail.body_text, `/order/${delivered.orderId}?c=`);
  // The customer's order link alone (no tipping code) counts as the customer: tip $3 from it.
  const tipper = viewers.find((v) => v.name === "another Linen Concierge")!.page;
  await tipper.goto(path(orderLink));
  await tipper.getByTestId("tip-choice-300").check();
  await tipper.getByTestId("tip-continue").click();
  await expect(tipper.getByTestId("tip-confirm-amount")).toHaveText("$3.00");
  await tipper.getByTestId("tip-confirm").click();
  await expectCustomerView(tipper, delivered.orderId, "tipper, after tipping");
  await expect(tipper.getByTestId("tip-thanks")).toHaveText("You tipped $3.00. Thank you.");
  const [tip] = await tipsOf(delivered.orderId);
  expect(tip).toMatchObject({ amount_cents: 300, status: "succeeded", transferred_cents: 300 });
  const tipMail = await latestEmail(delivered.email, { template: "customer-tip-receipt" });
  const link = extractLink(tipMail.body_text, `/order/${delivered.orderId}/receipt?tip=`);
  await forEachViewer(delivered.orderId, async (page) => {
    await page.goto(path(link));
    await page.getByTestId("receipt-view-order").click();
  });
});

test("Leaving Stripe Checkout: \"View my order\" and \"Pay and confirm\" on the not-confirmed page keep the customer's access; the API's statusUrl opens the customer's page", async ({ request, browser }) => {
  test.setTimeout(180_000);
  const res = await request.post("/api/bookings", { data: bookingFields(), headers: { Origin: MARKETING_ORIGIN, Accept: "application/json" } });
  expect(res.status()).toBe(201);
  const { orderId, statusUrl, checkoutUrl } = await res.json();
  expect(new URL(statusUrl).searchParams.get("c")).toMatch(C);
  await forEachViewer(orderId, (page) => page.goto(path(statusUrl)).then(() => undefined));
  // The order page's Pay button keeps the access too.
  const signedOut = viewers[0].page;
  await expect(signedOut.getByTestId("pay-button").first()).toHaveAttribute("href", new RegExp(`/order/${orderId}/pay\\?c=[0-9a-f]{32}$`));

  const page = await browser.newPage();
  await page.goto(checkoutUrl);
  await page.getByRole("link", { name: "Cancel and go back" }).click();
  await expect(page).toHaveURL(new RegExp(`/order/${orderId}/checkout-canceled\\?c=[0-9a-f]{32}$`));
  const retry = await page.getByTestId("checkout-retry").getAttribute("href");
  expect(retry).toMatch(new RegExp(`/order/${orderId}/pay\\?c=[0-9a-f]{32}$`));
  // Once the booking is no longer waiting for its payment (here: the unpaid booking was canceled), the page offers
  // "View my order" instead, with the access.
  await service().from("orders").update({ status: "canceled" }).eq("id", orderId);
  await page.reload();
  const view = await page.getByRole("link", { name: "View my order" }).getAttribute("href");
  expect(view).toMatch(new RegExp(`^/order/${orderId}\\?c=[0-9a-f]{32}$`));
  await page.close();
  await forEachViewer(orderId, (p) => p.goto(view!).then(() => undefined));
});

test("Canceled email: canceling through the customer's link while signed in as an admin cancels as the customer; the email's link opens the customer's page for every viewer", async ({ request, browser }) => {
  test.setTimeout(180_000);
  const b = await book(request, bookingFields());
  const payer = await browser.newPage();
  await payer.goto(b.checkoutUrl);
  await payOnCheckout(payer, b.orderId);
  await payer.close();
  const confirmation = await latestEmail(b.fields.email, { template: "customer-booking-confirmation" });
  const link = extractLink(confirmation.body_text, `/order/${b.orderId}?c=`);
  const admin = viewers.find((v) => v.name === "admin")!.page;
  await admin.goto(path(link));
  await admin.getByRole("button", { name: "Cancel pickup" }).click();
  await expect(admin.getByText("Your order is canceled.")).toBeVisible();
  await expectCustomerView(admin, b.orderId, "admin after canceling by the customer's link");
  const { data } = await service().from("orders").select("status").eq("id", b.orderId).single();
  expect(data?.status).toBe("canceled");
  const canceled = await latestEmail(b.fields.email, { template: "customer-order-canceled" });
  const canceledLink = extractLink(canceled.body_text, `/order/${b.orderId}?c=`);
  await forEachViewer(b.orderId, (page) => page.goto(path(canceledLink)).then(() => undefined));
});

test("My orders: the signed-in customer's order links carry their access", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  const since = new Date(Date.now() - 1000);
  await page.goto("/my-orders");
  await page.getByTestId("my-orders-email").fill(delivered.email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  const mail = await latestEmail(delivered.email, { template: "sign-in-link", since });
  const u = new URL(extractLink(mail.body_text));
  await page.goto(u.pathname + u.search);
  await page.getByRole("button", { name: "Continue" }).click();
  const href = await page.getByTestId(`my-order-${delivered.orderId}`).getByTestId("my-order-view").getAttribute("href");
  expect(href).toMatch(new RegExp(`^/order/${delivered.orderId}\\?c=[0-9a-f]{32}$`));
  await page.close();
  await forEachViewer(delivered.orderId, (p) => p.goto(href!).then(() => undefined));
});

test("Limits: one order's access opens no other order, no admin page and no Linen Concierge page; a wrong code opens nothing; admins still see their view without it", async ({ request, browser }) => {
  test.setTimeout(180_000);
  const mail = await latestEmail(delivered.email, { template: "customer-order-delivered-invoice" });
  const c = new URL(extractLink(mail.body_text, `/order/${delivered.orderId}?c=`)).searchParams.get("c")!;
  const other = await book(request, bookingFields());
  const [signedOut, admin, otherConcierge] = viewers.map((v) => v.page);

  // Order A's access on order B: B stays private.
  await signedOut.goto(`/order/${other.orderId}?c=${c}`);
  await expect(signedOut.getByTestId("order-public")).toBeVisible();
  await expect(signedOut.getByTestId("order-private")).toHaveCount(0);
  await otherConcierge.goto(`/order/${other.orderId}?c=${c}`);
  await expect(otherConcierge.getByTestId("order-public")).toBeVisible();
  // A wrong or altered code opens nothing.
  const altered = (c[0] === "a" ? "b" : "a") + c.slice(1);
  await signedOut.goto(`/order/${delivered.orderId}?c=${altered}`);
  await expect(signedOut.getByTestId("order-public")).toBeVisible();
  await signedOut.goto(`/order/${delivered.orderId}?c=nonsense`);
  await expect(signedOut.getByTestId("order-public")).toBeVisible();
  // Receipts too: order A's access shows no receipt of order B.
  const page = await browser.newPage();
  await page.goto(other.checkoutUrl);
  await payOnCheckout(page, other.orderId);
  await page.close();
  await signedOut.goto(`/order/${other.orderId}/receipt?c=${c}`);
  await expect(signedOut.getByTestId("receipt-denied")).toBeVisible();

  // No admin page and no Linen Concierge page.
  await signedOut.goto(`/admin/orders/${delivered.orderId}?c=${c}`);
  await expect(signedOut).toHaveURL(/\/admin\/login$/);
  await signedOut.goto(`/concierge/order/${delivered.orderId}?c=${c}`);
  await expect(signedOut).toHaveURL(/\/concierge\/login$/);
  // Another Linen Concierge gets "not found" (the page streams, so the status code is 200; the content is what counts).
  await otherConcierge.goto(`/concierge/order/${delivered.orderId}?c=${c}`);
  await expect(otherConcierge.getByRole("heading", { level: 1 })).toHaveText(NOT_FOUND);
  await expect(otherConcierge.getByTestId("order-status")).toHaveCount(0);

  // An admin without the customer's link still gets the admin view, and the admin order page still works.
  await admin.goto(`/order/${delivered.orderId}`);
  await expect(admin.getByTestId("order-private")).toHaveAttribute("data-view", "staff");
  await admin.goto(`/admin/orders/${delivered.orderId}`);
  await expect(admin).toHaveURL(new RegExp(`/admin/orders/${delivered.orderId}$`));
  // The admin order page never shows the customer's access.
  expect(await admin.content()).not.toContain(c);
});

test.afterAll(async () => {
  for (const v of viewers) await v.ctx.close();
});
