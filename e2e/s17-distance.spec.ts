import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { milesBetweenZips } from "../src/lib/distance";
import { seedApprovedRunner } from "./admin-helpers";
import { latestEmail, service, signInAsAdmin, signInAsRunner, stripeReadyColumns, submitRunnerApplication, uniqueEmail } from "./helpers";
import { bookAndPay } from "./payment-helpers";

// Distance from home (Robert, 2026-12-17): a Linen Concierge chooses 3, 5, 10 or 15 miles from the ZIP of their
// home address. Pickups within it come first (nearest first); farther pickups are still listed, labeled
// "Outside your usual area", and can still be accepted. Nobody lists ZIP codes.

test.describe.configure({ timeout: 4 * 60_000 }); // several page compiles on a cold dev server

test.beforeAll(async () => {
  // Paid bookings reach Linen Concierges only once 3 are Stripe-ready (launch threshold). Home ZIP 89199 has no
  // center point, so these fillers are never "within" and do not change who is alerted below.
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`s17-launch-${i}`, ["89199"]);
});

function inDays(n: number) {
  return new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

async function seedRunner(prefix: string, homeZip: string, travelMiles: 3 | 5 | 10 | 15) {
  const { data, error } = await service()
    .from("runners")
    .insert({
      name: "Dana Distance",
      email: uniqueEmail(prefix),
      phone: "7025550160",
      home_address: { street: "1 Home St", city: "Las Vegas", state: "NV", zip: homeZip },
      travel_miles: travelMiles,
      status: "approved",
      approved_at: new Date().toISOString(),
      ...stripeReadyColumns(),
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(`seed runner failed: ${error?.message}`);
  return data;
}

async function seedPendingOrder(zip: string, pickupInDays = 2) {
  const { data, error } = await service()
    .from("orders")
    .insert({
      name: "Pat Pickup", phone: "7025550161", email: uniqueEmail("s17-customer"), street: "9 Secret Ln", city: "Las Vegas", state: "NV", zip,
      pickup_date: inDays(pickupInDays), window: "am", estimated_bags: 2, status: "pending", source: "e2e",
      per_bag_cents: 1799, platform_fee_pct: 10, rush_pct: 100, total_cents: 3598, platform_fee_cents: 360, runner_payout_cents: 3238,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`seed order failed: ${error?.message}`);
  return data.id;
}

test("Distance: the application asks how far you will travel (no ZIP lists, nothing preselected) and saves it", async ({ page }) => {
  await page.goto("/apply?full=1");
  const choices = page.getByTestId("travel-miles").getByRole("radio");
  await expect(choices).toHaveCount(4);
  for (const m of [3, 5, 10, 15]) await expect(page.getByRole("radio", { name: `${m} miles`, exact: true })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /ZIP/ })).toHaveCount(0);
  await expect(page.locator('[name="areas"]')).toHaveCount(0);

  // Submitting without a distance is refused with a clear message.
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByText("Choose how far you will travel for a pickup.")).toBeVisible();

  const email = uniqueEmail("s17-apply");
  await submitRunnerApplication(page, { name: "Avery Applicant", email, travelMiles: 5 });
  const { data: runner } = await service().from("runners").select("id, travel_miles, home_address, service_zips").eq("email", email).single();
  expect(runner?.travel_miles).toBe(5);
  expect((runner?.home_address as { zip?: string }).zip).toBe("89101");
  expect(runner?.service_zips).toEqual([]);
  // The admins' new-application email shows the distance instead of areas.
  await expect
    .poll(async () => {
      const { data } = await service()
        .from("email_log")
        .select("body_text")
        .eq("template", "admin-new-application")
        .eq("related_runner_id", runner!.id)
        .limit(1);
      return data?.[0]?.body_text ?? "";
    })
    .toContain("Up to 5 miles from home ZIP 89101");

  // Spanish labels.
  await page.goto("/apply?full=1&lang=es");
  await expect(page.getByText("¿Hasta qué distancia viajará para una recogida?").first()).toBeVisible();
  await expect(page.getByRole("radio", { name: "10 millas", exact: true })).toBeVisible();
});

test("Distance: the Available list shows pickups within the distance first, nearest first, then the rest labeled, and those can be accepted", async ({ page }) => {
  const runner = await seedRunner("s17-list", "89101", 5);
  const same = await seedPendingOrder("89101"); // 0.0 mi
  const near = await seedPendingOrder("89104"); // a few miles
  const far = await seedPendingOrder("89134"); // Summerlin, over 5 miles
  const unknown = await seedPendingOrder("89158"); // no center point
  const nearMiles = milesBetweenZips("89101", "89104")!;
  const farMiles = milesBetweenZips("89101", "89134")!;
  expect(nearMiles).toBeGreaterThan(0);
  expect(nearMiles).toBeLessThanOrEqual(5);
  expect(farMiles).toBeGreaterThan(5);

  await signInAsRunner(page, runner.email);
  const within = page.getByTestId("available-within");
  const outside = page.getByTestId("available-outside");
  await expect(within.getByRole("heading", { name: "Within 5 miles of home" })).toBeVisible();
  await expect(within.getByTestId(`available-order-${same}`)).toContainText("0.0 mi from home");
  await expect(within.getByTestId(`available-order-${near}`)).toContainText(`${nearMiles.toFixed(1)} mi from home`);
  await expect(outside.getByRole("heading", { name: "Outside your usual area" })).toBeVisible();
  await expect(outside.getByTestId(`available-order-${far}`)).toContainText(`Outside your usual area · ${farMiles.toFixed(1)} mi`);
  await expect(outside.getByTestId(`available-order-${unknown}`)).toContainText("Outside your usual area · distance unknown");
  await expect(outside.getByTestId(`available-order-${far}`)).not.toContainText("Secret");

  // Nearest first inside the distance.
  const ids = await within.locator('[data-testid^="available-order-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(ids.indexOf(`available-order-${same}`)).toBeLessThan(ids.indexOf(`available-order-${near}`));

  // A pickup outside the usual area can still be accepted.
  await outside.getByTestId(`available-order-${far}`).getByRole("button", { name: "Accept" }).click();
  await expect(page).toHaveURL(new RegExp(`/concierge/order/${far}`));
  await expect(page.getByTestId("order-status")).toContainText("Accepted");

  // Spanish labels.
  await page.goto("/concierge?lang=es");
  await expect(page.getByRole("heading", { name: "A 5 millas o menos de su casa" })).toBeVisible();
  await expect(page.getByTestId(`available-order-${unknown}`)).toContainText("Fuera de su área habitual · distancia desconocida");
});

test("Distance: a Linen Concierge changes their distance on the profile, and the list follows", async ({ page }) => {
  const runner = await seedRunner("s17-profile", "89101", 5);
  const far = await seedPendingOrder("89134");
  await signInAsRunner(page, runner.email);
  await expect(page.getByTestId("available-outside").getByTestId(`available-order-${far}`)).toBeVisible();

  await page.goto("/concierge/profile");
  await expect(page.getByRole("radio", { name: "5 miles", exact: true })).toBeChecked();
  await expect(page.getByTestId("travel-miles")).toContainText("89101");
  await page.getByRole("radio", { name: "15 miles", exact: true }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  const { data } = await service().from("runners").select("travel_miles").eq("id", runner.id).single();
  expect(data?.travel_miles).toBe(15);

  await page.goto("/concierge");
  await expect(page.getByTestId("available-within").getByTestId(`available-order-${far}`)).toBeVisible();
});

test("Distance: an admin sees each Linen Concierge's home ZIP and distance and can change it", async ({ page }) => {
  const runner = await seedRunner("s17-admin", "89148", 10);
  await signInAsAdmin(page);
  await page.goto(`/admin/concierges?q=${encodeURIComponent(runner.email)}`);
  const row = page.getByTestId(`runner-${runner.email}`);
  await expect(row.getByTestId("runner-travel")).toHaveText(/Home ZIP 89148 \(Summerlin\) · Travels up to 10 miles/);
  await row.getByLabel(`Travel distance for ${runner.name}`).selectOption("3");
  await row.getByRole("button", { name: "Save distance" }).click();
  await expect(page.getByRole("status")).toContainText("Travel distance saved: 3 miles.");
  const { data } = await service().from("runners").select("travel_miles").eq("id", runner.id).single();
  expect(data?.travel_miles).toBe(3);
  await expect(page.getByText(/Service ZIP codes/)).toHaveCount(0);
});

test("Distance: new-order alerts go to Linen Concierges whose distance covers the pickup; if nobody's does, to everyone", async ({ page, request }) => {
  const home = await seedRunner("s17-alert-home", "89101", 10);
  const summerlin = await seedRunner("s17-alert-summerlin", "89134", 3);
  expect(milesBetweenZips("89101", "89104")!).toBeLessThanOrEqual(10);
  expect(milesBetweenZips("89134", "89104")!).toBeGreaterThan(3);

  const b = await bookAndPay(page, request, { zip: "89104" });
  await latestEmail(home.email, { template: "runner-order-available" });
  // Give the other send a moment, then check it never happened.
  await page.waitForTimeout(1500);
  const { count: notSent } = await service()
    .from("email_log")
    .select("id", { count: "exact", head: true })
    .eq("to_email", summerlin.email)
    .eq("template", "runner-order-available")
    .eq("related_order_id", b.orderId);
  expect(notSent).toBe(0);

  // A ZIP with no center point: nobody's distance covers it, so every ready Linen Concierge is told.
  const u = await bookAndPay(page, request, { zip: "89158", street: "1 Unknown Way" });
  for (const r of [home, summerlin]) {
    await expect
      .poll(async () => {
        const { count } = await service()
          .from("email_log")
          .select("id", { count: "exact", head: true })
          .eq("to_email", r.email)
          .eq("template", "runner-order-available")
          .eq("related_order_id", u.orderId);
        return count;
      })
      .toBe(1);
  }
});

test("Distance: a Linen Concierge can no longer read other pending orders directly, and can accept any pickup", async () => {
  const db = service();
  const email = uniqueEmail("s17-rls");
  await db.from("runners").insert({
    name: "Rowan RLS", email, phone: "7025550162", status: "approved", approved_at: new Date().toISOString(),
    home_address: { zip: "89101" }, travel_miles: 3, ...stripeReadyColumns(),
  });
  await db.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: link.properties!.hashed_token });
  expect(error).toBeNull();

  const near = await seedPendingOrder("89101");
  const far = await seedPendingOrder("89134");
  // Customer details of an order that is not theirs stay hidden, near or far.
  const { data: rows } = await client.from("orders").select("id, name, street").in("id", [near, far]);
  expect(rows).toEqual([]);

  // claim_order no longer checks a ZIP list: a pickup outside the usual area can be accepted.
  const { data: claimed, error: claimError } = await client.rpc("claim_order", { p_order_id: far });
  expect(claimError).toBeNull();
  expect(Array.isArray(claimed) && claimed.length).toBe(1);
  // Once it is theirs, they can read it.
  const { data: mine } = await client.from("orders").select("id, street").eq("id", far);
  expect(mine).toEqual([{ id: far, street: "9 Secret Ln" }]);
});
