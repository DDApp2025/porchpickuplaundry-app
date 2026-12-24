import { expect, test } from "@playwright/test";
import { extractLink, latestEmail, service, signInAsAdmin, submitRunnerApplication, uniqueEmail } from "./helpers";

test("Session 2: Linen Concierge applies, admin reviews documents and approves", async ({ page }) => {
  const email = uniqueEmail("s2-runner");
  const name = "Sam Applicant";

  await submitRunnerApplication(page, { name, email });
  const received = await latestEmail(email, { template: "application-received" });
  expect(received.subject).toContain("received");

  await signInAsAdmin(page);
  await page.goto("/admin/applications");
  await page.getByRole("link", { name: new RegExp(email) }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByTestId("documents").locator("figure")).toHaveCount(4);

  await page.getByRole("button", { name: "Approve and email sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("Approved");

  const approved = await latestEmail(email, { template: "application-approved" });
  expect(extractLink(approved.body_text)).toContain("/auth/verify?token=");

  const { data } = await service().from("runners").select("status").eq("email", email).single();
  expect(data?.status).toBe("approved");
});

test("Session 2: unsafe uploads are refused", async ({ page }) => {
  await page.goto("/apply?full=1");
  await page.locator('input[name="doc_drivers_license"]').setInputFiles({ name: "license.exe.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]) });
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByText("That file name looks unsafe")).toBeVisible();
});
