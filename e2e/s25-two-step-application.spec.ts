import { expect, test, type Page } from "@playwright/test";
import { extractLink, FILES, latestEmail, service, signInAsAdmin, uniqueEmail } from "./helpers";

// LAUNCH_PLAN.md section 18: the two-step Linen Concierge application.
// Step 1 (/apply) saves name, phone, email and home ZIP and emails the person their own link.
// Step 2 (/apply/finish) collects the rest. Nobody is approved before step 2 is done.

const CRON_SECRET = "e2e-cron-secret";

async function fillStepOne(page: Page, r: { name: string; email: string; equipment?: "yes" | "no"; car?: "yes" | "no" }) {
  const form = page.getByTestId("start-form");
  await expect(form).toBeVisible();
  await form.locator('[name="name"]').fill(r.name);
  await form.locator('[name="phone"]').fill("7025550133");
  await form.locator('[name="email"]').fill(r.email);
  await form.locator('[name="zip"]').fill("89101");
  await form.locator(`input[name="has_equipment"][value="${r.equipment ?? "yes"}"]`).check();
  await form.locator(`input[name="has_car"][value="${r.car ?? "yes"}"]`).check();
  await form.locator('input[name="confirm_age"]').check();
  await form.locator('input[name="agree_terms"]').check();
  await form.getByRole("button", { name: "Start my application" }).click();
}

type Agreements = { application_step?: string; finish_reminders?: number };

async function rowFor(email: string) {
  const { data } = await service().from("runners").select("id, status, agreements, channel, home_address, travel_miles").eq("email", email).maybeSingle();
  return data;
}

