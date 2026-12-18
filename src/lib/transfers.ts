import "server-only";
import { formatCents, orderPlatformFeePct } from "@/lib/pricing";
import Stripe from "stripe";
import { getStripe, isDefiniteStripeRefusal, isStripeConfigured } from "@/lib/stripe";
import {
  combineTransfers,
  decideTransfer,
  planTransferParts,
  STALE_PROCESSING_MS,
  transferIdempotencyKey,
  type TransferPart,
  type TransferSource,
} from "@/lib/stripe-logic";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

export type TransferOutcome =
  | { status: "skipped"; message: string }
  | { status: "pending"; message: string }
  | { status: "busy"; message: string }
  | { status: "transferred"; message: string; transferId: string }
  | { status: "failed"; message: string };

const orderLabel = (orderId: string) => `PPL-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

async function note(orderId: string, text: string, actorId: string | null) {
  const supabase = createServiceClient();
  const { error } = await supabase.from("order_events").insert({ order_id: orderId, event_type: "note", note: text, actor_id: actorId });
  if (error) console.error("[order_events] insert failed", error.message);
}

/**
 * Sends an order's Linen Concierge share to the Linen Concierge's Stripe account when the order is earned and paid
 * (see decideTransfer). Safe to call any number of times from anywhere:
 *   - each transfer part is a row (order_id, part) that is claimed ("processing") before Stripe is called;
 *   - each Stripe request carries an idempotency key (transfer-<order id>, then -p2, -p3 for later parts),
 *     so a repeat never pays twice;
 *   - a Linen Concierge whose Stripe account cannot receive money yet gets a "pending" row that is retried
 *     automatically when their account becomes ready, or by an admin on /admin/payouts.
 * Uses separate charges and transfers: transfer_group is the order id and source_transaction is a customer
 * charge, so the transfer can be made before the charge's funds settle. A transfer cannot be larger than its
 * source charge, and an order can have two charges (the 2-bag minimum at booking and the extra at pickup), so
 * the share is sent in parts, one per charge (planTransferParts). Stripe's fees stay with the platform; the
 * Linen Concierge receives the full orders.runner_payout_cents.
 * When the card was declined at pickup and the order is delivered with the balance unpaid, the Linen Concierge
 * gets their percent of what was collected now (shareOfCollected), and the rest (runner_payout_cents minus the
 * parts sent) when the balance is paid, so the parts always add up to runner_payout_cents.
 */
export async function transferForOrder(orderId: string, opts: { adminOverride?: boolean; actorId?: string | null } = {}): Promise<TransferOutcome> {
  // One caller at a time per order (delivery and the balance payment may arrive together): a caller that finds
  // the lease taken waits for it and then plans from what the other one sent.
  const lease = await takeTransferLease(orderId);
  if (!lease) return { status: "busy", message: "A transfer for this order is already in progress." };
  try {
    return await transferForOrderLeased(orderId, opts);
  } finally {
    await createServiceClient().from("orders").update({ transfer_lock_at: null }).eq("id", orderId).eq("transfer_lock_at", lease);
  }
}

/** A lease older than this belongs to a caller that died and is taken over. */
const LEASE_MS = 2 * 60_000;

/** Takes the order's transfer lease, waiting up to about 15 seconds for another holder. Returns its time, or null. */
async function takeTransferLease(orderId: string): Promise<string | null> {
  const supabase = createServiceClient();
  for (let i = 0; i < 30; i++) {
    const now = new Date();
    const stamp = now.toISOString();
    const { data } = await supabase
      .from("orders")
      .update({ transfer_lock_at: stamp })
      .eq("id", orderId)
      .or(`transfer_lock_at.is.null,transfer_lock_at.lt.${new Date(now.getTime() - LEASE_MS).toISOString()}`)
      .select("id")
      .maybeSingle();
    if (data) return stamp;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

async function transferForOrderLeased(orderId: string, opts: { adminOverride?: boolean; actorId?: string | null }, depth = 0): Promise<TransferOutcome> {
  const supabase = createServiceClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, status, runner_id, runner_payout_cents, late_cancel_fee_cents, platform_fee_pct")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { status: "skipped", message: "Order not found." };

  const [{ data: invoice }, { data: runner }, { data: rows }, { data: payments }] = await Promise.all([
    supabase.from("invoices").select("status, method, amount_cents, stripe_charge_id").eq("order_id", orderId).maybeSingle(),
    order.runner_id
      ? supabase.from("runners").select("id, stripe_account_id, stripe_payouts_enabled, stripe_transfers_active").eq("id", order.runner_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("transfers").select("*").eq("order_id", orderId).order("part"),
    supabase.from("payments").select("stripe_charge_id, amount_cents, refunded_cents").eq("order_id", orderId).eq("status", "succeeded").order("created_at"),
  ]);
  const parts = rows ?? [];

  // Stripe is the truth for parts that may have reached it (failed or stuck tries): record what it actually sent
  // before planning anything, so a part whose answer was lost is never planned (or paid) again.
  if (depth < 2 && runner?.stripe_account_id && isStripeConfigured() && parts.some((r) => r.status === "failed" || r.status === "processing")) {
    if (await reconcileWithStripe(orderId, order.runner_id!, runner.stripe_account_id, parts, opts.actorId ?? null)) return transferForOrderLeased(orderId, opts, depth + 1);
  }
  const combined = combineTransfers(parts);

  const collectedCents = (payments ?? []).reduce((sum, p) => sum + p.amount_cents - p.refunded_cents, 0);
  // The platform percent the order was booked at, not today's setting.
  const platformFeePct = orderPlatformFeePct(order, await getSettings());
  const decision = decideTransfer({ order, invoice, runner, existing: combined, adminOverride: opts.adminOverride, collectedCents, platformFeePct });
  if (decision.action === "skip") {
    if (combined?.status === "transferred") return { status: "skipped", message: "Already transferred." };
    if (combined?.status === "processing") return { status: "busy", message: "A transfer for this order is already in progress." };
    return { status: "skipped", message: `Not transferred: ${decision.reason}.` };
  }

  const open = parts.filter((r) => r.status !== "transferred");
  const done = parts.filter((r) => r.status === "transferred");
  const doneCents = done.reduce((sum, r) => sum + r.amount_cents, 0);

  const recordPending = async (reason: string) => {
    const amount = Math.max(1, order.runner_payout_cents - doneCents);
    const row = { order_id: orderId, runner_id: order.runner_id!, amount_cents: amount, status: "pending" as const, failure_reason: reason };
    const first = open[0];
    if (first) await supabase.from("transfers").update(row).eq("id", first.id).in("status", ["pending", "failed"]);
    else {
      const part = parts.length ? Math.max(...parts.map((r) => r.part)) + 1 : 1;
      await supabase.from("transfers").upsert({ ...row, part }, { onConflict: "order_id,part", ignoreDuplicates: true });
    }
  };

  if (decision.action === "wait") {
    await recordPending(decision.reason);
    return { status: "pending", message: decision.reason };
  }
  if (!isStripeConfigured()) {
    const reason = "Stripe is not configured on this server (STRIPE_SECRET_KEY is missing).";
    await recordPending(reason);
    return { status: "pending", message: reason };
  }

  // A part whose last try had an unclear outcome (and that Stripe does not show) is tried again first, as it was:
  // same amount, same source, same idempotency key. Its amount is never planned again.
  const unclear = open.filter(isUnclear);
  if (unclear.length) {
    if (depth >= 2 || !runner?.stripe_account_id) {
      return { status: "failed", message: "A transfer's outcome is still unclear at Stripe. It is checked again on the next run." };
    }
    for (const r of unclear) {
      await sendPart(orderId, order.runner_id!, r.part, r, { amountCents: r.amount_cents, sourceTransaction: r.source_charge_id }, runner.stripe_account_id, opts.actorId ?? null, order.runner_payout_cents);
    }
    return transferForOrderLeased(orderId, opts, depth + 1);
  }

  // The charges the share can come from: this order's card payments, or (orders paid before upfront payments)
  // the one charge stored on the invoice.
  const sources: TransferSource[] = (payments ?? []).length
    ? (payments ?? []).filter((p) => p.stripe_charge_id).map((p) => ({ chargeId: p.stripe_charge_id!, netCents: p.amount_cents - p.refunded_cents }))
    : invoice?.status === "paid" && invoice.method === "stripe" && invoice.stripe_charge_id
      ? [{ chargeId: invoice.stripe_charge_id, netCents: invoice.amount_cents }]
      : [];
  const plan = planTransferParts(
    decision.amountCents,
    sources,
    done.map((r) => ({ amountCents: r.amount_cents, sourceTransaction: r.source_charge_id })),
  );
  if (!plan.length) return { status: "skipped", message: "Already transferred." };

  let nextPart = parts.length ? Math.max(...parts.map((r) => r.part)) + 1 : 1;
  const outcomes: TransferOutcome[] = [];
  for (let i = 0; i < plan.length; i++) {
    const row = open[i] ?? null;
    const part = row ? row.part : nextPart++;
    outcomes.push(await sendPart(orderId, order.runner_id!, part, row, plan[i], decision.destination, opts.actorId ?? null, order.runner_payout_cents));
  }
  // Parts left over from an earlier plan (for example a waiting row for the whole share) are no longer needed.
  // Stripe was checked above, so none of them was sent; unclear ones were tried again above and are kept.
  for (const stale of open.slice(plan.length)) {
    if (stale.status !== "processing" && !isUnclear(stale)) await supabase.from("transfers").delete().eq("id", stale.id);
  }

  const failed = outcomes.find((o) => o.status !== "transferred");
  if (failed) return failed;
  const total = plan.reduce((sum, p) => sum + p.amountCents, 0);
  const ids = outcomes.map((o) => (o.status === "transferred" ? o.transferId : "")).filter(Boolean);
  return { status: "transferred", message: `Sent ${formatCents(total)} to the Linen Concierge through Stripe.`, transferId: ids.join(", ") };
}

type TransferRow = Database["public"]["Tables"]["transfers"]["Row"];

/** failure_reason of a try whose outcome is unknown (Stripe may or may not have made the transfer). */
const UNCLEAR_PREFIX = "Could not reach Stripe: ";
const isUnclear = (r: Pick<TransferRow, "status" | "failure_reason">) => r.status === "failed" && (r.failure_reason ?? "").startsWith(UNCLEAR_PREFIX);

type StripeTransferLike = { id: string; amount: number; destination: unknown; reversed: boolean; metadata?: Record<string, string> | null; source_transaction?: unknown };

/** The order's transfers at Stripe to this account, not reversed. */
async function stripeTransfersOf(orderId: string, destination: string): Promise<(StripeTransferLike & { source_transaction: string | null })[]> {
  const { data } = await getStripe().transfers.list({ transfer_group: orderId, limit: 100 });
  return (data as unknown as StripeTransferLike[])
    // Tips have their own group (tip-<order id>); the kind check keeps a tip out of the order's share regardless.
    .filter((t) => (typeof t.destination === "string" ? t.destination : (t.destination as { id?: string } | null)?.id) === destination && !t.reversed && t.metadata?.kind !== "tip")
    .map((t) => ({ ...t, source_transaction: typeof t.source_transaction === "string" ? t.source_transaction : ((t.source_transaction as { id?: string } | null)?.id ?? null) }));
}
const partOf = (t: StripeTransferLike) => Number(t.metadata?.part ?? "1");

/**
 * Records every transfer Stripe made for the order that the database does not show as transferred (for example
 * one whose answer was lost), with the amount Stripe actually sent. Returns true when anything changed.
 */
async function reconcileWithStripe(orderId: string, runnerId: string, destination: string, parts: TransferRow[], actorId: string | null): Promise<boolean> {
  let changed = false;
  let atStripe: Awaited<ReturnType<typeof stripeTransfersOf>>;
  try {
    atStripe = await stripeTransfersOf(orderId, destination);
  } catch (e) {
    console.error(`[transfers] order ${orderId}: could not list transfers at Stripe:`, e instanceof Error ? e.message : e);
    return false;
  }
  for (const t of atStripe) {
    if (parts.some((r) => r.stripe_transfer_id === t.id)) continue;
    const row = parts.find((r) => r.part === partOf(t));
    if (row && row.status === "transferred") {
      console.error(`[transfers] order ${orderId}: Stripe transfer ${t.id} (part ${row.part}) is not the one recorded (${row.stripe_transfer_id})`);
      continue;
    }
    if (row) {
      await recordTransferred(row.id, orderId, t.id, t.amount, actorId, t.source_transaction);
    } else {
      await createServiceClient().from("transfers").insert({
        order_id: orderId,
        part: partOf(t),
        runner_id: runnerId,
        amount_cents: t.amount,
        stripe_account_id: destination,
        source_charge_id: t.source_transaction,
        stripe_transfer_id: t.id,
        status: "transferred",
        transferred_at: new Date().toISOString(),
      });
      await note(orderId, `Linen Concierge share of ${formatCents(t.amount)} found at Stripe (${t.id}) and recorded`, actorId);
    }
    changed = true;
  }
  return changed;
}

/** Claims and sends one transfer part (see transferForOrder). */
async function sendPart(
  orderId: string,
  runnerId: string,
  part: number,
  existing: TransferRow | null,
  plan: TransferPart,
  destination: string,
  actorId: string | null,
  payoutCents: number,
): Promise<TransferOutcome> {
  const supabase = createServiceClient();
  // Claim the part's row so two callers (for example the webhook and the Linen Concierge) cannot both send it.
  let claimed: { id: string; attempts: number } | null = null;
  const claimRow = {
    runner_id: runnerId,
    amount_cents: plan.amountCents,
    stripe_account_id: destination,
    source_charge_id: plan.sourceTransaction,
    status: "processing" as const,
    failure_reason: null,
  };
  if (!existing) {
    const { data } = await supabase
      .from("transfers")
      .upsert({ order_id: orderId, part, ...claimRow }, { onConflict: "order_id,part", ignoreDuplicates: true })
      .select("id, attempts");
    claimed = data?.[0] ?? null;
  } else {
    const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();
    let q = supabase.from("transfers").update(claimRow).eq("id", existing.id).eq("updated_at", existing.updated_at);
    q = existing.status === "processing" ? q.eq("status", "processing").lt("updated_at", staleBefore) : q.eq("status", existing.status);
    const { data } = await q.select("id, attempts").maybeSingle();
    claimed = data ?? null;
  }
  if (!claimed) return { status: "busy", message: "A transfer for this order is already in progress." };

  const stripe = getStripe();
  try {
    // A part that was tried before: if Stripe already sent it (whatever the amount), record that, never send again.
    if (existing && existing.status !== "pending") {
      const done = (await stripeTransfersOf(orderId, destination)).find((t) => partOf(t) === part);
      if (done) return await recordTransferred(claimed.id, orderId, done.id, done.amount, actorId, done.source_transaction);
    }
    // Never more than the Linen Concierge's share in total.
    const { data: sent } = await supabase.from("transfers").select("amount_cents").eq("order_id", orderId).eq("status", "transferred");
    const sentCents = (sent ?? []).reduce((sum, r) => sum + r.amount_cents, 0);
    if (sentCents + plan.amountCents > payoutCents) {
      const message = `Not sent: ${formatCents(plan.amountCents)} more would pass the Linen Concierge's share of ${formatCents(payoutCents)} (${formatCents(sentCents)} sent).`;
      await supabase.from("transfers").update({ status: "failed", failure_reason: message }).eq("id", claimed.id);
      await note(orderId, message, actorId);
      return { status: "failed", message };
    }
    const transfer = await stripe.transfers.create(
      {
        amount: plan.amountCents,
        currency: "usd",
        destination,
        transfer_group: orderId,
        ...(plan.sourceTransaction ? { source_transaction: plan.sourceTransaction } : {}),
        description: `Porch Pickup Laundry order ${orderLabel(orderId)}`,
        metadata: { order_id: orderId, runner_id: runnerId, part: String(part) },
      },
      // The amount is part of the key: a part planned again for another amount is another request.
      { idempotencyKey: `${transferIdempotencyKey(orderId, claimed.attempts, part)}-${plan.amountCents}` },
    );
    return await recordTransferred(claimed.id, orderId, transfer.id, plan.amountCents, actorId);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // For transfers an idempotency error is not definite: it can mean an earlier request with this key is still
    // being worked on. The part stays unclear and is looked up at Stripe next time.
    const definite = isDefiniteStripeRefusal(e) && !(e instanceof Stripe.errors.StripeIdempotencyError);
    await supabase
      .from("transfers")
      .update({
        status: "failed",
        failure_reason: definite ? message.slice(0, 500) : `${UNCLEAR_PREFIX}${message}`.slice(0, 500),
        // A definite refusal is remembered by Stripe under its key, so the next try needs a new key.
        // After an unclear outcome the same key is reused, so the transfer cannot happen twice.
        attempts: definite ? claimed.attempts + 1 : claimed.attempts,
      })
      .eq("id", claimed.id);
    console.error(`[transfers] order ${orderId} part ${part}: ${message}`);
    await note(orderId, `Stripe transfer to the Linen Concierge failed: ${message}`.slice(0, 2000), actorId);
    return { status: "failed", message };
  }
}

