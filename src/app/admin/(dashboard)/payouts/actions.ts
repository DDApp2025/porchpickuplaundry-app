import "server-only";

import { createElement } from "react";
import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/send";
import { normalizePeriodStart, periodForDate, periodLabel } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { firstName } from "@/lib/runners";
import { createServiceClient } from "@/lib/supabase/service";
import RunnerWeeklyPayoutSent from "@/emails/runner-weekly-payout-sent";
import { generatePayoutReport } from "./report";


/** The payouts view for a week, so the page shows the week the action worked on. */
function viewFor(period: string) {
  return period ? `/admin/payouts?period=${period}` : "/admin/payouts";
}

export async function generateReportAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin();
    const period = normalizePeriodStart(String(formData.get("period") ?? ""));
    if (!period) fail("Pick a week first.");
    let ok = true;
    let message: string;
    try {
      const r = await generatePayoutReport(period);
      const parts = [
        r.orders ? `Added ${r.orders} order${r.orders === 1 ? "" : "s"} for ${r.runners} Runner${r.runners === 1 ? "" : "s"}.` : "No new earnings to add for this week.",
      ];
      if (r.skippedPaid) parts.push(`${r.skippedPaid} order${r.skippedPaid === 1 ? " was" : "s were"} left out because that Runner's payout is already marked paid. Pay those by hand.`);
      message = parts.join(" ");
    } catch (e) {
      ok = false;
      message = e instanceof Error ? e.message : "Could not build the report.";
    }
    if (ok) succeed(message, viewFor(period));
    fail(message, viewFor(period));
  });
}

export async function markPayoutPaidAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin();
    const payoutId = String(formData.get("payout_id") ?? "");
    const method = String(formData.get("method") ?? "");
    const reference = String(formData.get("reference") ?? "").trim();
    if (method !== "zelle" && method !== "venmo") fail("Choose Zelle or Venmo.");
    if (!reference) fail("Enter the payment reference or confirmation number.");

    const supabase = createServiceClient();
    const { data: payout, error } = await supabase
      .from("payouts")
      .update({ status: "paid", method, reference: reference.slice(0, 120), paid_at: new Date().toISOString() })
      .eq("id", payoutId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) fail(error.message);
    if (!payout) fail("That payout is already paid or no longer exists.");

    const [{ data: runner }, { count }] = await Promise.all([
      supabase.from("runners").select("id, name, email").eq("id", payout.runner_id).single(),
      supabase.from("payout_lines").select("id", { count: "exact", head: true }).eq("payout_id", payout.id),
    ]);
    if (runner) {
      await sendEmail({
        to: runner.email,
        subject: `Your Porch Pickup Laundry payout of ${formatCents(payout.amount_cents)} is on its way`,
        template: "runner-weekly-payout-sent",
        relatedRunnerId: runner.id,
        react: createElement(RunnerWeeklyPayoutSent, {
          firstName: firstName(runner.name),
          periodLabel: periodLabel(periodForDate(payout.period_start)),
          amountFormatted: formatCents(payout.amount_cents),
          methodLabel: method === "zelle" ? "Zelle" : "Venmo",
          reference,
          orderCount: count ?? 0,
        }),
      });
    }
    succeed(`Marked paid. ${runner?.name ?? "The Runner"} was emailed.`, viewFor(payout.period_start));
  });
}
