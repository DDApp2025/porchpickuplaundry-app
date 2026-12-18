import "server-only";
import { getT } from "@/i18n/server";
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
};

export type AvailableResult =
  | { ok: true; orders: AvailableOrder[] }
  | { ok: false; status: 401 | 403; message: string };

/**
 * Pending orders in the signed-in Linen Concierge's service ZIPs. Reads through the Linen Concierge's own session,
 * so Row Level Security applies on top of the explicit filters.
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
    .select("id, status, service_zips")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!runner || runner.status !== "approved") {
    return { ok: false, status: 403, message: t("onlyApproved") };
  }
  if (!runner.service_zips.length) return { ok: true, orders: [] };

  const { data, error } = await supabase
    .from("orders")
    .select("id, zip, pickup_date, window, estimated_bags, rush, runner_payout_cents")
    .eq("status", "pending")
    .is("runner_id", null)
    .in("zip", runner.service_zips)
    .order("pickup_date", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw new Error(error.message);

  return {
    ok: true,
    orders: (data ?? []).map((o) => ({ ...o, area: areaForZip(o.zip) })),
  };
}
