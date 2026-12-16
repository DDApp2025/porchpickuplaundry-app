import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { normalizePeriodStart, periodForDate } from "@/lib/payouts";
import { loadPayoutReport } from "../report";

function cell(v: string | number | null | undefined) {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote every cell; neutralize spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  await requireAdmin();
  const start = normalizePeriodStart(request.nextUrl.searchParams.get("period"));
  if (!start) return NextResponse.json({ error: "period is required (YYYY-MM-DD)" }, { status: 400 });
  const period = periodForDate(start);
  const rows = await loadPayoutReport(period.start);
  const header = ["period_start", "period_end", "runner", "email", "payout_method", "payout_handle", "orders", "amount", "status", "paid_method", "reference", "paid_at"];
  const lines = rows.map((r) =>
    [period.start, period.end, r.runnerName, r.runnerEmail, r.payoutMethod, r.payoutHandle, r.orderCount, (r.amountCents / 100).toFixed(2), r.status, r.method, r.reference, r.paidAt]
      .map(cell)
      .join(","),
  );
  const csv = [header.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payouts-${period.start}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
