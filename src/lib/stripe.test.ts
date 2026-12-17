import Stripe from "stripe";
import { afterEach, describe, expect, it } from "vitest";
import { getStripe, isStripeMock, MOCK_WEBHOOK_SECRET, webhookSecrets } from "./stripe";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("STRIPE_MOCK guard", () => {
  it("is on only when STRIPE_MOCK is set", () => {
    delete process.env.STRIPE_MOCK;
    expect(isStripeMock()).toBe(false);
    process.env.STRIPE_MOCK = "1";
    expect(isStripeMock()).toBe(true);
  });

  it("never runs with a live key or on a Vercel production deployment", () => {
    process.env.STRIPE_MOCK = "1";
    process.env.STRIPE_SECRET_KEY = "sk_live_123";
    expect(isStripeMock()).toBe(false);
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.VERCEL_ENV = "production";
    expect(isStripeMock()).toBe(false);
  });

  it("uses both webhook secrets when not mocked", () => {
    delete process.env.STRIPE_MOCK;
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_platform";
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_connect";
    expect(webhookSecrets()).toEqual(["whsec_platform", "whsec_connect"]);
  });
});

describe("mock Stripe", () => {
  it("verifies webhook signatures with the real algorithm and rejects a wrong secret", () => {
    process.env.STRIPE_MOCK = "1";
    const payload = JSON.stringify({ id: "evt_1", object: "event", type: "account.updated", data: { object: { id: "acct_1" } } });
    const header = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret: MOCK_WEBHOOK_SECRET });
    const stripe = getStripe();
    expect(stripe.webhooks.constructEvent(payload, header, MOCK_WEBHOOK_SECRET).id).toBe("evt_1");
    expect(() => stripe.webhooks.constructEvent(payload, header, "whsec_wrong")).toThrow();
  });

  it("returns the same transfer for the same idempotency key", async () => {
    process.env.STRIPE_MOCK = "1";
    const stripe = getStripe();
    const params = { amount: 6230, currency: "usd", destination: "acct_demo_x", transfer_group: "order-x" };
    const a = await stripe.transfers.create(params, { idempotencyKey: "transfer-order-x" });
    const b = await stripe.transfers.create(params, { idempotencyKey: "transfer-order-x" });
    expect(b.id).toBe(a.id);
    const c = await stripe.transfers.create(params, { idempotencyKey: "transfer-order-x-retry-1" });
    expect(c.id).not.toBe(a.id);
  });

  it("creates accounts that are not ready until onboarding finishes", async () => {
    process.env.STRIPE_MOCK = "1";
    const stripe = getStripe();
    const account = await stripe.accounts.create({ type: "express", email: "r@example.com" });
    expect(account.payouts_enabled).toBe(false);
    expect((await stripe.accounts.retrieve(account.id)).capabilities?.transfers).toBe("inactive");
  });
});