async function recordTransferred(rowId: string, orderId: string, transferId: string, amountCents: number, actorId: string | null, sourceCharge?: string | null): Promise<TransferOutcome> {
  const supabase = createServiceClient();
  await supabase
    .from("transfers")
    .update({
      status: "transferred",
      stripe_transfer_id: transferId,
      amount_cents: amountCents,
      ...(sourceCharge !== undefined ? { source_charge_id: sourceCharge } : {}),
      transferred_at: new Date().toISOString(),
      failure_reason: null,
    })
    .eq("id", rowId);
  await note(orderId, `Linen Concierge share of ${formatCents(amountCents)} sent through Stripe (${transferId})`, actorId);
  return { status: "transferred", message: `Sent ${formatCents(amountCents)} to the Linen Concierge through Stripe.`, transferId };
}

/**
 * The safety net for a share that was due but not (fully) sent, for example when a call found the order's lease
 * taken and gave up: earned orders of the last 30 days (delivered, completed, or canceled with a fee kept) with
 * a paid invoice whose transferred total is below runner_payout_cents are run through transferForOrder again. Orders waiting for the Linen Concierge's Stripe setup are left to
 * retryTransfersForRunner. Oldest first, at most 25 a run. Run by the 15 minute cron.
 */
export async function sweepUnfinishedTransfers(now = new Date()): Promise<{ orderId: string; status: TransferOutcome["status"] }[]> {
  if (!isStripeConfigured()) return [];
  const supabase = createServiceClient();
  const { data: orders } = await supabase
    .from("orders")
    .select("id, status, runner_payout_cents, late_cancel_fee_cents")
    .not("runner_id", "is", null)
    .gt("runner_payout_cents", 0)
    .in("status", ["delivered", "completed", "canceled", "no_show"])
    .gte("updated_at", new Date(now.getTime() - 30 * 24 * 3600_000).toISOString())
    .order("updated_at", { ascending: true })
    .limit(500);
  const earned = (orders ?? []).filter((o) => o.status === "delivered" || o.status === "completed" || o.late_cancel_fee_cents > 0);
  if (!earned.length) return [];
  const ids = earned.map((o) => o.id);
  const [{ data: rows }, { data: paid }] = await Promise.all([
    supabase.from("transfers").select("order_id, status, amount_cents").in("order_id", ids),
    supabase.from("invoices").select("order_id").eq("status", "paid").in("order_id", ids),
  ]);
  const paidIds = new Set((paid ?? []).map((i) => i.order_id));
  const out: { orderId: string; status: TransferOutcome["status"] }[] = [];
  for (const o of earned) {
    if (out.length >= 25) break;
    // Only orders whose whole share is owed (invoice paid): one still waiting for a balance is not retried here.
    if (!paidIds.has(o.id)) continue;
    const mine = (rows ?? []).filter((r) => r.order_id === o.id);
    if (mine.some((r) => r.status === "pending")) continue;
    const sent = mine.filter((r) => r.status === "transferred").reduce((sum, r) => sum + r.amount_cents, 0);
    if (sent >= o.runner_payout_cents) continue;
    const result = await transferForOrder(o.id);
    out.push({ orderId: o.id, status: result.status });
  }
  return out;
}