test("Two-step application: step 1 saves the person and emails their link, step 2 finishes it", async ({ page }) => {
  const email = uniqueEmail("s25-two-step");
  await page.goto("/apply?src=fb-ad");
  // The short form comes before the long lists, and the page says which step this is.
  await expect(page.getByText("Step 1 of 2. Takes about 1 minute. You add your documents next.").first()).toBeVisible();
  await expect(page.locator('input[name="doc_drivers_license"]')).toHaveCount(0);
  await fillStepOne(page, { name: "Tessa Twostep", email });

  await expect(page).toHaveURL(/\/apply\/finish\?r=[0-9a-f-]{36}&c=[0-9a-f]{32}$/);
  await expect(page.getByTestId("finish-screen")).toHaveText("Screen 1 of 2");

  // Saved right away, with the visit's source, and not reviewable yet.
  const started = await rowFor(email);
  expect(started?.status).toBe("needs_info");
  expect((started?.agreements as Agreements).application_step).toBe("started");
  expect(started?.channel).toBe("fb-ad");
  expect((started?.home_address as { zip?: string }).zip).toBe("89101");

  // The applicant gets their own link, and every admin hears about the sign-up.
  const mail = await latestEmail(email, { template: "application-finish" });
  expect(mail.subject).toBe("Finish your Linen Concierge application");
  const link = new URL(extractLink(mail.body_text, "/apply/finish?r="));
  expect(link.searchParams.get("r")).toBe(started!.id);
  await expect
    .poll(async () => {
      const { data } = await service().from("email_log").select("subject").eq("template", "admin-application-started").eq("related_runner_id", started!.id);
      return data?.[0]?.subject ?? "";
    })
    .toBe("Started, not finished: Tessa Twostep (call or text them)");

  // Step 2 opens from the emailed link: two short screens. Screen 1 is the home and the travel distance,
  // with the ZIP from step 1 already there. Nothing asks again for the name, phone or email.
  await page.goto(link.pathname + link.search);
  const form = page.getByTestId("finish-form");
  await expect(form.locator('[name="zip"]')).toHaveValue("89101");
  await expect(form.locator('[name="name"]')).toHaveCount(0);
  await expect(form.locator('[name="email"]')).toHaveCount(0);
  await expect(page.getByTestId("finish-screen-2")).toBeHidden();
  await expect(form).toHaveAttribute("data-ready", "1");

  // Next does not move on until the screen is filled in.
  await form.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("finish-missing")).toBeVisible();
  await form.locator('[name="street"]').fill("100 Test Ave");
  await form.locator('[name="city"]').fill("Las Vegas");
  await form.getByRole("radio", { name: "5 miles", exact: true }).check();
  await form.getByRole("button", { name: "Next" }).click();

  // Screen 2: four photos, the insurance date, a reference and the agreements. No vehicle or license typing.
  await expect(page.getByTestId("finish-screen")).toHaveText("Screen 2 of 2");
  await expect(page.getByTestId("finish-screen-1")).toBeHidden();
  await expect(form.locator('[name="vehicle_make"]')).toHaveCount(0);
  await expect(form.locator('[name="dl_number"]')).toHaveCount(0);
  const nextYear = `${new Date().getFullYear() + 1}-06-30`;
  // Four big buttons in plain words; each one turns "done" once its picture is in.
  for (const name of ["Take a picture of your driver's license", "Take a picture of your car registration", "Take a picture of your car insurance card", "Take a picture of your washer and dryer"]) {
    await expect(form.getByRole("button", { name })).toBeVisible();
  }
  await expect(page.getByTestId("photo-doc_drivers_license")).not.toHaveAttribute("data-done", "1");
  await form.locator('input[name="doc_drivers_license"]').setInputFiles(FILES.jpg("license.jpg"));
  await expect(page.getByTestId("photo-doc_drivers_license")).toHaveAttribute("data-done", "1");
  await expect(page.getByTestId("photo-doc_drivers_license")).toContainText("Got it. Tap to take it again.");
  await form.locator('input[name="doc_vehicle_reg"]').setInputFiles(FILES.pdf("registration.pdf"));
  await form.locator('input[name="doc_insurance_card"]').setInputFiles(FILES.png("insurance.png"));
  await form.locator('input[name="doc_equipment_photo"]').setInputFiles(FILES.jpg("washer.jpg"));
  await form.locator('[name="insurance_expires"]').fill(nextYear);
  await form.locator('[name="ref_name"]').fill("Pat Reference");
  await form.locator('[name="ref_phone"]').fill("7025550199");
  await form.locator('[name="ref_relationship"]').fill("Former manager");
  for (const n of ["confirm_equipment", "consent_verify", "agree_ic"]) await form.locator(`input[name="${n}"]`).check();
  await form.getByRole("button", { name: "Send my application" }).click();
  await expect(page).toHaveURL(/\/apply\/thanks$/);

  // The same row is now a normal application waiting for review, with its documents and its source kept.
  const done = await rowFor(email);
  expect(done?.id).toBe(started!.id);
  expect(done?.status).toBe("pending");
  expect((done?.agreements as Agreements).application_step).toBe("complete");
  expect(done?.travel_miles).toBe(5);
  expect(done?.channel).toBe("fb-ad");
  expect((done?.home_address as { street?: string; state?: string }).street).toBe("100 Test Ave");
  expect((done?.home_address as { street?: string; state?: string }).state).toBe("NV");
  const { data: docs } = await service().from("runner_documents").select("id").eq("runner_id", started!.id);
  expect(docs).toHaveLength(4);
  const { data: more } = await service().from("runners").select("insurance, reference").eq("id", started!.id).single();
  expect((more?.insurance as { expires_on?: string }).expires_on).toBe(nextYear);
  expect((more?.reference as { name?: string }).name).toBe("Pat Reference");
  await latestEmail(email, { template: "application-received" });

  // The link is used up: it now lands where a finished application lands.
  await page.goto(link.pathname + link.search);
  await expect(page).toHaveURL(/\/apply\/thanks$/);
});

