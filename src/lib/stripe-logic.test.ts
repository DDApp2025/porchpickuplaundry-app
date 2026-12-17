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

  it("transfers 86 percent (runner_payout_cents) of a delivered, paid order from the customer's charge", () => {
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
  });
});
