import { NextResponse, type NextRequest } from "next/server";
import { alertAdminsLateRushOrders, alertAdminsUnacceptedOrders } from "@/lib/admin-alerts";
import { isCronAuthorized } from "@/lib/cron";

export const dynamic = "force-dynamic";

/**
 * Emails all admins about orders that no Runner has accepted for 2 hours. Called every 15 minutes by the
 * GitHub Actions workflow .github/workflows/scheduled-alerts.yml (Vercel's free plan runs cron only once a
 * day, which is too slow for a 2 hour alert). Each order is alerted once per time it is open to Runners.
 * The same run emails admins once about each Rush order not delivered by 8 PM on its pickup day.
 */
async function run(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const now = new Date();
    const result = await alertAdminsUnacceptedOrders(now);
    const late = await alertAdminsLateRushOrders(now);
    return NextResponse.json(
      { ok: true, checked: result.checked, alerted: result.alerted.length, rushLate: late.alerted.length },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[cron:unaccepted-orders]", e);
    return NextResponse.json({ ok: false, error: "Check failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
