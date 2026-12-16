"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { logRunnerEvent, setRunnerStatus } from "@/lib/runners";
import { normalizeZip } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

type RunnerStatus = Database["public"]["Enums"]["runner_status"];
const STATUSES: RunnerStatus[] = ["pending", "needs_info", "approved", "suspended", "rejected"];

function back(formData: FormData, query: string) {
  const ret = String(formData.get("return_to") ?? "/admin/runners");
  const base = ret.startsWith("/admin/runners") ? ret : "/admin/runners";
  const sep = base.includes("?") ? "&" : "?";
  revalidatePath("/admin/runners");
  revalidatePath("/admin");
  redirect(`${base}${sep}${query}`);
}

export async function updateRunnerStatusAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const runnerId = String(formData.get("runner_id") ?? "");
  const to = String(formData.get("status") ?? "") as RunnerStatus;
  const note = String(formData.get("note") ?? "").trim() || null;
  if (!runnerId || !STATUSES.includes(to)) back(formData, `error=${encodeURIComponent("Choose a valid status.")}`);
  const result = await setRunnerStatus(runnerId, profileId, to, note);
  back(
    formData,
    result.ok ? `notice=${encodeURIComponent("Runner status saved.")}` : `error=${encodeURIComponent(result.message ?? "Could not save.")}`,
  );
}

/**
 * Saves a Runner's exact service ZIPs. Accepts ZIPs separated by commas, spaces or new lines.
 * ZIPs the platform does not serve are kept but called out in the notice, so the admin can fix either side.
 */
export async function updateRunnerZipsAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const runnerId = String(formData.get("runner_id") ?? "");
  const raw = String(formData.get("zips") ?? "");
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const invalid = tokens.filter((t) => !normalizeZip(t));
  if (invalid.length) {
    back(formData, `error=${encodeURIComponent(`These are not 5 digit ZIP codes: ${invalid.slice(0, 8).join(", ")}`)}`);
  }
  const zips = Array.from(new Set(tokens.map((t) => normalizeZip(t)!))).sort();
  if (!zips.length) back(formData, `error=${encodeURIComponent("A Runner needs at least one ZIP code.")}`);

  const supabase = createServiceClient();
  const { data: before } = await supabase.from("runners").select("service_zips").eq("id", runnerId).single();
  const { error } = await supabase.from("runners").update({ service_zips: zips }).eq("id", runnerId);
  if (error) back(formData, `error=${encodeURIComponent(error.message)}`);

  const prev = new Set(before?.service_zips ?? []);
  const added = zips.filter((z) => !prev.has(z));
  const removed = [...prev].filter((z) => !zips.includes(z));
  await logRunnerEvent({
    runnerId,
    eventType: "service_area_changed",
    note: `Added: ${added.join(", ") || "none"}. Removed: ${removed.join(", ") || "none"}.`,
    actorId: profileId,
  });

  const served = new Set((await getSettings()).service_area_zips);
  const outside = zips.filter((z) => !served.has(z));
  const notice = outside.length
    ? `Service area saved. Note: ${outside.join(", ")} ${outside.length === 1 ? "is" : "are"} not in the platform service area, so no orders will come from ${outside.length === 1 ? "it" : "them"} until added in Settings.`
    : "Service area saved.";
  back(formData, `notice=${encodeURIComponent(notice)}`);
}