test("Two-step application: answering No is told what is needed and nothing is saved; a bad link opens nothing", async ({ page }) => {
  const email = uniqueEmail("s25-no");
  await page.goto("/apply");
  await fillStepOne(page, { name: "Nia Nowasher", email, equipment: "no" });
  await expect(page.getByTestId("start-not-eligible")).toContainText("you need a washer and dryer at home");
  await expect(page).toHaveURL(/\/apply$/);
  expect(await rowFor(email)).toBeNull();

  // Missing answers are explained in plain words.
  await page.goto("/apply");
  await page.getByTestId("start-form").getByRole("button", { name: "Start my application" }).click();
  await expect(page.getByText("Please enter your full name.")).toBeVisible();
  await expect(page.getByText("Please answer the washer and dryer question.")).toBeVisible();

  // Step 2 never opens without the applicant's own link.
  await page.goto("/apply/finish");
  await expect(page.getByTestId("finish-invalid")).toBeVisible();
  await page.goto("/apply/finish?r=00000000-0000-4000-8000-000000000000&c=00000000000000000000000000000000");
  await expect(page.getByTestId("finish-invalid")).toBeVisible();
});

test("Two-step application: Spanish from a Spanish ad link, and starting twice emails the link again", async ({ page, context }) => {
  const email = uniqueEmail("s25-es");
  await page.goto("/apply?src=fb-ad-es");
  expect((await context.cookies()).find((c) => c.name === "lang")?.value).toBe("es");
  await expect(page.getByText("Paso 1 de 2. Toma como 1 minuto. Después agrega sus documentos.").first()).toBeVisible();
  const form = page.getByTestId("start-form");
  await form.locator('[name="name"]').fill("Elsa Ejemplo");
  await form.locator('[name="phone"]').fill("7025550144");
  await form.locator('[name="email"]').fill(email);
  await form.locator('[name="zip"]').fill("89101");
  await form.locator('input[name="has_equipment"][value="yes"]').check();
  await form.locator('input[name="has_car"][value="yes"]').check();
  await form.locator('input[name="confirm_age"]').check();
  await form.locator('input[name="agree_terms"]').check();
  await form.getByRole("button", { name: "Comenzar mi solicitud" }).click();
  await expect(page.getByTestId("finish-screen")).toHaveText("Pantalla 1 de 2");
  const mail = await latestEmail(email, { template: "application-finish" });
  expect(mail.subject).toBe("Termine su solicitud de Linen Concierge");
  expect(extractLink(mail.body_text, "/apply/finish?r=")).toContain("lang=es");
  expect((await rowFor(email))?.channel).toBe("fb-ad-es");

  // The same email again: nothing new is saved, the link is emailed again, and the page says to check email.
  const since = new Date();
  await page.goto("/apply");
  await form.locator('[name="name"]').fill("Elsa Ejemplo");
  await form.locator('[name="phone"]').fill("7025550144");
  await form.locator('[name="email"]').fill(email);
  await form.locator('[name="zip"]').fill("89101");
  await form.locator('input[name="has_equipment"][value="yes"]').check();
  await form.locator('input[name="has_car"][value="yes"]').check();
  await form.locator('input[name="confirm_age"]').check();
  await form.locator('input[name="agree_terms"]').check();
  await form.getByRole("button", { name: "Comenzar mi solicitud" }).click();
  await expect(page.getByTestId("apply-started")).toBeVisible();
  await latestEmail(email, { template: "application-finish", since });
  const { data: rows } = await service().from("runners").select("id").eq("email", email);
  expect(rows).toHaveLength(1);
});

