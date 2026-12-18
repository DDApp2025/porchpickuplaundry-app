import { describe, expect, it } from "vitest";
import {
  accountStatusFromStripe,
  decideTransfer,
  eventAction,
  isStripeReady,
  requirementsDue,
  storedSessionUsable,
  stripeBadge,
  transferIdempotencyKey,
  planTransferParts,
  shareOfCollected,
  combineTransfers,
  type TransferInputs,
} from "./stripe-logic";

describe("Stripe-ready predicate", () => {
  it("needs both payouts enabled and active transfers", () => {
    expect(isStripeReady({ stripe_payouts_enabled: true, stripe_transfers_active: true })).toBe(true);
    expect(isStripeReady({ stripe_payouts_enabled: true, stripe_transfers_active: false })).toBe(false);
    expect(isStripeReady({ stripe_payouts_enabled: false, stripe_transfers_active: true })).toBe(false);
  });

  it("labels Not started, In progress and Ready", () => {
    const none = { stripe_account_id: null, stripe_payouts_enabled: false, stripe_transfers_active: false };
    expect(stripeBadge(none)).toBe("not_started");
    expect(stripeBadge({ ...none, stripe_account_id: "acct_1" })).toBe("in_progress");
    expect(stripeBadge({ stripe_account_id: "acct_1", stripe_payouts_enabled: true, stripe_transfers_active: true })).toBe("ready");
  });

  it("reads the status columns from a Stripe account", () => {
    expect(
      accountStatusFromStripe({
        id: "acct_1",
        details_submitted: true,
        payouts_enabled: true,
        capabilities: { transfers: "active" },
        requirements: { currently_due: [] },
      }),
    ).toEqual({ stripe_details_submitted: true, stripe_payouts_enabled: true, stripe_transfers_active: true, stripe_requirements: [] });
    expect(
      accountStatusFromStripe({ id: "acct_2", capabilities: { transfers: "pending" }, requirements: { currently_due: ["external_account"] } }),
    ).toEqual({ stripe_details_submitted: false, stripe_payouts_enabled: false, stripe_transfers_active: false, stripe_requirements: ["external_account"] });
  });

  it("reads the requirements list defensively", () => {
    expect(requirementsDue(["a", 1, "b"])).toEqual(["a", "b"]);
    expect(requirementsDue(null)).toEqual([]);
  });
});

describe("webhook events", () => {
  const session = {
    id: "cs_test_1",
    object: "checkout.session",
    payment_status: "paid",
    metadata: { order_id: "order-1", invoice_id: "invoice-1" },
    payment_intent: "pi_1",
    amount_total: 7000,
  };

  it("marks the invoice paid for a paid completed session", () => {
    expect(eventAction({ id: "evt_1", type: "checkout.session.completed", data: { object: session } })).toEqual({
      kind: "checkout_paid",
      sessionId: "cs_test_1",
      invoiceId: "invoice-1",
      orderId: "order-1",
      paymentIntentId: "pi_1",
      amountTotal: 7000,
    });
  });

  it("records a bank (ACH) payment as processing, then paid on async_payment_succeeded", () => {
    const unpaid = { ...session, payment_status: "unpaid" };
    expect(eventAction({ id: "evt_2", type: "checkout.session.completed", data: { object: unpaid } })).toEqual({
      kind: "checkout_processing",
      sessionId: "cs_test_1",
      invoiceId: "invoice-1",
      paymentIntentId: "pi_1",
    });
    expect(eventAction({ id: "evt_3", type: "checkout.session.async_payment_succeeded", data: { object: session } }).kind).toBe("checkout_paid");
  });

  it("reports a failed bank payment", () => {
    const unpaid = { ...session, payment_status: "unpaid" };
    expect(eventAction({ id: "evt_3b", type: "checkout.session.async_payment_failed", data: { object: unpaid } })).toEqual({
      kind: "checkout_failed",
      sessionId: "cs_test_1",
      invoiceId: "invoice-1",
      paymentIntentId: "pi_1",
    });
    expect(eventAction({ id: "evt_3c", type: "checkout.session.async_payment_failed", data: { object: { id: "cs_x" } } }).kind).toBe("ignore");
  });

  it("ignores a completed session with no payment needed", () => {
    expect(eventAction({ id: "evt_3d", type: "checkout.session.completed", data: { object: { ...session, payment_status: "no_payment_required" } } }).kind).toBe("ignore");
  });

  it("falls back to client_reference_id and reads an expanded payment intent", () => {
    const action = eventAction({
      id: "evt_4",
      type: "checkout.session.completed",
      data: { object: { ...session, metadata: {}, client_reference_id: "invoice-9", payment_intent: { id: "pi_9" } } },
    });
    expect(action).toMatchObject({ kind: "checkout_paid", invoiceId: "invoice-9", paymentIntentId: "pi_9", orderId: null });
  });

  it("ignores sessions without an invoice and unused event types", () => {
    expect(eventAction({ id: "evt_5", type: "checkout.session.completed", data: { object: { ...session, metadata: {} } } }).kind).toBe("ignore");
    expect(eventAction({ id: "evt_6", type: "charge.refunded", data: { object: {} } }).kind).toBe("ignore");
  });

  it("passes account.updated through with the account", () => {
    const account = { id: "acct_1", payouts_enabled: true };
    expect(eventAction({ id: "evt_7", type: "account.updated", account: "acct_1", data: { object: account } })).toEqual({ kind: "account_updated", account });
  });
});

