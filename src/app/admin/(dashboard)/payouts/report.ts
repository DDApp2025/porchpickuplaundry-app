import "server-only";
import { periodForDate, type PayoutPeriod } from "@/lib/payouts";
import { createServiceClient } from "@/lib/supabase/service";

type EarnedOrder = { id: string; runner_id: string; total_cents: number; runner_payout_cents: number };

/**
 * Orders that earned a Runner money in the period and are not in any payout yet:
 * delivered or completed orders delivered in the period, plus canceled or no-show orders whose
 * late fee gave the Runner a share, canceled in the period.
 */
export async function unreportedEarnings(period: PayoutPeriod): Promise<EarnedOrder[]> {
  const supabase = createServiceClient();
  const from = period.startUtc.toISOString();
  const to = period.endUtc.toISOString();
  const [delivered, fees] = await Promise.all([
    supabase
      .from("orders")
      .select("id, runner_id, total_cents, runner_payout_cents")
      .not("runner_id", "is", null)
      .in("status", ["delivered", "completed"])
      .gte("delivered_at", from)
      .lt("delivered_at", to),
    supabase
      .from("orders")
      .select("id, runner_id, total_cents, runner_payout_cents")
      .not("runner_id", "is", null)
      .in("status", ["canceled", "no_show"])
      .gt("runner_payout_cents", 0)
      .gte("canceled_at", from)
      .lt("canceled_at", to),
  ]);
  if (delivered.error) throw new Error(delivered.error.message);
  if (fees.error) throw new Error(fees.error.message);
  const all = [...(delivered.data ?? []), ...(fees.data ?? [])].filter((o): o is EarnedOrder => Boolean(o.runner_id));
  if (!all.length) return [];

  const { data: lines, error } = await supabase.from("payout_lines").select("order_id").in("order_id", all.map((o) => o.id));
  if (error) throw new Error(error.message);
  const done = new Set((lines ?? []).map((l) => l.order_id));
  return all.filter((o) => !done.has(o.id));
}

export type GenerateResult = { runners: number; orders: number; skippedPaid: number };

/**
 * Builds or tops up the payout report for a Sunday to Saturday period: one payouts row per Runner
 * (reused while still pending) with a payout_lines row per earned order. Orders already in a payout are
 * never added twice (payout_lines.order_id is unique). If a Runner's payout for the period is already
 * marked paid, late-arriving orders are left out and counted in skippedPaid so they can be handled by hand.
 */
export async function generatePayoutReport(periodStart: string): Promise<GenerateResult> {
  const period = periodForDate(periodStart);
  const supabase = createServiceClient();
  const earned = await unreportedEarnings(period);

  const byRunner = new Map<string, EarnedOrder[]>();
  for (const o of earned) byRunner.set(o.runner_id, [...(byRunner.get(o.runner_id) ?? []), o]);

  let runners = 0;
  let orders = 0;
  let skippedPaid = 0;
  for (const [runnerId, list] of byRunner) {
    const { data: runner } = await supabase.from("runners").select("payout_method").eq("id", runnerId).maybeSingle();
    let { data: payout } = await supabase
      .from("payouts")
      .select("*")
      .eq("runner_id", runnerId)
      .eq("period_start", period.start)
      .maybeSingle();
    if (payout?.status === "paid") {
      skippedPaid += list.length;
      continue;
    }
    if (!payout) {
      const { data: created, error } = await supabase
        .from("payouts")
        .insert({ runner_id: runnerId, period_start: period.start, period_end: period.end, amount_cents: 0, status: "pending", method: runner?.payout_method ?? null })
        .select("*")
        .single();
      if (error || !created) throw new Error(error?.message ?? "Could not create payout");
      payout = created;
    }

    const { error: lineError } = await supabase.from("payout_lines").insert(
      list.map((o) => ({ payout_id: payout!.id, order_id: o.id, order_total_cents: o.total_cents, runner_share_cents: o.runner_payout_cents })),
    );
    if (lineError) throw new Error(lineError.message);

    const { data: allLines } = await supabase.from("payout_lines").select("runner_share_cents").eq("payout_id", payout.id);
    const amount = (allLines ?? []).reduce((acc, l) => acc + l.runner_share_cents, 0);
    await supabase.from("payouts").update({ amount_cents: amount }).eq("id", payout.id);
    runners += 1;
    orders += list.length;
  }
  return { runners, orders, skippedPaid };
}

export type ReportRow = {
  payoutId: string;
  runnerId: string;
  runnerName: string;
  runnerEmail: string;
  payoutMethod: string | null;
  payoutHandle: string | null;
  orderCount: number;
  amountCents: number;
  status: "pending" | "paid";
  method: string | null;
  reference: string | null;
  paidAt: string | null;
};

export async function loadPayoutReport(periodStart: string): Promise<ReportRow[]> {
  const supabase = createServiceClient();
  const { data: payouts, error } = await supabase.from("payouts").select("*").eq("period_start", periodStart);
  if (error) throw new Error(error.message);
  if (!payouts?.length) return [];
  const runnerIds = payouts.map((p) => p.runner_id);
  const [{ data: runners }, { data: lines }] = await Promise.all([
    supabase.from("runners").select("id, name, email, payout_method, payout_handle").in("id", runnerIds),
    supabase.from("payout_lines").select("payout_id").in("payout_id", payouts.map((p) => p.id)),
  ]);
  const runnerById = new Map((runners ?? []).map((r) => [r.id, r]));
  const counts = new Map<string, number>();
  for (const l of lines ?? []) counts.set(l.payout_id, (counts.get(l.payout_id) ?? 0) + 1);

  return payouts
    .map((p) => {
      const r = runnerById.get(p.runner_id);
      return {
        payoutId: p.id,
        runnerId: p.runner_id,
        runnerName: r?.name ?? "Unknown Runner",
        runnerEmail: r?.email ?? "",
        payoutMethod: r?.payout_method ?? null,
        payoutHandle: r?.payout_handle ?? null,
        orderCount: counts.get(p.id) ?? 0,
        amountCents: p.amount_cents,
        status: p.status,
        method: p.method,
        reference: p.reference,
        paidAt: p.paid_at,
      };
    })
    .sort((a, b) => a.runnerName.localeCompare(b.runnerName));
}
