// Stripe decision logic. Pure functions, no I/O, covered by stripe-logic.test.ts.
// The server code that talks to Stripe and the database (src/lib/stripe-*.ts) calls these to decide what to do.

/** The Stripe fields stored on a runners row. */
export type RunnerStripeFields = {
  stripe_account_id: string | null;
  stripe_details_submitted: boolean;
  stripe_payouts_enabled: boolean;
  stripe_transfers_active: boolean;
  stripe_requirements: unknown;
};

/**
 * A Linen Concierge may accept orders only when Stripe can pay them: their Express account can receive transfers
 * (capabilities.transfers is active) and Stripe can pay out to their bank (payouts_enabled).
 * The database keeps the same rule in the generated column runners.stripe_ready, which claim_order checks.
 */
export function isStripeReady(r: Pick<RunnerStripeFields, "stripe_payouts_enabled" | "stripe_transfers_active">): boolean {
  return Boolean(r.stripe_payouts_enabled && r.stripe_transfers_active);
}

export type StripeBadge = "not_started" | "in_progress" | "ready";

/** Not started (no Stripe account yet), In progress (account exists, not ready), Ready. */
export function stripeBadge(r: Pick<RunnerStripeFields, "stripe_account_id" | "stripe_payouts_enabled" | "stripe_transfers_active">): StripeBadge {
  if (!r.stripe_account_id) return "not_started";
  return isStripeReady(r) ? "ready" : "in_progress";
}

export const STRIPE_BADGE_LABEL: Record<StripeBadge, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  ready: "Ready",
};

