import "server-only";
import { formatCents } from "@/lib/pricing";
import { getStripe, isDefiniteStripeRefusal, isStripeConfigured } from "@/lib/stripe";
import { decideTransfer, STALE_PROCESSING_MS, transferIdempotencyKey } from "@/lib/stripe-logic";
import { createServiceClient } from "@/lib/supabase/service";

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
 *   - transfers.order_id is unique, and a row is claimed ("processing") before Stripe is called;
 *   - the Stripe request carries an idempotency key (transfer-<order id>), so a repeat never pays twice;
 *   - a Linen Concierge whose Stripe account cannot receive money yet gets a "pending" row that is retried
 *     automatically when their account becomes ready, or by an admin on /admin/payouts.
 * Uses separate charges and transfers: transfer_group is the order id and source_transaction is the
 * customer's charge, so the transfer can be made before the charge's funds settle. Stripe's fees stay with
 * the platform; the Linen Concierge receives the full orders.runner_payout_cents.
 */
export async function transferForOrder(orderId: string, opts: { adminOverride?: boolean; actorId?: string | null } = {}): Promise<TransferOutcome> {
  const supabase = createServiceClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, status, runner_id, runner_payout_cents, late_cancel_fee_cents")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { status: "skipped", message: "Order not found." };

  const [{ data: invoice }, { data: runner }, { data: existing }] = await Promise.all([
    supabase.from("invoices").select("status, method, stripe_charge_id").eq("order_id", orderId).maybeSingle(),
    order.runner_id
      ? supabase.from("runners").select("id, stripe_account_id, stripe_payouts_enabled, stripe_transfers_active").eq("id", order.runner_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("transfers").select("*").eq("order_id", orderId).maybeSingle(),
  ]);

  const decision = decideTransfer({ order, invoice, runner, existing, adminOverride: opts.adminOverride });
  if (decision.action === "skip") {
    if (existing?.status === "transferred") return { status: "skipped", message: "Already transferred." };
    if (existing?.status === "processing") return { status: "busy", message: "A transfer for this order is already in progress." };
    return { status: "skipped", message: `Not transferred: ${decision.reason}.` };
  }

  if (decision.action === "wait") {
    const row = { order_id: orderId, runner_id: order.runner_id!, amount_cents: order.runner_payout_cents, status: "pending" as const, failure_reason: decision.reason };
    if (existing) await supabase.from("transfers").update(row).eq("id", existing.id).in("status", ["pending", "failed"]);
    else await supabase.from("transfers").upsert(row, { onConflict: "order_id", ignoreDuplicates: true });
    return { status: "pending", message: decision.reason };
  }

  if (!isStripeConfigured()) {
    const reason = "Stripe is not configured on this server (STRIPE_SECRET_KEY is missing).";
    const row = { order_id: orderId, runner_id: order.runner_id!, amount_cents: decision.amountCents, status: "pending" as const, failure_reason: reason };
    if (existing) await supabase.from("transfers").update(row).eq("id", existing.id).in("status", ["pending", "failed"]);
    else await supabase.from("transfers").upsert(row, { onConflict: "order_id", ignoreDuplicates: true });
    return { status: "pending", message: reason };
  }

  // Claim the order's transfer row so two callers (for example the webhook and the Linen Concierge) cannot both send it.
  let claimed: { id: string; attempts: number } | null = null;
  const claimRow = {
    runner_id: order.runner_id!,
    amount_cents: decision.amountCents,
    stripe_account_id: decision.destination,
    source_charge_id: decision.sourceTransaction,
    status: "processing" as const,
    failure_reason: null,
  };
  if (!existing) {
    const { data } = await supabase
      .from("transfers")
      .upsert({ order_id: orderId, ...claimRow }, { onConflict: "order_id", ignoreDuplicates: true })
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
    // After a refused try, check Stripe for a transfer that already went through before using a new key.
    if (claimed.attempts > 0) {
      const { data: earlier } = await stripe.transfers.list({ transfer_group: orderId, limit: 10 });
      const done = earlier.find((t) => t.destination === decision.destination && !t.reversed);
      if (done) return await recordTransferred(claimed.id, orderId, done.id, decision.amountCents, opts.actorId ?? null);
    }
    const transfer = await stripe.transfers.create(
      {
        amount: decision.amountCents,
        currency: "usd",
        destination: decision.destination,
        transfer_group: orderId,
        ...(decision.sourceTransaction ? { source_transaction: decision.sourceTransaction } : {}),
        description: `Porch Pickup Laundry order ${orderLabel(orderId)}`,
        metadata: { order_id: orderId, runner_id: order.runner_id! },
      },
      { idempotencyKey: transferIdempotencyKey(orderId, claimed.attempts) },
    );
    return await recordTransferred(claimed.id, orderId, transfer.id, decision.amountCents, opts.actorId ?? null);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const definite = isDefiniteStripeRefusal(e);
    await supabase
      .from("transfers")
      .update({
        status: "failed",
        failure_reason: definite ? message.slice(0, 500) : `Could not reach Stripe: ${message}`.slice(0, 500),
        // A definite refusal is remembered by Stripe under its key, so the next try needs a new key.
        // After an unclear outcome the same key is reused, so the transfer cannot happen twice.
        attempts: definite ? claimed.attempts + 1 : claimed.attempts,
      })
      .eq("id", claimed.id);
    console.error(`[transfers] order ${orderId}: ${message}`);
    await note(orderId, `Stripe transfer to the Linen Concierge failed: ${message}`.slice(0, 2000), opts.actorId ?? null);
    return { status: "failed", message };
  }
}

async function recordTransferred(rowId: string, orderId: string, transferId: string, amountCents: number, actorId: string | null): Promise<TransferOutcome> {
  const supabase = createServiceClient();
  await supabase
    .from("transfers")
    .update({ status: "transferred", stripe_transfer_id: transferId, transferred_at: new Date().toISOString(), failure_reason: null })
    .eq("id", rowId);
  await note(orderId, `Linen Concierge share of ${formatCents(amountCents)} sent through Stripe (${transferId})`, actorId);
  return { status: "transferred", message: `Sent ${formatCents(amountCents)} to the Linen Concierge through Stripe.`, transferId };
}

/** Tries again every waiting or failed transfer of one Linen Concierge (for example when their Stripe account becomes ready). */
export async function retryTransfersForRunner(runnerId: string) {
  const supabase = createServiceClient();
  const { data } = await supabase.from("transfers").select("order_id").eq("runner_id", runnerId).in("status", ["pending", "failed"]);
  const results: TransferOutcome[] = [];
  for (const t of data ?? []) results.push(await transferForOrder(t.order_id));
  return results;
}