describe("stored Checkout session", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const stored = { stripe_checkout_session_id: "cs_1", stripe_checkout_url: "https://checkout.stripe.com/c/cs_1", stripe_checkout_expires_at: "2026-12-17T11:00:00Z" };

  it("is reused while it has more than 10 minutes left", () => {
    expect(storedSessionUsable(stored, now)).toBe(true);
    expect(storedSessionUsable({ ...stored, stripe_checkout_expires_at: "2026-12-16T12:05:00Z" }, now)).toBe(false);
    expect(storedSessionUsable({ ...stored, stripe_checkout_session_id: null }, now)).toBe(false);
  });
});

describe("transfer decision", () => {
  const ready = { stripe_account_id: "acct_1", stripe_payouts_enabled: true, stripe_transfers_active: true };
  const base: TransferInputs = {
    order: { id: "order-1", status: "delivered", runner_id: "runner-1", runner_payout_cents: 6230, late_cancel_fee_cents: 0 },
    invoice: { status: "paid", method: "stripe", stripe_charge_id: "ch_1" },
    runner: ready,
    existing: null,
    now: new Date("2026-12-16T12:00:00Z"),
  };

  it("transfers 90 percent (runner_payout_cents) of a delivered, paid order from the customer's charge", () => {
    expect(decideTransfer(base)).toEqual({ action: "transfer", amountCents: 6230, destination: "acct_1", sourceTransaction: "ch_1" });
    expect(decideTransfer({ ...base, order: { ...base.order, status: "completed" } }).action).toBe("transfer");
  });

  it("waits for the customer to pay and for the order to be delivered", () => {
    expect(decideTransfer({ ...base, invoice: { ...base.invoice!, status: "unpaid" } })).toMatchObject({ action: "skip", reason: "waiting for the customer to pay" });
    expect(decideTransfer({ ...base, order: { ...base.order, status: "washing" } })).toMatchObject({ action: "skip" });
    expect(decideTransfer({ ...base, invoice: null })).toMatchObject({ action: "skip" });
  });

  it("pays the Linen Concierge's share of a paid late cancel or no show fee", () => {
    const fee = { ...base.order, status: "no_show", runner_payout_cents: 700, late_cancel_fee_cents: 1000 };
    expect(decideTransfer({ ...base, order: fee })).toMatchObject({ action: "transfer", amountCents: 700 });
    expect(decideTransfer({ ...base, order: { ...fee, status: "canceled", late_cancel_fee_cents: 0 } })).toMatchObject({ action: "skip" });
  });

  it("card declined at pickup: after delivery pays 90 percent of what was collected, the rest once the balance is paid", () => {
    // 3 bags: $53.97 total, payout 4857. Collected $35.98 at booking; the $17.99 extra was declined.
    const order = { ...base.order, runner_payout_cents: 4857 };
    const unpaid = { ...base, order, invoice: { ...base.invoice!, status: "unpaid" }, collectedCents: 3598, platformFeePct: 10 };
    // 3598 - round(359.8) = 3238
    expect(shareOfCollected(3598, 10, 4857)).toBe(3238);
    // An order booked at the old 14 percent keeps it: 6998 - round(979.72) = 6018
    expect(shareOfCollected(6998, 14, 9027)).toBe(6018);
    expect(decideTransfer(unpaid)).toMatchObject({ action: "transfer", amountCents: 3238 });
    // That part sent: nothing more until the balance is paid.
    const sentPart = { status: "transferred", updated_at: "2026-12-16T11:00:00Z", amount_cents: 3238 };
    expect(decideTransfer({ ...unpaid, existing: sentPart })).toMatchObject({ action: "skip" });
    // Balance paid: the whole share is due (the transfer code sends the 1619 still owed).
    expect(decideTransfer({ ...unpaid, invoice: base.invoice, existing: sentPart, collectedCents: 5397 })).toMatchObject({ action: "transfer", amountCents: 4857 });
    // Not delivered yet: nothing.
    expect(decideTransfer({ ...unpaid, order: { ...order, status: "washing" } })).toMatchObject({ action: "skip" });
    expect(shareOfCollected(0, 10, 4857)).toBe(0);
  });

  it("never transfers twice", () => {
    expect(decideTransfer({ ...base, existing: { status: "transferred", updated_at: "2026-12-16T11:00:00Z" } })).toMatchObject({ action: "skip", reason: "already transferred" });
  });

  it("does not start a second request while one is in progress, but retries a stuck one after 5 minutes", () => {
    expect(decideTransfer({ ...base, existing: { status: "processing", updated_at: "2026-12-16T11:58:00Z" } })).toMatchObject({ action: "skip" });
    expect(decideTransfer({ ...base, existing: { status: "processing", updated_at: "2026-12-16T11:50:00Z" } })).toMatchObject({ action: "transfer" });
  });

  it("retries failed and pending transfers", () => {
    expect(decideTransfer({ ...base, existing: { status: "failed", updated_at: "2026-12-16T11:59:00Z" } }).action).toBe("transfer");
    expect(decideTransfer({ ...base, existing: { status: "pending", updated_at: "2026-12-16T11:59:00Z" } }).action).toBe("transfer");
  });

  it("waits while the Linen Concierge's Stripe account cannot receive transfers", () => {
    expect(decideTransfer({ ...base, runner: { ...ready, stripe_account_id: null } }).action).toBe("wait");
    expect(decideTransfer({ ...base, runner: { ...ready, stripe_transfers_active: false } }).action).toBe("wait");
  });

  it("pays a waived invoice only when an admin asks, from the platform balance", () => {
    const waived = { ...base, invoice: { status: "waived", method: null, stripe_charge_id: null } };
    expect(decideTransfer(waived)).toMatchObject({ action: "skip", reason: "the invoice was waived" });
    expect(decideTransfer({ ...waived, adminOverride: true })).toEqual({ action: "transfer", amountCents: 6230, destination: "acct_1", sourceTransaction: null });
  });

  it("uses no source charge when the invoice was paid outside Stripe", () => {
    expect(decideTransfer({ ...base, invoice: { status: "paid", method: "other", stripe_charge_id: null } })).toMatchObject({ sourceTransaction: null });
  });

  it("skips orders that owe the Linen Concierge nothing", () => {
    expect(decideTransfer({ ...base, order: { ...base.order, runner_payout_cents: 0 } }).action).toBe("skip");
    expect(decideTransfer({ ...base, order: { ...base.order, runner_id: null } }).action).toBe("skip");
  });
});

