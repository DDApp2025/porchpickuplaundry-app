import { expect, test } from "@playwright/test";
import { service, signInAsAdmin, stripeReadyColumns, uniqueEmail } from "./helpers";

// LAUNCH_PLAN item 17: the "Add your bank account" step cannot be missed. The full Linen Concierge path (approval email,
// first sign-in checklist, banner, quitting partway, the Stripe fake, return, Accept) is in s7-happy-path.

const CRON_SECRET = "e2e-cron-secret";
const HOUR = 3600_000;

async function approvedRunner(prefix: string, opts: { hoursAgo: number; ready?: boolean; language?: string }) {
  const email = uniqueEmail(prefix);
  const { data, error } = await service()
    .from("runners")
    .insert({
      name: `${prefix} Linen Concierge`,
      email,
      phone: "7025550177",
      status: "approved",
      approved_at: new Date(Date.now() - opts.hoursAgo * HOUR).toISOString(),
      service_zips: ["89101"],
      language: opts.language ?? "en",
      ...(opts.ready ? stripeReadyColumns() : {}),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id, email };
}

async function reminders(runnerId: string) {
  const { data } = await service()
    .from("email_log")
    .select("subject, body_text")
    .eq("related_runner_id", runnerId)
    .eq("template", "runner-bank-reminder");
  return data ?? [];
}

test("Bank step: reminders go out at 24 and 72 hours while the bank account is missing, then stop", async ({ request }) => {
  const cron = () => request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const db = service();
  const fresh = await approvedRunner("bank-fresh", { hoursAgo: 2 });
  const day = await approvedRunner("bank-day", { hoursAgo: 25, language: "es" });
  const ready = await approvedRunner("bank-ready", { hoursAgo: 100, ready: true });

  const run = await cron();
  expect(run.status()).toBe(200);
  expect(typeof (await run.json()).bankReminders).toBe("number");

  expect(await reminders(fresh.id)).toHaveLength(0);
  expect(await reminders(ready.id)).toHaveLength(0);
  const first = await reminders(day.id);
  expect(first).toHaveLength(1);
  // Sent in the Linen Concierge's language.
  expect(first[0].subject).toBe("Le falta un paso: agregue su cuenta bancaria");
  expect(first[0].body_text).toContain("/concierge/login?lang=es");

  // A second run right away sends nothing more.
  await cron();
  expect(await reminders(day.id)).toHaveLength(1);

  // At 72 hours (and 48 hours after the first), the second and last reminder.
  await db
    .from("runners")
    .update({ approved_at: new Date(Date.now() - 73 * HOUR).toISOString(), bank_reminder_at: new Date(Date.now() - 49 * HOUR).toISOString() })
    .eq("id", day.id);
  await cron();
  expect(await reminders(day.id)).toHaveLength(2);

  // Never a third.
  await db.from("runners").update({ bank_reminder_at: new Date(Date.now() - 200 * HOUR).toISOString() }).eq("id", day.id);
  await cron();
  expect(await reminders(day.id)).toHaveLength(2);
  const { data: row } = await db.from("runners").select("bank_reminders_sent").eq("id", day.id).single();
  expect(row?.bank_reminders_sent).toBe(2);
});

test("Bank step: /admin/concierges shows and filters Bank account needed or added", async ({ page }) => {
  const needed = await approvedRunner("bank-needed", { hoursAgo: 1 });
  const added = await approvedRunner("bank-added", { hoursAgo: 1, ready: true });
  await signInAsAdmin(page);

  await page.goto("/admin/concierges");
  await expect(page.getByTestId(`runner-${needed.email}`).getByTestId("bank-status")).toHaveText("Bank account needed");
  await expect(page.getByTestId(`runner-${added.email}`).getByTestId("bank-status")).toHaveText("Bank account added");

  await page.goto("/admin/concierges?bank=needed");
  await expect(page.getByTestId(`runner-${needed.email}`)).toBeVisible();
  await expect(page.getByTestId(`runner-${added.email}`)).toHaveCount(0);

  await page.goto("/admin/concierges?bank=added");
  await expect(page.getByTestId(`runner-${added.email}`)).toBeVisible();
  await expect(page.getByTestId(`runner-${needed.email}`)).toHaveCount(0);
});

test("Bank step: the application page lists a bank account or debit card under What you need", async ({ page }) => {
  await page.goto("/apply");
  await expect(page.getByTestId("apply-needs")).toContainText("A bank account or debit card to get paid");
  await page.goto("/apply?lang=es");
  await expect(page.getByTestId("apply-needs")).toContainText("Una cuenta bancaria o tarjeta de débito para recibir sus pagos");
});
