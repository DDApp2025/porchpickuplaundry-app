"use server";

import { createElement } from "react";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/send";
import { normalizePeriodStart, periodForDate, periodLabel } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { firstName } from "@/lib/runners";
import { createServiceClient } from "@/lib/supabase/service";
import RunnerWeeklyPayoutSent from "@/emails/runner-weekly-payout-sent";
import { generatePayoutReport } from "./report";

function back(period: string, query: string): never {
  revalidatePath("/admin/payouts");
  revalidatePath("/admin");
  redirect(`/admin/payouts?period=${period}&${query}`);
}

export async function generateReportAction(formData: FormData) {
  await requireAdmin();
  const period = normalizePeriodStart(String(formData.get("period") ?? ""));
  if (!period) redirect(`/admin/payouts?error=${encodeURIComponent("Pick a week first.")}`);
  let query: string;
  try {
    const r = await generatePayoutReport(period);
    const parts = [
      r.orders ? `Added ${r.orders} order${r.orders === 1 ? "" : "s"} for ${r.runners} Runner${r.runners === 1 ? "" : "s"}.` : "No new earnings to add for this week.",
    ];
    if (r.skippedPaid) parts.push(`${r.skippedPaid} order${r.skippedPaid === 1 ? " was" : "s were"} left out because that Runner's payout is already marked paid. Pay those by hand.`);
    query = `notice=${encodeURIComponent(parts.join(" "))}`;
  } catch (e) {
    query = `error=${encodeURIComponent(e instanceof Error ? e.message : "Could not build the report.")}`;
  }
  back(period, query);
}

export async function markPayoutPaidAction(formData: FormData) {
  await requireAdmin();
  const payoutId = String(formData.get("payout_id") ?? "");
  const period = normalizePeriodStart(String(formData.get("period") ?? "")) ?? "";
  const method = String(formData.get("method") ?? "");
  const reference = String(formData.get("reference") ?? "").trim();
  if (method !== "zelle" && method !== "venmo") back(period, `error=${encodeURIComponent("Choose Zelle or Venmo.")}`);
  if (!reference) back(period, `error=${encodeURIComponent("Enter the payment reference or confirmation number.")}`);

  const supabase = createServiceClient();
  const { data: payout, error } = await supabase
    .from("payouts")
    .update({ status: "paid", method, reference: reference.slice(0, 120), paid_at: new Date().toISOString() })
    .eq("id", payoutId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();
  if (error) back(period, `error=${encodeURIComponent(error.message)}`);
  if (!payout) back(period, `error=${encodeURIComponent("That payout is already paid or no longer exists.")}`);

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
  back(payout.period_start, `notice=${encodeURIComponent(`Marked paid. ${runner?.name ?? "The Runner"} was emailed.`)}`);
}
