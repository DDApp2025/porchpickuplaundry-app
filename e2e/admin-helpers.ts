import { expect, type Page } from "@playwright/test";
import { addDays, laMidnightUtc, lastCompletedPeriod } from "../src/lib/payouts";
import { extractLink, latestEmail, openSignInLink, service, stripeReadyColumns, uniqueEmail } from "./helpers";

/**
 * Inserts an approved Linen Concierge directly (no application flow) and returns its row. By default the Linen Concierge is set
 * up with Stripe (can accept orders); with stripeReady false they have a Stripe account that cannot receive
 * transfers yet. The first ZIP is their home ZIP (they travel the default 10 miles from it); a ZIP with no
 * center point (for example 89199) gives a Linen Concierge whose distance to every order is unknown, so they are
 * not alerted while someone else's distance covers the order.
 */
export async function seedApprovedRunner(prefix = "s4-runner", zips = ["89101"], stripeReady = true) {
  const email = uniqueEmail(prefix);
  const { data, error } = await service()
    .from("runners")
    .insert({
      name: "Riley Linen Concierge",
      email,
      phone: "7025550111",
      home_address: { street: "1 Linen Concierge Way", city: "Las Vegas", state: "NV", zip: zips[0] ?? "89101" },
      service_zips: zips,
      status: "approved",
      approved_at: new Date().toISOString(),
      ...stripeReadyColumns(),
      ...(stripeReady ? {} : { stripe_payouts_enabled: false, stripe_transfers_active: false, stripe_requirements: ["external_account"] }),
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(`seed runner failed: ${error?.message}`);
  return data;
}

/**
 * Inserts a 2 bag order delivered on the Wednesday of the last completed payout week ($70 total,
 * $9.80 platform, $60.20 Linen Concierge) and its invoice (unpaid unless invoiceStatus says otherwise).
 */
export async function seedDeliveredOrderLastWeek(runnerId: string, invoiceStatus: "unpaid" | "paid" = "unpaid") {
  const period = lastCompletedPeriod();
  const wednesday = addDays(period.start, 3);
  const deliveredAt = new Date(laMidnightUtc(wednesday).getTime() + 12 * 3600_000).toISOString();
  const email = uniqueEmail("s4-customer");
  const db = service();
  const { data: order, error } = await db
    .from("orders")
    .insert({
      name: "Casey Customer",
      phone: "7025550122",
      email,
      street: "22 Customer St",
      city: "Las Vegas",
      state: "NV",
      zip: "89101",
      pickup_date: addDays(period.start, 2),
      window: "am",
      estimated_bags: 2,
      actual_bags: 2,
      status: "delivered",
      runner_id: runnerId,
      accepted_at: deliveredAt,
      picked_up_at: deliveredAt,
      delivered_at: deliveredAt,
      total_cents: 7000,
      platform_fee_cents: 980,
      runner_payout_cents: 6020,
      source: "e2e",
    })
    .select("*")
    .single();
  if (error || !order) throw new Error(`seed order failed: ${error?.message}`);
  const { data: invoice, error: invError } = await db
    .from("invoices")
    .insert(
      invoiceStatus === "paid"
        ? { order_id: order.id, amount_cents: 7000, status: "paid", method: "other", reference: "E2E-SEED", paid_at: deliveredAt }
        : { order_id: order.id, amount_cents: 7000, status: "unpaid" },
    )
    .select("*")
    .single();
  if (invError || !invoice) throw new Error(`seed invoice failed: ${invError?.message}`);
  return { order, invoice, period };
}

/** Signs in as an approved Linen Concierge through the real Linen Concierge email-link flow. */
export async function signInAsRunnerViaLink(page: Page, email: string) {
  const since = new Date(Date.now() - 1000);
  await page.goto("/concierge/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByTestId("link-sent")).toBeVisible();
  const mail = await latestEmail(email, { template: "sign-in-link", since });
  await openSignInLink(page, extractLink(mail.body_text));
}
