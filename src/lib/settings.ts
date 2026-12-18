import "server-only";
import type { SpecialtyKind } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";

export type AppSettings = {
  platform_fee_pct: number;
  per_bag_cents: number;
  /** Rush adds this percent of the subtotal (100: Rush is double the regular price). */
  rush_pct: number;
  min_bags: number;
  late_cancel_fee_cents: number;
  late_cancel_runner_cents: number;
  comforter_cents: number;
  dog_bed_cents: number;
  large_blanket_cents: number;
  launch_runner_threshold: number;
  service_area_zips: string[];
  admin_emails: string[];
  launch_ready: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  platform_fee_pct: 10,
  per_bag_cents: 1799,
  rush_pct: 100,
  min_bags: 2,
  late_cancel_fee_cents: 1000,
  late_cancel_runner_cents: 700,
  comforter_cents: 3000,
  dog_bed_cents: 2000,
  large_blanket_cents: 1500,
  launch_runner_threshold: 3,
  service_area_zips: [],
  admin_emails: [],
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

/** Current specialty item prices by kind. */
export function specialtyPrices(settings: Pick<AppSettings, "comforter_cents" | "dog_bed_cents" | "large_blanket_cents">): Record<SpecialtyKind, number> {
  return { comforter: settings.comforter_cents, dog_bed: settings.dog_bed_cents, large_blanket: settings.large_blanket_cents };
}

export function isAdminEmail(settings: AppSettings, email: string | null | undefined): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  return settings.admin_emails.some((a) => a.trim().toLowerCase() === e);
}
