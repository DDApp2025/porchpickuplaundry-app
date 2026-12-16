"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { refreshLaunchReady } from "@/lib/runners";
import { normalizeZip } from "@/lib/service-areas";
import { getSettings, setSetting, type AppSettings } from "@/lib/settings";

function fail(message: string): never {
  redirect(`/admin/settings?error=${encodeURIComponent(message)}`);
}

function dollarsToCents(label: string, raw: FormDataEntryValue | null, { min = 0, max = 100_000 } = {}): number {
  const s = String(raw ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) fail(`${label}: enter a dollar amount like 35 or 35.00.`);
  const cents = Math.round(Number(s) * 100);
  if (cents < min || cents > max) fail(`${label} is out of range.`);
  return cents;
}

function wholeNumber(label: string, raw: FormDataEntryValue | null, min: number, max: number): number {
  const s = String(raw ?? "").trim();
  if (!/^\d+$/.test(s)) fail(`${label}: enter a whole number.`);
  const n = Number(s);
  if (n < min || n > max) fail(`${label} must be between ${min} and ${max}.`);
  return n;
}

function splitList(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? "")
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export async function saveSettingsAction(formData: FormData) {
  const { email: myEmail } = await requireAdmin();

  const platformFeePct = wholeNumber("Platform fee percent", formData.get("platform_fee_pct"), 0, 50);
  const perBag = dollarsToCents("Price per bag", formData.get("per_bag"), { min: 100 });
  const minBags = wholeNumber("Minimum bags", formData.get("min_bags"), 1, 10);
  const underMin = dollarsToCents("Under minimum delivery fee", formData.get("under_minimum_fee"));
  const lateFee = dollarsToCents("Late cancel fee", formData.get("late_cancel_fee"));
  const lateRunner = dollarsToCents("Runner share of the late cancel fee", formData.get("late_cancel_runner"));
  if (lateRunner > lateFee) fail("The Runner share of the late cancel fee cannot be more than the fee.");
  const threshold = wholeNumber("Runners needed to launch", formData.get("launch_runner_threshold"), 1, 100);

  const zipTokens = splitList(formData.get("service_area_zips"));
  const badZips = zipTokens.filter((t) => !normalizeZip(t));
  if (badZips.length) fail(`These are not 5 digit ZIP codes: ${badZips.slice(0, 8).join(", ")}`);
  const zips = Array.from(new Set(zipTokens.map((t) => normalizeZip(t)!))).sort();
  if (!zips.length) fail("The service area needs at least one ZIP code.");

  const emailTokens = splitList(formData.get("admin_emails")).map((e) => e.toLowerCase());
  const badEmails = emailTokens.filter((e) => !z.string().email().safeParse(e).success);
  if (badEmails.length) fail(`These are not valid emails: ${badEmails.slice(0, 5).join(", ")}`);
  const admins = Array.from(new Set(emailTokens));
  if (!admins.length) fail("Keep at least one admin email.");
  if (myEmail && !admins.includes(myEmail.toLowerCase())) fail("You cannot remove your own email from the admin list.");

  const zelle = String(formData.get("payment_zelle") ?? "").trim();
  const venmo = String(formData.get("payment_venmo") ?? "").trim();
  if (!zelle || zelle.length > 120) fail("Enter the Zelle email or phone customers should pay.");
  if (!/^@?[A-Za-z0-9_-]{2,40}$/.test(venmo)) fail("Enter the Venmo username, like @PorchPickupLaundry.");

  const before = await getSettings();
  const next: Partial<AppSettings> = {
    platform_fee_pct: platformFeePct,
    per_bag_cents: perBag,
    min_bags: minBags,
    under_minimum_fee_cents: underMin,
    late_cancel_fee_cents: lateFee,
    late_cancel_runner_cents: lateRunner,
    launch_runner_threshold: threshold,
    service_area_zips: zips,
    admin_emails: admins,
    payment_zelle: zelle,
    payment_venmo: venmo.startsWith("@") ? venmo : `@${venmo}`,
  };
  for (const [key, value] of Object.entries(next) as [keyof AppSettings, AppSettings[keyof AppSettings]][]) {
    if (JSON.stringify(before[key]) !== JSON.stringify(value)) {
      await setSetting(key, value as never);
    }
  }
  if (threshold !== before.launch_runner_threshold) await refreshLaunchReady();

  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  redirect(`/admin/settings?notice=${encodeURIComponent("Settings saved.")}`);
}
