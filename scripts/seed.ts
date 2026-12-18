/**
 * Demo data for local development: 3 approved Runners (set up with Stripe, demo account ids acct_demo_1 to 3),
 * 5 orders in different statuses, and an admin user. Use with STRIPE_MOCK=1: the demo Stripe account ids
 * exist only in the test fake.
 *
 *   npm run seed                  (uses .env.local)
 *   npm run seed -- --allow-remote (required to run against anything that is not localhost)
 *
 * Safe to run more than once: demo Runners are matched by email and demo orders (source = 'seed')
 * are replaced each run.
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
if (!isLocal && !process.argv.includes("--allow-remote")) {
  console.error(`Refusing to seed ${url}. This is not a local database. Pass --allow-remote if you really mean it.`);
  process.exit(1);
}

const db = createClient<Database>(url, key, { auth: { persistSession: false } });

const PER_BAG = 1799;
const MIN_BAGS = 2;
const FEE_PCT = 10;
/** Charged at booking: the 2-bag minimum. */
const BOOKING_CENTS = MIN_BAGS * PER_BAG;

/** Fewer than 2 bags are billed as the 2-bag minimum; there is no delivery fee. */
function price(bags: number) {
  const total = Math.max(bags, MIN_BAGS) * PER_BAG;
  const fee = Math.round((total * FEE_PCT) / 100);
  return { delivery_fee_cents: 0, total_cents: total, platform_fee_cents: fee, runner_payout_cents: total - fee };
}

function dayOffset(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3_600_000).toISOString();
}

const RUNNERS = [
  { name: "Alex Rivera", email: "demo-runner-1@example.com", zips: ["89101", "89102", "89104", "89106", "89107"], stripe: "acct_demo_1" },
  { name: "Bri Chen", email: "demo-runner-2@example.com", zips: ["89012", "89014", "89052", "89074"], stripe: "acct_demo_2" },
  { name: "Chris Okafor", email: "demo-runner-3@example.com", zips: ["89134", "89135", "89138", "89144", "89145"], stripe: "acct_demo_3" },
];

async function upsertRunner(r: (typeof RUNNERS)[number]) {
  const row = {
    name: r.name,
    email: r.email,
    phone: "7025550100",
    home_address: { street: "1 Demo Way", city: "Las Vegas", state: "NV", zip: r.zips[0] },
    service_zips: r.zips,
    vehicle: { make: "Toyota", model: "Corolla", year: 2020, plate: "DEMO1" },
    drivers_license: { number: "DEMO123", state: "NV", expires_on: dayOffset(700) },
    insurance: { carrier: "Demo Mutual", policy_number: "DM-1", expires_on: dayOffset(300) },
    washer: { brand: "Maytag", type: "front_load" },
    dryer: { brand: "Maytag", type: "electric" },
    reference: { name: "Demo Reference", phone: "7025550199", relationship: "Former manager" },
    status: "approved" as const,
    approved_at: new Date().toISOString(),
    stripe_account_id: r.stripe,
    stripe_details_submitted: true,
    stripe_payouts_enabled: true,
    stripe_transfers_active: true,
    stripe_requirements: [],
    stripe_updated_at: new Date().toISOString(),
  };
  const { data: existing } = await db.from("runners").select("id").eq("email", r.email).maybeSingle();
  if (existing) {
    await db.from("runners").update(row).eq("id", existing.id);
    return existing.id;
  }
  const { data, error } = await db.from("runners").insert(row).select("id").single();
  if (error || !data) throw new Error(`Runner ${r.email}: ${error?.message}`);
  return data.id;
}

