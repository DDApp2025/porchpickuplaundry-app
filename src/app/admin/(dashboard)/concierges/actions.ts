import "server-only";

import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
import { logRunnerEvent, setRunnerStatus } from "@/lib/runners";
import { refreshRunnerStripe } from "@/lib/stripe-connect";
import { parseTravelMiles, TRAVEL_MILES_CHOICES } from "@/lib/distance";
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
    if (result.ok) succeed("Linen Concierge status saved.");
    fail(result.message ?? "Could not save.");
  });
}

/** "Refresh from Stripe": reads the Linen Concierge's Express account from Stripe and stores its status. */
export async function refreshRunnerStripeAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin();
    const runnerId = String(formData.get("runner_id") ?? "");
    let message: string;
    let ok = true;
    try {
      const result = await refreshRunnerStripe(runnerId);
      if (!result.ok) {
        ok = false;
        message = result.message;
      } else if (result.ready) {
        message = "Stripe status refreshed: Ready. This Linen Concierge can accept orders.";
      } else {
        const due = result.requirements.length;
        message = `Stripe status refreshed: not ready yet${due ? `, ${due} item${due === 1 ? "" : "s"} due (${result.requirements.slice(0, 5).join(", ")})` : ""}.`;
      }
    } catch (e) {
      ok = false;
      message = `Could not reach Stripe: ${e instanceof Error ? e.message : String(e)}`;
    }
    if (ok) succeed(message);
    fail(message);
  });
}

/**
 * Changes how far a Linen Concierge will travel for a pickup (3, 5, 10 or 15 miles from the ZIP of their home
 * address). Pickups farther away are still listed for them under "Outside your usual area".
 */
export async function updateRunnerTravelAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const runnerId = String(formData.get("runner_id") ?? "");
    const miles = parseTravelMiles(formData.get("travel_miles"));
    if (!miles) fail(`Choose ${TRAVEL_MILES_CHOICES.join(", ")} miles.`);

    const supabase = createServiceClient();
    const { data: before } = await supabase.from("runners").select("travel_miles").eq("id", runnerId).maybeSingle();
    if (!before) fail("Linen Concierge not found.");
    const { error } = await supabase.from("runners").update({ travel_miles: miles! }).eq("id", runnerId);
    if (error) fail(error.message);

    if (before!.travel_miles !== miles) {
      await logRunnerEvent({
        runnerId,
        eventType: "service_area_changed",
        note: `Travel distance changed by admin: ${before!.travel_miles} to ${miles} miles.`,
        actorId: profileId,
      });
    }
    succeed(`Travel distance saved: ${miles} miles.`);
  });
}
