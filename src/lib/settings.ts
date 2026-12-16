import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export type AppSettings = {
  platform_fee_pct: number;
  per_bag_cents: number;
  min_bags: number;
  under_minimum_fee_cents: number;
  late_cancel_fee_cents: number;
  late_cancel_runner_cents: number;
  launch_runner_threshold: number;
  service_area_zips: string[];
  admin_emails: string[];
  payment_zelle: string;
  payment_venmo: string;
  launch_ready: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  platform_fee_pct: 11,
  per_bag_cents: 3500,
  min_bags: 2,
  under_minimum_fee_cents: 1000,
  late_cancel_fee_cents: 1000,
  late_cancel_runner_cents: 700,
  launch_runner_threshold: 3,
  service_area_zips: [],
  admin_emails: [],
  payment_zelle: "payments@porchpickuplaundry.com",
  payment_venmo: "@PorchPickupLaundry",
  launch_ready: false,
};

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[];

/** Reads every setting with the service role. Missing keys fall back to defaults. */
export async function getSettings(): Promise<AppSettings> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("settings").select("key, value");
  if (error) throw new Error(`Could not load settings: ${error.message}`);

  const result: AppSettings = { ...DEFAULT_SETTINGS };
  for (const row of data ?? []) {
    if (row.key in result) {
      (result as Record<string, unknown>)[row.key] = row.value;
    }
  }
  return result;
}

export async function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("settings")
    .upsert({ key, value: value as never }, { onConflict: "key" });
  if (error) throw new Error(`Could not save setting ${key}: ${error.message}`);
}

export function isAdminEmail(settings: AppSettings, email: string | null | undefined): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  return settings.admin_emails.some((a) => a.trim().toLowerCase() === e);
}
