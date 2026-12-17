import { NextResponse } from "next/server";
import { loadAvailableOrders } from "@/app/runner/available-data";
import { getT } from "@/i18n/server";

export const dynamic = "force-dynamic";

/** Available orders for the signed-in approved Runner. Polled every 30 seconds by the dashboard. */
export async function GET() {
  try {
    const result = await loadAvailableOrders();
    if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status });
    return NextResponse.json({ orders: result.orders }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    const t = await getT("runner");
    return NextResponse.json({ error: t("loadFailed") }, { status: 500 });
  }
}
