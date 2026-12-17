import "server-only";

import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
import { logRunnerEvent, setRunnerStatus } from "@/lib/runners";
import { normalizeZip } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

type RunnerStatus = Database["public"]["Enums"]["runner_status"];
const STATUSES: RunnerStatus[] = ["pending", "needs_info", "approved", "suspended", "rejected"];


export async function updateRunnerStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const runnerId = String(formData.get("runner_id") ?? "");
    const to = String(formData.get("status") ?? "") as RunnerStatus;
    const note = String(formData.get("note") ?? "").trim() || null;
    if (!runnerId || !STATUSES.includes(to)) fail("Choose a valid status.");
    const result = await setRunnerStatus(runnerId, profileId, to, note);
    if (result.ok) succeed("Runner status saved.");
    fail(result.message ?? "Could not save.");
  });
}

/**
 * Saves a Runner's exact service ZIPs. Accepts ZIPs separated by commas, spaces or new lines.
 * ZIPs the platform does not serve are kept but called out in the notice, so the admin can fix either side.
 */
export async function updateRunnerZipsAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const runnerId = String(formData.get("runner_id") ?? "");
    const raw = String(formData.get("zips") ?? "");
    const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    const invalid = tokens.filter((t) => !normalizeZip(t));
    if (invalid.length) {
      fail(`These are not 5 digit ZIP codes: ${invalid.slice(0, 8).join(", ")}`);
    }
    const zips = Array.from(new Set(tokens.map((t) => normalizeZip(t)!))).sort();
    if (!zips.length) fail("A Runner needs at least one ZIP code.");

    const supabase = createServiceClient();
    const { data: before } = await supabase.from("runners").select("service_zips").eq("id", runnerId).single();
    const { error } = await supabase.from("runners").update({ service_zips: zips }).eq("id", runnerId);
    if (error) fail(error.message);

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
    succeed(notice);
  });
}
