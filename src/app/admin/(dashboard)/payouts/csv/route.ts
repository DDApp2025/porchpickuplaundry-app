import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { invoiceNumber } from "@/lib/order-notifications";
import { normalizePeriodStart, periodForDate } from "@/lib/payouts";
import { loadWeekTips, loadWeekTransfers, loadYearTotals, STATE_LABEL } from "../report";

function cell(v: string | number | null | undefined) {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote every cell; neutralize spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csvResponse(header: string[], rows: (string | number | null | undefined)[][], filename: string) {
  const csv = [header.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n") + "\r\n";
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" },
  });
}

/**
 * The week's Linen Concierge transfers as CSV (one row per order, then one row per tip), or with ?year=YYYY each
 * Linen Concierge's yearly totals for tax forms (order pay, tips, total).
 */
export async function GET(request: NextRequest) {
  await requireAdmin();
  const yearParam = request.nextUrl.searchParams.get("year");
  if (yearParam !== null) {
    if (!/^\d{4}$/.test(yearParam)) return NextResponse.json({ error: "year must be YYYY" }, { status: 400 });
    const year = Number(yearParam);
    const totals = await loadYearTotals(year);
    return csvResponse(
      // Sent through Stripe in the year, by the date each transfer was sent, less reversals.
      ["year", "runner", "email", "order_pay_sent", "tips_sent", "total_sent"],
      totals.map((r) => [year, r.runnerName, r.runnerEmail, (r.orderPayCents / 100).toFixed(2), (r.tipsCents / 100).toFixed(2), ((r.orderPayCents + r.tipsCents) / 100).toFixed(2)]),
      `linen-concierge-totals-${year}.csv`,
    );
  }
  const start = normalizePeriodStart(request.nextUrl.searchParams.get("period"));
  if (!start) return NextResponse.json({ error: "period is required (YYYY-MM-DD)" }, { status: 400 });
  const period = periodForDate(start);
  const [rows, tips] = await Promise.all([loadWeekTransfers(period), loadWeekTips(period)]);
  const header = ["period_start", "period_end", "kind", "order", "order_status", "runner", "email", "amount", "invoice_status", "transfer_status", "stripe_transfer_id", "transferred_at", "reason"];
  const lines: (string | number | null | undefined)[][] = [
    ...rows.map((r) => [period.start, period.end, "order pay", invoiceNumber(r.orderId), r.orderStatus, r.runnerName, r.runnerEmail, (r.amountCents / 100).toFixed(2), r.invoiceStatus, STATE_LABEL[r.state], r.stripeTransferId, r.transferredAt, r.reason]),
    ...tips.map((t) => [period.start, period.end, "tip", invoiceNumber(t.orderId), "", t.runnerName, t.runnerEmail, (t.amountCents / 100).toFixed(2), "", t.transferStatus, t.stripeTransferId, "", t.reason]),
  ];
  return csvResponse(header, lines, `transfers-${period.start}.csv`);
}
