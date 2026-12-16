import { NextResponse } from "next/server";
import { loadAvailableOrders } from "@/app/runner/available-data";

export const dynamic = "force-dynamic";

/** Available orders for the signed-in approved Runner. Polled every 30 seconds by the dashboard. */
export async function GET() {
  try {
    const result = await loadAvailableOrders();
    if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status });
    return NextResponse.json({ orders: result.orders }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load orders." }, { status: 500 });
  }
}