test("Two-step application: admin sees who started, cannot approve them, and reminders go out twice then stop", async ({ page, request }) => {
  const email = uniqueEmail("s25-remind");
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const { data: seeded, error } = await service()
    .from("runners")
    .insert({
      name: "Rita Reminder",
      email,
      phone: "7025550155",
      home_address: { zip: "89101" },
      agreements: { confirm_age: hoursAgo(25), terms_and_privacy: hoursAgo(25), application_step: "started", finish_reminders: 0 },
      status: "needs_info",
      channel: "craigslist",
      created_at: hoursAgo(25),
    })
    .select("id")
    .single();
  if (error || !seeded) throw new Error(`seed failed: ${error?.message}`);

  const runCron = async () => {
    const res = await request.get("/api/cron/unaccepted-orders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    expect(res.status()).toBe(200);
  };
  const reminders = async () => {
    const { data } = await service().from("email_log").select("id").eq("template", "application-finish-reminder").eq("related_runner_id", seeded.id);
    return data?.length ?? 0;
  };

  // 25 hours after step 1: the first reminder, once.
  await runCron();
  expect(await reminders()).toBe(1);
  await runCron();
  expect(await reminders()).toBe(1);
  const mail = await latestEmail(email, { template: "application-finish-reminder" });
  expect(mail.subject).toBe("Reminder: finish your Linen Concierge application");
  expect(extractLink(mail.body_text, "/apply/finish?r=")).toContain(seeded.id);

  // 73 hours after step 1: the second and last reminder.
  await service().from("runners").update({ created_at: hoursAgo(73) }).eq("id", seeded.id);
  await runCron();
  expect(await reminders()).toBe(2);
  await service().from("runners").update({ created_at: hoursAgo(300) }).eq("id", seeded.id);
  await runCron();
  expect(await reminders()).toBe(2);

  // Admin: listed under "Started, not finished", not under "Needs review", and cannot be approved.
  await signInAsAdmin(page);
  await page.goto("/admin/applications?filter=started");
  const item = page.getByRole("link", { name: new RegExp(email) });
  await expect(item).toBeVisible();
  await expect(item.getByTestId("started-badge")).toBeVisible();
  await page.goto("/admin/applications");
  await expect(page.getByRole("link", { name: new RegExp(email) })).toHaveCount(0);
  await page.goto(`/admin/applications/${seeded.id}`);
  await expect(page.getByTestId("started-notice")).toContainText("Started, not finished");
  // A step 1 person has nothing to approve: the page offers Call, Text and "Email their link again" instead.
  await expect(page.getByRole("button", { name: "Approve and email sign-in link" })).toHaveCount(0);
  const contact = page.getByTestId("contact-box");
  await expect(contact.getByRole("link", { name: "Call" })).toHaveAttribute("href", /^tel:/);
  await expect(contact.getByRole("link", { name: "Text" })).toHaveAttribute("href", /^sms:/);
  const finishMails = async () => {
    const { data } = await service().from("email_log").select("id").eq("template", "application-finish").eq("related_runner_id", seeded.id);
    return data?.length ?? 0;
  };
  const mailsBefore = await finishMails();
  await contact.getByRole("button", { name: "Email their link again" }).click();
  await expect.poll(finishMails).toBe(mailsBefore + 1);
  expect((await rowFor(email))?.status).toBe("needs_info");

  // Turning a person down is tucked away, needs the "Yes, I am sure" box, and can be undone.
  await page.goto(`/admin/applications/${seeded.id}`);
  const reject = page.getByTestId("reject-box");
  await expect(reject.getByRole("button", { name: "Turn down and email them" })).toBeHidden();
  await reject.locator("summary").click();
  await reject.getByRole("button", { name: "Turn down and email them" }).click();
  expect((await rowFor(email))?.status).toBe("needs_info");
  await reject.locator('input[name="sure"]').check();
  await reject.getByRole("button", { name: "Turn down and email them" }).click();
  await expect.poll(async () => (await rowFor(email))?.status).toBe("rejected");

  await page.goto(`/admin/applications/${seeded.id}`);
  await expect(page.getByTestId("reject-box")).toHaveCount(0);
  await page.getByTestId("undo-box").getByRole("button", { name: "Undo. Open it again" }).click();
  await expect.poll(async () => (await rowFor(email))?.status).toBe("needs_info");
  await expect.poll(finishMails).toBe(mailsBefore + 2);
});
