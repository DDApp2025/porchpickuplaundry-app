import { expect, test } from "@playwright/test";
import { latestEmail, service, signInAsAdmin, signInAsRunner, stripeReadyColumns, submitRunnerApplication, uniqueEmail } from "./helpers";
import { payOnCheckout, paymentsOf } from "./payment-helpers";

// Launch plan Part A: Linen Concierge home page, reply-to contact, admin alerts, rush, specialty items, scheduled jobs.

const CRON_SECRET = "e2e-cron-secret";

function tomorrow() {
  return new Date(Date.now() + 36 * 3600_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

/** A Las Vegas date `days` from today (Rush must be booked by 8 PM the evening before, so tests book 3 days out). */
function vegasDays(days: number) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

async function adminEmails(): Promise<string[]> {
  const { data } = await service().from("settings").select("value").eq("key", "admin_emails").single();
  return (data?.value as string[]) ?? [];
}

async function emailsFor(filter: { template: string; relatedOrderId?: string; relatedRunnerId?: string }, tries = 30) {
  let q = service().from("email_log").select("to_email, subject, body_text").eq("template", filter.template);
  if (filter.relatedOrderId) q = q.eq("related_order_id", filter.relatedOrderId);
  if (filter.relatedRunnerId) q = q.eq("related_runner_id", filter.relatedRunnerId);
  for (let i = 0; i < tries; i++) {
    const { data } = await q;
    if (data?.length) return data;
    await new Promise((r) => setTimeout(r, 500));
  }
  return [];
}

test("Launch: home page advertises to Linen Concierges with numbers from settings", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Get paid to do laundry from home.");
  await expect(page.getByTestId("runner-hero").getByText("BECOME A LINEN CONCIERGE")).toBeVisible();
  // Default settings: $17.99 per bag, 2 bag minimum, 10 percent platform fee: 90 percent of $35.98 is $32.38
  // ($16.19 per bag), and Rush pays double.
  await expect(page.getByTestId("runner-stat")).toHaveText(["$32.38", "90%", "$0"]);
  await expect(page.getByText("Your pay on a standard 2-bag order ($16.19 per bag)").last()).toBeVisible();
  await expect(page.getByText("You keep 90% of every order.")).toBeVisible();
  await expect(page.getByText("Rush orders pay double.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Apply now" })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Apply now" }).first()).toHaveAttribute("href", "/apply");
  // Both the line under the hero and the header link (top right) go to the Linen Concierge sign-in page.
  await expect(page.getByRole("main").getByRole("link", { name: "Linen Concierge sign in" })).toHaveAttribute("href", "/concierge/login");
  await expect(page.getByTestId("site-link-concierge")).toHaveAttribute("href", "/concierge/login");
  await expect(page.getByText("Earn more on bigger orders.")).toBeVisible();
  await expect(page.getByText("You use your own fragrance-free detergent and supplies.")).toBeVisible();
  await expect(page.getByText("Looking to book a pickup? Go to")).toBeVisible();
  await expect(page.getByRole("link", { name: "porchpickuplaundry.com", exact: true })).toBeVisible();
  await expect(page.getByText(/Schedule a pickup/i)).toHaveCount(0);
  await expect(page.getByText(/Admin sign in/i)).toHaveCount(0);

  await page.goto("/apply");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Get paid to do laundry from home.");
  await expect(page.getByTestId("runner-stat")).toHaveText(["$32.38", "90%", "$0"]);
  await expect(page.getByRole("heading", { name: "Your application" })).toBeVisible();
});

test("Launch: a Linen Concierge application emails every admin", async ({ page }) => {
  const email = uniqueEmail("s8-applicant");
  await submitRunnerApplication(page, { name: "Avery Applicant", email });
  const { data: runner } = await service().from("runners").select("id").eq("email", email).single();
  const sent = await emailsFor({ template: "admin-new-application", relatedRunnerId: runner!.id });
  expect(sent.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
  expect(sent[0].body_text).toContain("Avery Applicant");
  expect(sent[0].body_text).toContain(`/admin/applications/${runner!.id}`);
  // Every email logs the public contact address as reply-to in local mode; the applicant's email says nothing about texting.
  const received = await latestEmail(email, { template: "application-received" });
  expect(received.body_text.toLowerCase()).not.toContain("text us");
});

test("Launch: a Rush booking is priced at double the regular price, charged in full at booking, and emails every admin", async ({ page, request }) => {
  const email = uniqueEmail("s8-rush");
  const res = await request.post("/api/bookings", {
    multipart: {
      name: "Rory Rush",
      phone: "(702) 555-0142",
      email,
      street: "200 Fremont St",
      city: "Las Vegas",
      state: "NV",
      zip: "89101",
      pickup_date: vegasDays(3),
      window: "AM (8am to 12pm)",
      bags: "2 bags",
      rush: "yes",
      _gotcha: "",
    },
    headers: { Accept: "application/json" },
  });
  expect(res.status()).toBe(201);
  const { orderId, checkoutUrl } = await res.json();
  const { data: order } = await service().from("orders").select("rush, rush_fee_cents, total_cents, platform_fee_cents, runner_payout_cents").eq("id", orderId).single();
  // 2 bags x $17.99 = $35.98, Rush doubles it: total $71.96,
  // Linen Concierge 90 percent = 7196 - round(719.6) = 6476. Platform keeps $7.20.
  expect(order).toMatchObject({ rush: true, rush_fee_cents: 3598, total_cents: 7196, platform_fee_cents: 720, runner_payout_cents: 6476 });
  // No admin alert or confirmation until the card payment goes through.
  expect(await emailsFor({ template: "admin-new-booking", relatedOrderId: orderId }, 2)).toHaveLength(0);
  await page.goto(checkoutUrl);
  await expect(page.getByTestId("mock-checkout-amount")).toHaveText("$71.96");
  await payOnCheckout(page, orderId);
  expect((await paymentsOf(orderId))[0]).toMatchObject({ kind: "booking", amount_cents: 7196, status: "succeeded" });

  const alerts = await emailsFor({ template: "admin-new-booking", relatedOrderId: orderId });
  expect(alerts.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
  expect(alerts[0].subject).toContain("Rush");

  const confirmation = await latestEmail(email, { template: "customer-booking-confirmation" });
  expect(confirmation.body_text).toContain("Rush service");
  expect(confirmation.body_text).toContain("$71.96");
  expect(confirmation.body_text).toContain("Yes (+100 percent)");
  expect(confirmation.body_text).toContain("info@nraai.com");
  expect(confirmation.body_text.toLowerCase()).not.toContain("text us");
});

test("Launch: Linen Concierge sees Rush before accepting and adds specialty items at pickup", async ({ page }) => {
  // Sign-in, accept, pickup and the Pay link in one test: over a minute in a full run on the dev server.
  test.setTimeout(180_000);
  const db = service();
  const runnerEmail = uniqueEmail("s8-runner");
  await db.from("runners").insert({
    name: "Rene Linen Concierge",
    email: runnerEmail,
    phone: "7025550111",
    status: "approved",
    approved_at: new Date().toISOString(),
    service_zips: ["89101"],
    ...stripeReadyColumns(),
  });
  const customerEmail = uniqueEmail("s8-customer");
  const { data: order, error } = await db
    .from("orders")
    .insert({
      name: "Sky Specialty",
      phone: "7025550122",
      email: customerEmail,
      street: "200 Fremont St",
      city: "Las Vegas",
      state: "NV",
      zip: "89101",
      pickup_date: tomorrow(),
      window: "am",
      estimated_bags: 2,
      status: "pending",
      per_bag_cents: 1799,
      rush_pct: 100,
      platform_fee_pct: 10,
      rush: true,
      rush_fee_cents: 3598,
      total_cents: 7196,
      platform_fee_cents: 720,
      runner_payout_cents: 6476,
      source: "e2e",
    })
    .select("id")
    .single();
  expect(error).toBeNull();
  const orderId = order!.id;

  await signInAsRunner(page, runnerEmail);
  const card = page.getByTestId(`available-order-${orderId}`);
  await expect(card.getByTestId("rush-badge")).toHaveText("RUSH");
  await expect(card.getByTestId("rush-deadline")).toContainText("RUSH: return by 8 PM on");
  await expect(card).toContainText("$64.76");
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(new RegExp(`/concierge/order/${orderId}`));
  await expect(page.getByTestId("rush-badge")).toBeVisible();
  await expect(page.getByTestId("rush-deadline")).toContainText("RUSH: return by 8 PM on");

  // (An order inserted without a card payment, as booked before upfront payments: the Pay link flow.)
  // 3 bags ($53.97) + 1 comforter ($30) + 2 dog beds ($40) = $123.97, Rush doubles it: $123.97 more,
  // total $247.94. Linen Concierge 90 percent: 24794 - round(24794 x 0.10 = 2479.4) = 22315 cents.
  await page.getByLabel("How many bags did you pick up?").fill("3");
  await page.getByLabel("Number of comforters").fill("1");
  await page.getByLabel("Number of dog beds").fill("2");
  await page.getByRole("button", { name: "Mark picked up" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Picked up");
  await expect(page.getByTestId("order-earns")).toHaveText("$223.15");
  await expect(page.getByText("1 Comforter at $30.00")).toBeVisible();
  await expect(page.getByText("2 Dog beds at $20.00")).toBeVisible();

  const { data: saved } = await db.from("orders").select("specialty_cents, rush_fee_cents, total_cents, runner_payout_cents, specialty_items").eq("id", orderId).single();
  expect(saved).toMatchObject({ specialty_cents: 7000, rush_fee_cents: 12397, total_cents: 24794, runner_payout_cents: 22315 });
  expect(saved?.specialty_items).toEqual([
    { kind: "comforter", label: "Comforter", count: 1, unit_cents: 3000 },
    { kind: "dog_bed", label: "Dog bed", count: 2, unit_cents: 2000 },
  ]);
  const { data: invoice } = await db.from("invoices").select("amount_cents").eq("order_id", orderId).single();
  expect(invoice?.amount_cents).toBe(24794);

  const mail = await latestEmail(customerEmail, { template: "customer-order-picked-up" });
  expect(mail.body_text).toContain("1 Comforter at $30.00");
  expect(mail.body_text).toContain("2 Dog beds at $20.00");
  expect(mail.body_text).toContain("Rush service (+100 percent)");
  expect(mail.body_text).toContain("$247.94");
  expect(mail.body_text).toContain(`/order/${orderId}/pay`);
});

test("Launch: admin sets specialty item prices on the settings page", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/settings");
  await expect(page.getByLabel("Comforter")).toHaveValue("30.00");
  await expect(page.getByLabel("Dog bed")).toHaveValue("20.00");
  await expect(page.getByLabel("Large blanket")).toHaveValue("15.00");
  await page.getByLabel("Large blanket").fill("17.50");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Settings saved" })).toBeVisible();
  const { data } = await service().from("settings").select("value").eq("key", "large_blanket_cents").single();
  expect(data?.value).toBe(1750);
  // Put the default back for the other tests.
  await page.getByLabel("Large blanket").fill("15.00");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Settings saved" })).toBeVisible();
});

test("Launch: scheduled jobs need the cron secret; unaccepted orders alert admins once", async ({ request }) => {
  expect((await request.get("/api/cron/keepalive")).status()).toBe(401);
  expect((await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: "Bearer wrong" } })).status()).toBe(401);
  const keep = await request.get("/api/cron/keepalive", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  expect(keep.status()).toBe(200);
  expect((await keep.json()).ok).toBe(true);

  const db = service();
  const { data: order } = await db
    .from("orders")
    .insert({
      name: "Uma Unaccepted",
      phone: "7025550133",
      street: "1 Lonely Ln",
      city: "Las Vegas",
      state: "NV",
      zip: "89101",
      pickup_date: tomorrow(),
      window: "pm",
      estimated_bags: 2,
      status: "pending",
      total_cents: 3598,
      platform_fee_cents: 360,
      runner_payout_cents: 3238,
      source: "e2e",
    })
    .select("id, pending_since")
    .single();
  // The trigger stamps pending_since when an order becomes pending.
  expect(order?.pending_since).toBeTruthy();
  // Not accepted for more than 12 hours: the admins are emailed (src/lib/unaccepted.ts). Pickup is 2 days away, so
  // the 6 PM evening-before rule has not come due and the 12 hour rule alone decides.
  await db.from("orders").update({ pending_since: new Date(Date.now() - 13 * 3600_000).toISOString(), pickup_date: vegasDays(2) }).eq("id", order!.id);

  const run = await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  expect(run.status()).toBe(200);
  const alerts = await emailsFor({ template: "admin-order-unaccepted", relatedOrderId: order!.id });
  expect(alerts.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());

  // A second run does not email again for the same order.
  await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", order!.id).eq("template", "admin-order-unaccepted");
  expect(count).toBe(alerts.length);
});

test("Rush: the API refuses Rush with the afternoon window or after the cutoff", async ({ request }) => {
  const book = (fields: Record<string, string>) =>
    request.post("/api/bookings", {
      multipart: {
        name: "Rae Refused", phone: "(702) 555-0143", email: uniqueEmail("s8-rush-refused"), street: "1 Main St", city: "Las Vegas",
        state: "NV", zip: "89101", bags: "2 bags", rush: "yes", _gotcha: "", ...fields,
      },
      headers: { Accept: "application/json" },
    });
  const pm = await book({ pickup_date: vegasDays(3), window: "PM (12pm to 8pm)" });
  expect(pm.status()).toBe(422);
  expect((await pm.json()).errors).toContainEqual({ field: "rush", message: "Rush is available for morning pickups." });
  const today = await book({ pickup_date: vegasDays(0), window: "AM (8am to 12pm)" });
  expect(today.status()).toBe(422);
  expect((await today.json()).errors).toContainEqual({ field: "rush", message: "Rush must be booked by 8 PM the evening before pickup." });
  // Without Rush the same afternoon booking is fine.
  const plain = await book({ pickup_date: vegasDays(3), window: "PM (12pm to 8pm)", rush: "" });
  expect(plain.status()).toBe(201);
});

test("Rush: a Rush order not delivered by 8 PM shows late and alerts admins once", async ({ page, request }) => {
  const db = service();
  const customerEmail = uniqueEmail("s8-rush-late");
  const { data: order } = await db
    .from("orders")
    .insert({
      name: "Lee Late", phone: "7025550144", email: customerEmail, street: "2 Late Ln", city: "Las Vegas", state: "NV", zip: "89101",
      pickup_date: vegasDays(-1), window: "am", estimated_bags: 2, status: "washing", per_bag_cents: 1799,
      rush: true, rush_pct: 100, platform_fee_pct: 10, rush_fee_cents: 3598, total_cents: 7196, platform_fee_cents: 720, runner_payout_cents: 6476, source: "e2e",
    })
    .select("id")
    .single();
  const orderId = order!.id;

  const run = await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  expect(run.status()).toBe(200);
  const alerts = await emailsFor({ template: "admin-rush-late", relatedOrderId: orderId });
  expect(alerts.map((m) => m.to_email).sort()).toEqual((await adminEmails()).sort());
  expect(alerts[0].subject).toContain("not delivered by 8 PM");
  await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("related_order_id", orderId).eq("template", "admin-rush-late");
  expect(count).toBe(alerts.length);

  await signInAsAdmin(page);
  await page.goto(`/admin/orders?q=${encodeURIComponent(customerEmail)}`);
  await expect(page.getByTestId("rush-late")).toHaveText("Late: not delivered by 8 PM");
});