describe("transfer idempotency key", () => {
  it("is transfer-<order id> first, and a new key only after a definite refusal", () => {
    expect(transferIdempotencyKey("order-1", 0)).toBe("transfer-order-1");
    expect(transferIdempotencyKey("order-1", 2)).toBe("transfer-order-1-retry-2");
    expect(transferIdempotencyKey("order-1", 0, 2)).toBe("transfer-order-1-p2");
    expect(transferIdempotencyKey("order-1", 1, 2)).toBe("transfer-order-1-p2-retry-1");
  });
});

describe("transfer parts", () => {
  it("sends the share from one charge when it fits", () => {
    expect(planTransferParts(3238, [{ chargeId: "ch_1", netCents: 3598 }], [])).toEqual([{ sourceTransaction: "ch_1", amountCents: 3238 }]);
  });

  it("splits the share across the booking charge and the extra charge at pickup", () => {
    // 4 bags: $71.96 total, $35.98 at booking + $35.98 at pickup; Linen Concierge 90 percent = $64.76.
    const parts = planTransferParts(6476, [{ chargeId: "ch_booking", netCents: 3598 }, { chargeId: "ch_extra", netCents: 3598 }], []);
    expect(parts).toEqual([
      { sourceTransaction: "ch_booking", amountCents: 3598 },
      { sourceTransaction: "ch_extra", amountCents: 2878 },
    ]);
  });

  it("only sends what is left after parts already sent", () => {
    const parts = planTransferParts(6476, [{ chargeId: "ch_booking", netCents: 3598 }, { chargeId: "ch_extra", netCents: 3598 }], [{ amountCents: 3598, sourceTransaction: "ch_booking" }]);
    expect(parts).toEqual([{ sourceTransaction: "ch_extra", amountCents: 2878 }]);
    expect(planTransferParts(700, [{ chargeId: "ch_1", netCents: 1000 }], [{ amountCents: 700, sourceTransaction: "ch_1" }])).toEqual([]);
  });

  it("after a part payment, the rest is one transfer from the balance charge", () => {
    const parts = planTransferParts(4857, [{ chargeId: "ch_booking", netCents: 3598 }, { chargeId: "ch_balance", netCents: 1799 }], [{ amountCents: 3238, sourceTransaction: "ch_booking" }]);
    expect(parts).toEqual([{ sourceTransaction: "ch_balance", amountCents: 1619 }]);
  });

  it("sends what no charge covers without a source (an invoice paid outside Stripe)", () => {
    expect(planTransferParts(3238, [], [])).toEqual([{ sourceTransaction: null, amountCents: 3238 }]);
  });

  it("reads the parts as one line", () => {
    const row = (status: string, amount: number, id: string | null) => ({ status, amount_cents: amount, stripe_transfer_id: id, failure_reason: null, transferred_at: id ? "2026-12-17T10:00:00Z" : null, updated_at: "2026-12-17T10:00:00Z" });
    expect(combineTransfers([row("transferred", 3598, "tr_1"), row("transferred", 2878, "tr_2")])).toMatchObject({ status: "transferred", amount_cents: 6476, stripe_transfer_id: "tr_1, tr_2" });
    expect(combineTransfers([row("transferred", 3598, "tr_1"), row("failed", 2878, null)])).toMatchObject({ status: "failed", amount_cents: 6476 });
    expect(combineTransfers([])).toBeNull();
  });
});