/** Tries again every waiting or failed transfer of one Linen Concierge (for example when their Stripe account becomes ready). */
export async function retryTransfersForRunner(runnerId: string) {
  const supabase = createServiceClient();
  const { data } = await supabase.from("transfers").select("order_id").eq("runner_id", runnerId).in("status", ["pending", "failed"]);
  const results: TransferOutcome[] = [];
  for (const orderId of new Set((data ?? []).map((t) => t.order_id))) results.push(await transferForOrder(orderId));
  // Their tips waiting for the same account (each tip is its own transfer, never part of an order's share).
  const { retryTipTransfersForRunner } = await import("@/lib/tips");
  await retryTipTransfersForRunner(runnerId);
  return results;
}

/**
 * transfer.reversed from Stripe (sent to the platform account's webhook): a transfer to a Linen Concierge was
 * reversed, in full or in part, in the Stripe dashboard. The reversed amount is recorded on the order transfer part
 * or the tip it belongs to and taken off the yearly totals of what was sent (src/lib/year-sent.ts). Nothing is sent
 * again automatically: the order's own transfers are left as they are. Returns what was done, or null when the
 * transfer is not one of ours.
 */
export async function recordTransferReversal(transfer: { id?: unknown; amount?: unknown; amount_reversed?: unknown }): Promise<string | null> {
  const id = typeof transfer.id === "string" ? transfer.id : null;
  const reversed = typeof transfer.amount_reversed === "number" && transfer.amount_reversed > 0 ? Math.floor(transfer.amount_reversed) : 0;
  if (!id || !/^tr_[A-Za-z0-9_]+$/.test(id) || reversed === 0) return null;
  // Loaded here: orders.ts imports this module.
  const { logOrderEvent } = await import("@/lib/orders");
  const supabase = createServiceClient();
  const { data: part } = await supabase.from("transfers").select("id, order_id, amount_cents, reversed_cents").eq("stripe_transfer_id", id).maybeSingle();
  if (part) {
    const cents = Math.min(part.amount_cents, reversed);
    if (cents <= part.reversed_cents) return "transfer reversal already recorded";
    await supabase.from("transfers").update({ reversed_cents: cents }).eq("id", part.id).lt("reversed_cents", cents);
    await logOrderEvent({ orderId: part.order_id, eventType: "note", note: `Stripe transfer ${id} to the Linen Concierge was reversed: ${formatCents(cents)} of ${formatCents(part.amount_cents)}.` });
    return "order transfer reversal recorded";
  }
  const { data: tip } = await supabase.from("tips").select("id, order_id, transferred_cents, reversed_cents").eq("stripe_transfer_id", id).maybeSingle();
  if (tip) {
    const cents = Math.min(tip.transferred_cents, reversed);
    if (cents <= tip.reversed_cents) return "tip transfer reversal already recorded";
    await supabase.from("tips").update({ reversed_cents: cents }).eq("id", tip.id).lt("reversed_cents", cents);
    await logOrderEvent({ orderId: tip.order_id, eventType: "note", note: `Stripe transfer ${id} of the tip to the Linen Concierge was reversed: ${formatCents(cents)} of ${formatCents(tip.transferred_cents)}.` });
    return "tip transfer reversal recorded";
  }
  return null;
}
