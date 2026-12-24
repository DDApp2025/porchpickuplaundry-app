import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

export const TEST_ADMIN_EMAIL = "e2e-admin@example.com";

export function service() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("E2E tests need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example)");
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Columns that make a Linen Concierge "set up with Stripe" (runners.stripe_ready). The account id is a made-up id the
 * Stripe test fake (STRIPE_MOCK=1) treats as a ready Express account.
 */
export function stripeReadyColumns(tag = `${Date.now()}${Math.floor(Math.random() * 1e6)}`) {
  return {
    stripe_account_id: `acct_e2e_${tag}`,
    stripe_details_submitted: true,
    stripe_payouts_enabled: true,
    stripe_transfers_active: true,
    stripe_requirements: [],
    stripe_updated_at: new Date().toISOString(),
  };
}

export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Adds the test admin to settings.admin_emails (local database only). */
export async function ensureTestAdmin() {
  const db = service();
  const { data } = await db.from("settings").select("value").eq("key", "admin_emails").single();
  const list = (data?.value as string[]) ?? [];
  if (!list.includes(TEST_ADMIN_EMAIL)) {
    await db.from("settings").update({ value: [...list, TEST_ADMIN_EMAIL] }).eq("key", "admin_emails");
  }
}

/**
 * Without RESEND_API_KEY the app stores email bodies in email_log. Waits for the newest email to an address
 * (optionally of one template) created after `since`, and returns its plain-text body.
 */
export async function latestEmail(to: string, opts: { template?: string; since?: Date } = {}) {
  const db = service();
  for (let i = 0; i < 40; i++) {
    let q = db.from("email_log").select("template, subject, body_text, created_at").eq("to_email", to).order("created_at", { ascending: false }).limit(1);
    if (opts.template) q = q.eq("template", opts.template);
    if (opts.since) q = q.gte("created_at", opts.since.toISOString());
    const { data } = await q;
    if (data?.[0]?.body_text) return data[0] as { template: string; subject: string; body_text: string };
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email to ${to}${opts.template ? ` (${opts.template})` : ""} was logged`);
}

export function extractLink(body: string, pathPart = "/auth/verify?token=") {
  const re = new RegExp(`https?://[^\\s\\]\\)]+${pathPart.replace(/[?]/g, "\\?")}[^\\s\\]\\)]+`);
  const m = body.match(re);
  if (!m) throw new Error(`No link containing ${pathPart} in email:\n${body}`);
  return m[0];
}

/** Opens a customer's order link from an email (it carries the customer's own access, c; no sign-in). */
export async function openCustomerLink(page: Page, url: string) {
  const u = new URL(url);
  expect(u.searchParams.get("c"), `customer link without access: ${url}`).toMatch(/^[0-9a-f]{32}$/);
  await page.goto(u.pathname + u.search + u.hash);
}

/** Signs in as an order's customer: "email me a link" on the order page, then the sign-in link. */
export async function signInAsCustomer(page: Page, email: string, orderId: string) {
  const since = new Date(Date.now() - 1000);
  await page.goto(`/order/${orderId}`);
  await page.getByRole("button", { name: "Check status: email me a link" }).click();
  await expect(page.getByTestId("order-link-sent")).toBeVisible();
  const mail = await latestEmail(email, { template: "sign-in-link", since });
  await openSignInLink(page, extractLink(mail.body_text));
}

/** Opens a sign-in link from an email and presses Continue. */
export async function openSignInLink(page: Page, url: string) {
  const u = new URL(url);
  await page.goto(u.pathname + u.search);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL((current) => !current.pathname.startsWith("/auth/verify"));
}

/** Signs in as the test admin through the real email-link flow. */
export async function signInAsAdmin(page: Page) {
  await ensureTestAdmin();
  const since = new Date(Date.now() - 1000);
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(TEST_ADMIN_EMAIL);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByTestId("link-sent")).toBeVisible();
  const mail = await latestEmail(TEST_ADMIN_EMAIL, { template: "sign-in-link", since });
  await openSignInLink(page, extractLink(mail.body_text));
  await expect(page).toHaveURL(/\/admin$/);
}

// Minimal files whose first bytes match the real formats (the app checks file signatures).
export const FILES = {
  jpg: (name: string) => ({ name, mimeType: "image/jpeg", buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]) }),
  png: (name: string) => ({ name, mimeType: "image/png", buffer: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]) }),
  pdf: (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%test\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") }),
};

/** Fills and submits the Linen Concierge application form. */
export async function submitRunnerApplication(page: Page, r: { name: string; email: string; travelMiles?: 3 | 5 | 10 | 15 }) {
  // The whole application on one page. The two-step flow people normally use is covered by e2e/s25-two-step-application.spec.ts.
  await page.goto("/apply?full=1");
  const nextYear = `${new Date().getFullYear() + 1}-06-30`;
  const fields: Record<string, string> = {
    name: r.name, email: r.email, phone: "7025550101", street: "100 Test Ave", city: "Las Vegas", zip: "89101",
    vehicle_make: "Toyota", vehicle_model: "Camry", vehicle_year: "2019", vehicle_plate: "ABC123",
    dl_number: "1234567890", dl_expires: nextYear,
    insurance_carrier: "Test Mutual", insurance_policy: "POL-1", insurance_expires: nextYear,
    washer_brand: "Maytag", dryer_brand: "Maytag",
    ref_name: "Pat Reference", ref_phone: "7025550199", ref_relationship: "Former manager",
  };
  for (const [n, v] of Object.entries(fields)) await page.locator(`[name="${n}"]`).fill(v);
  await page.getByRole("radio", { name: `${r.travelMiles ?? 10} miles`, exact: true }).check();
  await page.locator('select[name="washer_type"]').selectOption("front_load");
  await page.locator('select[name="dryer_type"]').selectOption("electric");
  await page.locator('input[name="doc_drivers_license"]').setInputFiles(FILES.jpg("license.jpg"));
  await page.locator('input[name="doc_vehicle_reg"]').setInputFiles(FILES.pdf("registration.pdf"));
  await page.locator('input[name="doc_insurance_card"]').setInputFiles(FILES.png("insurance.png"));
  await page.locator('input[name="doc_equipment_photo"]').setInputFiles(FILES.jpg("washer.jpg"));
  for (const n of ["confirm_age", "confirm_equipment", "consent_verify", "agree_ic", "agree_terms"]) {
    await page.locator(`input[name="${n}"]`).check();
  }
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page).toHaveURL(/\/apply\/thanks$/);
}

/** Signs in as a Linen Concierge through the real email-link flow (the Linen Concierge must be approved or suspended). */
export async function signInAsRunner(page: Page, email: string) {
  const since = new Date(Date.now() - 1000);
  await page.goto("/concierge/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByTestId("link-sent")).toBeVisible();
  const mail = await latestEmail(email, { template: "sign-in-link", since });
  await openSignInLink(page, extractLink(mail.body_text));
  // A Linen Concierge without a bank account sees the "Get ready to earn" checklist on their first visit (item 17).
  await expect(page).toHaveURL(/\/concierge(\/get-ready)?$/);
}