/** The list of Stripe requirement keys currently due (stored as runners.stripe_requirements). */
export function requirementsDue(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The fields of a Stripe Account object this app reads. */
export type StripeAccountLike = {
  id: string;
  details_submitted?: boolean | null;
  payouts_enabled?: boolean | null;
  capabilities?: { transfers?: string | null } | null;
  requirements?: { currently_due?: string[] | null } | null;
};

/** Converts a Stripe Account into the status columns stored on runners. */
export function accountStatusFromStripe(account: StripeAccountLike) {
  return {
    stripe_details_submitted: Boolean(account.details_submitted),
    stripe_payouts_enabled: Boolean(account.payouts_enabled),
    stripe_transfers_active: account.capabilities?.transfers === "active",
    stripe_requirements: [...(account.requirements?.currently_due ?? [])],
  };
}

// ---------------------------------------------------------------------------
// Webhook events
// ---------------------------------------------------------------------------

/** The fields of a Stripe event this app reads. */
export type StripeEventLike = {
  id: string;
  type: string;
  account?: string | null;
  data: { object: unknown };
};

export type EventAction =
  | {
      /** A US bank account (ACH) payment was started at Checkout; Stripe confirms or fails it days later. */
      kind: "checkout_processing";
      sessionId: string;
      invoiceId: string;
      paymentIntentId: string | null;
    }
  | {
      /** That bank payment failed. */
      kind: "checkout_failed";
      sessionId: string;
      invoiceId: string;
      paymentIntentId: string | null;
    }
  | {
      kind: "checkout_paid";
      sessionId: string;
      invoiceId: string;
      orderId: string | null;
      paymentIntentId: string | null;
      amountTotal: number | null;
    }
  | { kind: "account_updated"; account: StripeAccountLike }
  | { kind: "ignore"; reason: string };

type SessionLike = {
  id?: unknown;
  object?: unknown;
  payment_status?: unknown;
  metadata?: Record<string, unknown> | null;
  client_reference_id?: unknown;
  payment_intent?: unknown;
  amount_total?: unknown;
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * Decides what a Stripe webhook event means for this app:
 *   checkout.session.completed and checkout.session.async_payment_succeeded with payment_status "paid"
 *     mark the invoice named in the session metadata (or client_reference_id) paid;
 *   checkout.session.completed with payment_status "unpaid" is a US bank account (ACH) payment that is still
 *     clearing: the invoice is marked as waiting for the bank;
 *   checkout.session.async_payment_failed: the bank payment failed, so the customer is asked to pay again;
 *   account.updated refreshes the Linen Concierge whose Express account it is;
 *   everything else is acknowledged and ignored.
 */
export function eventAction(event: StripeEventLike): EventAction {
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = (event.data?.object ?? {}) as SessionLike;
    const sessionId = str(s.id);
    if (!sessionId) return { kind: "ignore", reason: "session without an id" };
    const invoiceId = str(s.metadata?.invoice_id) ?? str(s.client_reference_id);
    const pi = s.payment_intent;
    const paymentIntentId = str(pi) ?? (pi && typeof pi === "object" ? str((pi as { id?: unknown }).id) : null);
    if (s.payment_status !== "paid") {
      // A completed Checkout that is not paid yet is a bank (ACH) payment that is still clearing.
      if (event.type === "checkout.session.completed" && s.payment_status === "unpaid" && invoiceId) {
        return { kind: "checkout_processing", sessionId, invoiceId, paymentIntentId };
      }
      return { kind: "ignore", reason: `payment_status is ${String(s.payment_status)}` };
    }
    if (!invoiceId) return { kind: "ignore", reason: "session has no invoice_id" };
    return {
      kind: "checkout_paid",
      sessionId,
      invoiceId,
      orderId: str(s.metadata?.order_id),
      paymentIntentId,
      amountTotal: typeof s.amount_total === "number" ? s.amount_total : null,
    };
  }
  if (event.type === "checkout.session.async_payment_failed") {
    const s = (event.data?.object ?? {}) as SessionLike;
    const sessionId = str(s.id);
    const invoiceId = str(s.metadata?.invoice_id) ?? str(s.client_reference_id);
    if (!sessionId || !invoiceId) return { kind: "ignore", reason: "failed session without an id or invoice_id" };
    const pi = s.payment_intent;
    const paymentIntentId = str(pi) ?? (pi && typeof pi === "object" ? str((pi as { id?: unknown }).id) : null);
    return { kind: "checkout_failed", sessionId, invoiceId, paymentIntentId };
  }
  if (event.type === "account.updated") {
    const a = (event.data?.object ?? {}) as StripeAccountLike;
    if (!str(a.id)) return { kind: "ignore", reason: "account without an id" };
    return { kind: "account_updated", account: a };
  }
  return { kind: "ignore", reason: `event type ${event.type} is not used` };
}

// ---------------------------------------------------------------------------
// Checkout sessions
// ---------------------------------------------------------------------------

/**
 * Whether the Checkout session stored on an invoice can still be used for the Pay button: it exists, it is for
 * the invoice's current amount, and it has more than 10 minutes left (Stripe sessions last at most 24 hours).
 */
export function storedSessionUsable(
  invoice: { stripe_checkout_session_id: string | null; stripe_checkout_url: string | null; stripe_checkout_expires_at: string | null },
  now: Date = new Date(),
): boolean {
  if (!invoice.stripe_checkout_session_id || !invoice.stripe_checkout_url || !invoice.stripe_checkout_expires_at) return false;
  return new Date(invoice.stripe_checkout_expires_at).getTime() - now.getTime() > 10 * 60_000;
}

// ---------------------------------------------------------------------------
// Transfers to Linen Concierges
// ---------------------------------------------------------------------------

export type TransferInputs = {
  order: {
    id: string;
    status: string;
    runner_id: string | null;
    runner_payout_cents: number;
    late_cancel_fee_cents: number;
  };
  invoice: { status: string; method: string | null; stripe_charge_id: string | null } | null;
  runner: { stripe_account_id: string | null; stripe_payouts_enabled: boolean; stripe_transfers_active: boolean } | null;
  /** The parts already recorded, read as one (combineTransfers): amount_cents is what they add up to. */
  existing: { status: string; updated_at: string; amount_cents?: number } | null;
  /** An admin pressed the button: also pays out an order whose invoice was waived (from the platform balance). */
  adminOverride?: boolean;
  /**
   * Card payments collected on the order (net of refunds) and the platform percent. A delivered order whose
   * balance is still unpaid (the saved card was declined at pickup) pays the Linen Concierge their percent of
   * what was collected now; the rest goes once the balance is paid.
   */
  collectedCents?: number;
  platformFeePct?: number;
  now?: Date;
};

/**
 * The Linen Concierge's share of what was collected so far: collected minus the platform's percent of it
 * (rounded to the nearest cent), never more than the order's whole share.
 */
export function shareOfCollected(collectedCents: number, platformFeePct: number, runnerPayoutCents: number): number {
  if (collectedCents <= 0) return 0;
  return Math.min(runnerPayoutCents, collectedCents - Math.round((collectedCents * platformFeePct) / 100));
}

export type TransferDecision =
  /** Nothing to do now and nothing to record (not earned yet, or already done). */
  | { action: "skip"; reason: string }
  /** Earned and paid, but the Linen Concierge's Stripe account cannot receive it yet: record as pending with the reason. */
  | { action: "wait"; reason: string }
  /** Send amountCents to the Linen Concierge. sourceTransaction is the customer's charge, when there is one. */
  | { action: "transfer"; amountCents: number; destination: string; sourceTransaction: string | null };

/** A transfer stuck in "processing" this long (for example the server stopped mid-request) may be retried. */
export const STALE_PROCESSING_MS = 5 * 60_000;

/**
 * Decides whether an order's Linen Concierge share should be transferred now.
 * Earned: delivered or completed orders, and canceled or no-show orders that charged a late fee.
 * Paid: the invoice is paid (through Stripe, or marked paid by an admin outside Stripe). A waived invoice
 * pays the Linen Concierge only when an admin asks for it. The amount is orders.runner_payout_cents
 * (the Linen Concierge's percent of the order, or the Linen Concierge's share of a late fee); Stripe's fees are paid by the platform.
 */
export function decideTransfer(i: TransferInputs): TransferDecision {
  const { order, invoice, runner, existing } = i;
  const now = i.now ?? new Date();

  // Every part sent and they cover the whole share: done. (After a part payment the parts sent are less than
  // the share, and the rest goes when the balance is paid.)
  const sentAll = existing?.status === "transferred" && (existing.amount_cents === undefined || existing.amount_cents >= order.runner_payout_cents);
  if (sentAll) return { action: "skip", reason: "already transferred" };
  if (existing?.status === "processing" && now.getTime() - new Date(existing.updated_at).getTime() < STALE_PROCESSING_MS) {
    return { action: "skip", reason: "a transfer is already in progress" };
  }

  const delivered = order.status === "delivered" || order.status === "completed";
  const lateFee = (order.status === "canceled" || order.status === "no_show") && order.late_cancel_fee_cents > 0;
  if (!delivered && !lateFee) return { action: "skip", reason: "the order is not delivered yet" };
  if (!order.runner_id) return { action: "skip", reason: "the order has no Linen Concierge" };
  if (order.runner_payout_cents <= 0) return { action: "skip", reason: "nothing is owed to the Linen Concierge" };

  if (!invoice) return { action: "skip", reason: "no invoice yet" };
  const waivedOverride = invoice.status === "waived" && i.adminOverride;
  // Delivered with the balance still unpaid (the card was declined at pickup): the Linen Concierge is paid their
  // percent of what was collected now.
  const partShare =
    delivered && invoice.status === "unpaid" && i.collectedCents !== undefined && i.platformFeePct !== undefined
      ? shareOfCollected(i.collectedCents, i.platformFeePct, order.runner_payout_cents)
      : 0;
  if (invoice.status !== "paid" && !waivedOverride && partShare <= 0) {
    return { action: "skip", reason: invoice.status === "waived" ? "the invoice was waived" : "waiting for the customer to pay" };
  }
  const amountCents = invoice.status === "paid" || waivedOverride ? order.runner_payout_cents : partShare;
  if (existing?.status === "transferred" && existing.amount_cents !== undefined && existing.amount_cents >= amountCents) {
    return { action: "skip", reason: "already transferred (the rest is sent when the customer pays the balance)" };
  }

  if (!runner?.stripe_account_id) return { action: "wait", reason: "The Linen Concierge has not started Stripe payout setup." };
  if (!isStripeReady(runner)) return { action: "wait", reason: "The Linen Concierge's Stripe account cannot receive transfers yet." };

  return {
    action: "transfer",
    amountCents,
    destination: runner.stripe_account_id,
    sourceTransaction: invoice.status === "paid" && invoice.method === "stripe" ? invoice.stripe_charge_id : null,
  };
}

/**
 * Stripe idempotency key for an order's transfer. The first try is `transfer-<order id>`. Stripe remembers the
 * result of a key (including a refusal), so after a definite refusal the retry needs a new key; after an
 * unclear outcome (network error) the same key is reused, so a transfer can never be sent twice.
 */
export function transferIdempotencyKey(orderId: string, attempt: number, part = 1): string {
  const base = part <= 1 ? `transfer-${orderId}` : `transfer-${orderId}-p${part}`;
  return attempt <= 0 ? base : `${base}-retry-${attempt}`;
}

/** A customer charge a transfer can be sent from, with what is left of it after refunds. */
export type TransferSource = { chargeId: string; netCents: number };
/** One Stripe transfer of an order's Linen Concierge share. */
export type TransferPart = { sourceTransaction: string | null; amountCents: number };

/**
 * Splits what is still owed to the Linen Concierge into transfers of at most one charge each (Stripe refuses a
 * transfer from a charge that is larger than the charge). `done` are the parts already sent. With nothing sent
 * yet, oldest charge first; after a part payment (the share of what was collected), newest charge first, so the
 * rest is one transfer from the balance payment. Whatever no charge can cover (for example an invoice paid
 * outside Stripe) goes out without a source.
 */
export function planTransferParts(
  shareCents: number,
  sources: TransferSource[],
  done: { amountCents: number; sourceTransaction: string | null }[],
): TransferPart[] {
  let remaining = shareCents - done.reduce((sum, d) => sum + d.amountCents, 0);
  const plan: TransferPart[] = [];
  for (const src of done.length ? [...sources].reverse() : sources) {
    if (remaining <= 0) break;
    const used = done.filter((d) => d.sourceTransaction === src.chargeId).reduce((sum, d) => sum + d.amountCents, 0);
    const take = Math.min(remaining, Math.max(0, src.netCents - used));
    if (take > 0) {
      plan.push({ sourceTransaction: src.chargeId, amountCents: take });
      remaining -= take;
    }
  }
  if (remaining > 0) plan.push({ sourceTransaction: null, amountCents: remaining });
  return plan;
}

type TransferRowLike = { status: string; amount_cents: number; stripe_transfer_id: string | null; failure_reason: string | null; transferred_at: string | null; updated_at: string };

/**
 * An order's transfer parts read as one: the total amount, "transferred" only when every part is, otherwise the
 * part that needs attention (failed, then pending, then processing). Null when there are no parts.
 */
export function combineTransfers<T extends TransferRowLike>(rows: T[] | null | undefined): (T & { stripe_transfer_ids: string[] }) | null {
  if (!rows?.length) return null;
  const rank = (st: string) => (st === "failed" ? 0 : st === "pending" ? 1 : st === "processing" ? 2 : 3);
  const lead = [...rows].sort((a, b) => rank(a.status) - rank(b.status))[0];
  const ids = rows.map((r) => r.stripe_transfer_id).filter((x): x is string => Boolean(x));
  const times = rows.map((r) => r.transferred_at).filter((x): x is string => Boolean(x)).sort();
  return {
    ...lead,
    amount_cents: rows.reduce((sum, r) => sum + r.amount_cents, 0),
    stripe_transfer_id: ids.join(", ") || null,
    stripe_transfer_ids: ids,
    transferred_at: times.length ? times[times.length - 1] : null,
  };
}
