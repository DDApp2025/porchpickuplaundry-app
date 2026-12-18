import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { latestEmail, service, signInAsRunner, stripeReadyColumns, uniqueEmail } from "./helpers";

test("Session 3: Linen Concierge accepts an order, works it to delivered, and sees their share in earnings (an order booked at the old 14 percent fee keeps it)", async ({ page }) => {
  const db = service();
  const runnerEmail = uniqueEmail("s3-runner");
  const { data: runner, error: runnerError } = await db
    .from("runners")
    .insert({
      name: "Riley Linen Concierge",
      email: runnerEmail,
      phone: "7025550111",
      status: "approved",
      approved_at: new Date().toISOString(),
      service_zips: ["89101"],
      ...stripeReadyColumns(),
    })
    .select("id")
    .single();
  expect(runnerError).toBeNull();

  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const customerEmail = uniqueEmail("s3-customer");
  const { data: order, error: orderError } = await db
    .from("orders")
    .insert({
      name: "Casey Customer",
      phone: "7025550122",
      email: customerEmail,
      street: "200 Fremont St",
      city: "Las Vegas",
      state: "NV",
      zip: "89101",
      pickup_date: tomorrow,
      window: "am",
      estimated_bags: 2,
      status: "pending",
      // Booked before the new pricing: $35 per bag and a 14 percent platform fee, which the order keeps at pickup.
      per_bag_cents: 3500,
      platform_fee_pct: 14,
      rush_pct: 25,
      total_cents: 7000,
      platform_fee_cents: 980,
      runner_payout_cents: 6020,
      source: "e2e",
    })
    .select("id")
    .single();
  expect(orderError).toBeNull();
  const orderId = order!.id;

  await signInAsRunner(page, runnerEmail);

  // Available orders: shows area and pay, not the customer's name or street.
  const card = page.getByTestId(`available-order-${orderId}`);
  await expect(card).toBeVisible();
  await expect(card).toContainText("$60.20");
  await expect(card).not.toContainText("Casey");

  // The background refresh reaches its route (it broke once when the route kept an old path) and shows no error.
  const refreshed = page.waitForResponse((r) => r.url().endsWith("/api/concierge/available"));
  await page.getByRole("button", { name: "Refresh now" }).click();
  expect((await refreshed).status()).toBe(200);
  await expect(page.getByText("We could not refresh the list")).toHaveCount(0);
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("Fremont");

  await card.getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(new RegExp(`/concierge/order/${orderId}`));
  await expect(page.getByTestId("order-status")).toContainText("Accepted");
  await expect(page.getByText("200 Fremont St")).toBeVisible();
  // The history shows "Accepted" without the old "Accepted by Runner" note (item 18).
  await expect(page.locator("main")).not.toContainText("Runner");

  await page.goto("/concierge");
  await expect(page.getByTestId(`available-order-${orderId}`)).toHaveCount(0);
  await page.goto("/concierge/my-orders");
  await expect(page.getByTestId(`my-order-${orderId}`)).toBeVisible();

  await page.getByTestId(`my-order-${orderId}`).click();
  await page.getByLabel("How many bags did you pick up?").fill("3");
  await page.getByRole("button", { name: "Mark picked up" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Picked up");
  await expect(page.getByTestId("order-earns")).toHaveText("$90.30");
  await expect(page.locator("main")).not.toContainText("Runner");
  await expect(page.locator("main")).not.toContainText("bag count adjusted");

  // Pickup confirms the bag count: the invoice for the final total exists now, with a Stripe Checkout session,
  // and the customer is emailed the Pay link.
  const { data: pickupInvoice } = await db.from("invoices").select("amount_cents, status, stripe_checkout_session_id").eq("order_id", orderId).single();
  expect(pickupInvoice).toMatchObject({ amount_cents: 10500, status: "unpaid" });
  expect(pickupInvoice?.stripe_checkout_session_id).toMatch(/^cs_mock_/);
  const pickedUpMail = await latestEmail(customerEmail, { template: "customer-order-picked-up" });
  expect(pickedUpMail.body_text).toContain(`/order/${orderId}/pay`);
  expect(pickedUpMail.body_text).toContain("$105.00");

  await page.getByRole("button", { name: "Start washing" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Washing");
  await page.getByRole("button", { name: "Out for delivery" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Out for delivery");
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByTestId("order-status")).toContainText("Delivered");

  // 3 bags x $35 = $105.00 at the order's own prices; Linen Concierge share 86 percent (booked at 14) = $90.30, not today's 90.
  await page.goto("/concierge/earnings");
  await expect(page.getByTestId("earnings-this-week")).toHaveText("$90.30");
  await expect(page.getByTestId("earnings-lifetime")).toHaveText("$90.30");

  const { data: finalOrder } = await db.from("orders").select("status, total_cents, runner_payout_cents, runner_id").eq("id", orderId).single();
  expect(finalOrder).toMatchObject({ status: "delivered", total_cents: 10500, runner_payout_cents: 9030, runner_id: runner!.id });
  const { data: invoice } = await db.from("invoices").select("amount_cents, status").eq("order_id", orderId).single();
  expect(invoice).toMatchObject({ amount_cents: 10500, status: "unpaid" });
  // Not paid yet, so nothing is transferred to the Linen Concierge.
  const { count: transfers } = await db.from("transfers").select("id", { count: "exact", head: true }).eq("order_id", orderId).eq("status", "transferred");
  expect(transfers).toBe(0);
});

test("Session 3 (Stripe): a Linen Concierge who has not finished Stripe setup cannot accept orders", async ({ page }) => {
  const db = service();
  const runnerEmail = uniqueEmail("s3-nostripe");
  await db.from("runners").insert({
    name: "Nora NoStripe",
    email: runnerEmail,
    phone: "7025550155",
    status: "approved",
    approved_at: new Date().toISOString(),
    // Already saw the "Get ready to earn" screen, so the portal opens on the open-orders list.
    get_ready_seen_at: new Date().toISOString(),
    service_zips: ["89101"],
  });
  const { data: order } = await db
    .from("orders")
    .insert({
      name: "Stripe Gate", phone: "7025550166", street: "1 Gate St", city: "Las Vegas", zip: "89101",
      pickup_date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), window: "am", estimated_bags: 2,
      status: "pending", total_cents: 7000, platform_fee_cents: 980, runner_payout_cents: 6020, source: "e2e",
    })
    .select("id")
    .single();

  await signInAsRunner(page, runnerEmail);
  await expect(page.getByTestId("stripe-setup-needed")).toBeVisible();
  const card = page.getByTestId(`available-order-${order!.id}`);
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);
  // Each Accept is replaced by a link straight to the bank account form.
  await expect(card.getByRole("link", { name: "Add your bank account to accept" })).toHaveAttribute("href", "/concierge/profile/stripe/start");

  // The banner is on every Linen Concierge page until the bank account is added.
  await page.goto("/concierge/profile");
  await expect(page.getByTestId("stripe-setup-needed")).toContainText("One step left: add your bank account");
  await expect(page.getByTestId("stripe-card")).toContainText("Bank account needed");
  await page.goto("/concierge/earnings");
  await expect(page.getByTestId("stripe-setup-needed")).toBeVisible();

  // The database refuses too, even if the page is bypassed.
  const client = await runnerSession(runnerEmail, { insert: false });
  const { data, error } = await client.rpc("claim_order", { p_order_id: order!.id });
  expect(error?.message).toContain("Add your bank account");
  expect(data).toBeNull();
  const { data: still } = await db.from("orders").select("status, runner_id").eq("id", order!.id).single();
  expect(still).toMatchObject({ status: "pending", runner_id: null });
});

async function runnerSession(email: string, opts: { insert?: boolean } = {}) {
  const db = service();
  if (opts.insert !== false) {
    await db.from("runners").insert({
      name: "Race Linen Concierge", email, phone: "7025550144", status: "approved",
      approved_at: new Date().toISOString(), service_zips: ["89101"], ...stripeReadyColumns(),
    });
  }
  await db.auth.admin.createUser({ email, email_confirm: true });
  const { data } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: data.properties!.hashed_token });
  expect(error).toBeNull();
  return client;
}

test("Session 3: claim_order lets only the first of two Linen Concierges accept", async () => {
  const db = service();
  const { data: o } = await db
    .from("orders")
    .insert({
      name: "Race Test", phone: "7025550133", street: "1 Test", city: "Las Vegas", zip: "89101",
      pickup_date: new Date().toISOString().slice(0, 10), window: "pm", estimated_bags: 2, status: "pending", source: "e2e",
    })
    .select("id")
    .single();
  const a = await runnerSession(uniqueEmail("s3-race-a"));
  const b = await runnerSession(uniqueEmail("s3-race-b"));

  const [ra, rb] = await Promise.all([
    a.rpc("claim_order", { p_order_id: o!.id }),
    b.rpc("claim_order", { p_order_id: o!.id }),
  ]);
  expect(ra.error).toBeNull();
  expect(rb.error).toBeNull();
  const wins = [ra.data, rb.data].filter((d) => Array.isArray(d) && d.length === 1);
  expect(wins).toHaveLength(1);

  const { data: final } = await db.from("orders").select("status, runner_id").eq("id", o!.id).single();
  expect(final?.status).toBe("accepted");
  const { count } = await db.from("order_events").select("id", { count: "exact", head: true }).eq("order_id", o!.id).eq("to_status", "accepted");
  expect(count).toBe(1);
});
