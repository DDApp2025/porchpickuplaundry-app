import "server-only";
import { getT } from "@/i18n/server";
import { homeZipOf, milesBetweenZips, splitByDistance } from "@/lib/distance";
import { areaForZip } from "@/lib/service-areas";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/** What a Linen Concierge sees about an order before accepting it: no customer name, phone or street. */
export type AvailableOrder = {
  id: string;
  area: string;
  zip: string;
  pickup_date: string;
  window: "am" | "pm";
  estimated_bags: number;
  /** The customer chose Rush service (its booked Rush percent, included in runner_payout_cents). */
  rush: boolean;
  runner_payout_cents: number;
  /** Straight-line miles from the Linen Concierge's home ZIP to the pickup ZIP, or null when unknown. */
  miles: number | null;
};

export type AvailableResult =
  | { ok: true; within: AvailableOrder[]; outside: AvailableOrder[]; travelMiles: number }
  | { ok: false; status: 401 | 403; message: string };

/**
 * Every open order for the signed-in approved Linen Concierge: those within their travel distance first (nearest
 * first), then those outside it (still acceptable). Loaded by the server with only the columns a Linen Concierge
 * may see before accepting; Row Level Security does not let Linen Concierges read other pending orders directly.
 */
export async function loadAvailableOrders(): Promise<AvailableResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const t = await getT("runner");
  if (!user) return { ok: false, status: 401, message: t("signIn") };

  const service = createServiceClient();
  const { data: runner } = await service
    .from("runners")
    .select("id, status, travel_miles, home_address")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!runner || runner.status !== "approved") {
    return { ok: false, status: 403, message: t("onlyApproved") };
  }

  const { data, error } = await service
    .from("orders")
    .select("id, zip, pickup_date, window, estimated_bags, rush, runner_payout_cents")
    .eq("status", "pending")
    .is("runner_id", null)
    .order("pickup_date", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);

  const homeZip = homeZipOf(runner.home_address);
  const orders: AvailableOrder[] = (data ?? []).map((o) => ({
    ...o,
    area: areaForZip(o.zip),
    miles: milesBetweenZips(homeZip, o.zip),
  }));
  const { within, outside } = splitByDistance(orders, runner.travel_miles);
  return { ok: true, within, outside, travelMiles: runner.travel_miles };
}