async function main() {
  console.log(`Seeding ${url}`);

  // Admin user: the first email on the admin allowlist (the database trigger gives it the admin role).
  const { data: adminSetting } = await db.from("settings").select("value").eq("key", "admin_emails").single();
  const adminEmail = ((adminSetting?.value as string[]) ?? [])[0];
  if (adminEmail) {
    const { error } = await db.auth.admin.createUser({ email: adminEmail, email_confirm: true });
    if (error && !/already|exists|registered/i.test(error.message)) throw error;
    console.log(`Admin user ready: ${adminEmail} (sign in at /admin/login)`);
  }

  const runnerIds = [];
  for (const r of RUNNERS) runnerIds.push(await upsertRunner(r));
  console.log(`Approved Runners: ${RUNNERS.map((r) => r.email).join(", ")}`);

  await db.from("settings").upsert({ key: "launch_ready", value: true }, { onConflict: "key" });

  // Replace previous demo orders.
  await db.from("orders").delete().eq("source", "seed");

  const base = { phone: "7025550142", state: "NV", source: "seed", per_bag_cents: PER_BAG, rush_pct: 100, platform_fee_pct: FEE_PCT };
  const orders = [
    { ...base, name: "Dana Pending", email: "demo-customer-1@example.com", street: "200 Fremont St", city: "Las Vegas", zip: "89101", pickup_date: dayOffset(1), window: "am" as const, estimated_bags: 2, status: "pending" as const, ...price(2) },
    { ...base, name: "Eli Accepted", email: "demo-customer-2@example.com", street: "55 Water St", city: "Henderson", zip: "89014", pickup_date: dayOffset(1), window: "pm" as const, estimated_bags: 3, status: "accepted" as const, runner_id: runnerIds[1], accepted_at: hoursAgo(2), ...price(3) },
    { ...base, name: "Fran Washing", email: "demo-customer-3@example.com", street: "10 Summerlin Pkwy", city: "Las Vegas", zip: "89135", pickup_date: dayOffset(0), window: "am" as const, estimated_bags: 3, actual_bags: 4, status: "washing" as const, runner_id: runnerIds[2], accepted_at: hoursAgo(20), picked_up_at: hoursAgo(6), ...price(4) },
    // Delivered with 3 bags; the extra charge at pickup was declined, so the balance is still due.
    { ...base, name: "Gus Delivered", email: "demo-customer-4@example.com", street: "400 Main St", city: "Las Vegas", zip: "89101", pickup_date: dayOffset(-2), window: "pm" as const, estimated_bags: 2, actual_bags: 3, status: "delivered" as const, runner_id: runnerIds[0], accepted_at: hoursAgo(60), picked_up_at: hoursAgo(50), delivered_at: hoursAgo(4), ...price(3) },
    { ...base, name: "Hana Completed", email: "demo-customer-5@example.com", street: "900 Charleston Blvd", city: "Las Vegas", zip: "89104", pickup_date: dayOffset(-6), window: "am" as const, estimated_bags: 5, actual_bags: 5, status: "completed" as const, runner_id: runnerIds[0], accepted_at: hoursAgo(150), picked_up_at: hoursAgo(144), delivered_at: hoursAgo(100), completed_at: hoursAgo(90), ...price(5) },
  ];
  const { data: inserted, error } = await db.from("orders").insert(orders).select("id, status, total_cents, runner_id, runner_payout_cents, delivered_at");
  if (error || !inserted) throw new Error(`Orders: ${error?.message}`);

  for (const o of inserted) {
    await db.from("order_events").insert({ order_id: o.id, event_type: "status_change", to_status: o.status, note: "Seeded demo order" });
    const suffix = o.id.replace(/-/g, "").slice(0, 12);
    const card = { status: "succeeded" as const, card_brand: "visa", card_last4: "4242" };
    // Every booking is paid upfront: the 2-bag minimum, by card.
    await db.from("payments").insert({
      ...card,
      order_id: o.id,
      kind: "booking",
      amount_cents: BOOKING_CENTS,
      stripe_payment_intent_id: `pi_demo_${suffix}`,
      stripe_charge_id: `ch_demo_${suffix}`,
      paid_at: hoursAgo(160),
    });
    const extra = o.total_cents - BOOKING_CENTS;
    if (o.status === "delivered") {
      // The extra charge at pickup was declined: the customer has the Pay link for the balance.
      await db.from("payments").insert({ order_id: o.id, kind: "pickup_extra", amount_cents: extra, status: "failed", failure_message: "Your card was declined." });
      await db.from("invoices").insert({ order_id: o.id, amount_cents: o.total_cents, status: "unpaid" });
    }
    if (o.status === "washing" || o.status === "completed") {
      // The difference was charged to the saved card at pickup, so the invoice is paid.
      if (extra > 0) {
        await db.from("payments").insert({
          ...card,
          order_id: o.id,
          kind: "pickup_extra",
          amount_cents: extra,
          stripe_payment_intent_id: `pi_demo_x_${suffix}`,
          stripe_charge_id: `ch_demo_x_${suffix}`,
          paid_at: hoursAgo(o.status === "washing" ? 6 : 144),
        });
      }
    }
    if (o.status === "washing") {
      await db.from("invoices").insert({ order_id: o.id, amount_cents: o.total_cents, status: "paid", method: "stripe", stripe_charge_id: `ch_demo_x_${suffix}`, paid_at: hoursAgo(6) });
    }
    if (o.status === "completed") {
      await db.from("invoices").insert({
        order_id: o.id,
        amount_cents: o.total_cents,
        status: "paid",
        method: "stripe",
        reference: `pi_demo_${suffix}`,
        stripe_payment_intent_id: `pi_demo_${suffix}`,
        stripe_charge_id: `ch_demo_${suffix}`,
        paid_at: hoursAgo(90),
      });
      // The Linen Concierge's 90 percent, in two parts: no part can be more than the charge it comes from.
      const first = Math.min(o.runner_payout_cents, BOOKING_CENTS);
      await db.from("transfers").insert([
        { order_id: o.id, part: 1, runner_id: o.runner_id!, amount_cents: first, stripe_account_id: "acct_demo_1", stripe_transfer_id: `tr_demo_${suffix}`, source_charge_id: `ch_demo_${suffix}`, status: "transferred", transferred_at: hoursAgo(89) },
        ...(o.runner_payout_cents > first
          ? [{ order_id: o.id, part: 2, runner_id: o.runner_id!, amount_cents: o.runner_payout_cents - first, stripe_account_id: "acct_demo_1", stripe_transfer_id: `tr_demo_x_${suffix}`, source_charge_id: `ch_demo_x_${suffix}`, status: "transferred" as const, transferred_at: hoursAgo(89) }]
          : []),
      ]);
    }
  }

  console.log(`Orders: ${inserted.map((o) => o.status).join(", ")}`);
  console.log("Done.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
