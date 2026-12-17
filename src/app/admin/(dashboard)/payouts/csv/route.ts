import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { invoiceNumber } from "@/lib/order-notifications";
import { normalizePeriodStart, periodForDate } from "@/lib/payouts";
import { loadWeekTransfers, STATE_LABEL } from "../report";

function cell(v: string | number | null | undefined) {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote every cell; neutralize spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The week's Linen Concierge transfers as CSV (one row per order). */
export async function GET(request: NextRequest) {
  await requireAdmin();
  const start = normalizePeriodStart(request.nextUrl.searchParams.get("period"));
  if (!start) return NextResponse.json({ error: "period is required (YYYY-MM-DD)" }, { status: 400 });
  const period = periodForDate(start);
  const rows = await loadWeekTransfers(period);
  const header = ["period_start", "period_end", "order", "order_status", "runner", "email", "amount", "invoice_status", "transfer_status", "stripe_transfer_id", "transferred_at", "reason"];
  const lines = rows.map((r) =>
    [period.start, period.end, invoiceNumber(r.orderId), r.orderStatus, r.runnerName, r.runnerEmail, (r.amountCents / 100).toFixed(2), r.invoiceStatus, STATE_LABEL[r.state], r.stripeTransferId, r.transferredAt, r.reason]
      .map(cell)
      .join(","),
  );
  const csv = [header.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="transfers-${period.start}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
