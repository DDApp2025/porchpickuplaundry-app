import "server-only";
import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { env } from "@/lib/env";

/**
 * Stripe access for the server. Keys come only from environment variables:
 *   STRIPE_SECRET_KEY      sk_test_... (test mode) or sk_live_... (live)
 *   STRIPE_WEBHOOK_SECRET  whsec_... of the webhook endpoint for events on the platform account
 *   STRIPE_CONNECT_WEBHOOK_SECRET  whsec_... of the endpoint for events on connected accounts (optional)
 *   STRIPE_MOCK=1          use an in-process fake instead of Stripe (end-to-end tests, local development)
 *
 * Only the methods this app calls are listed in StripeLike, so the fake can implement exactly those.
 */
export type StripeLike = {
  accounts: {
    create(params: Stripe.AccountCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Account>;
    retrieve(id: string): Promise<Stripe.Account>;
    createLoginLink(id: string): Promise<Stripe.LoginLink>;
  };
  accountLinks: {
    create(params: Stripe.AccountLinkCreateParams): Promise<Stripe.AccountLink>;
  };
  checkout: {
    sessions: {
      create(params: Stripe.Checkout.SessionCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Checkout.Session>;
      retrieve(id: string, params?: Stripe.Checkout.SessionRetrieveParams): Promise<Stripe.Checkout.Session>;
      expire(id: string): Promise<Stripe.Checkout.Session>;
    };
  };
  charges: {
    retrieve(id: string): Promise<Stripe.Charge>;
  };
  customers: {
    create(params: Stripe.CustomerCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Customer>;
  };
  paymentIntents: {
    create(params: Stripe.PaymentIntentCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.PaymentIntent>;
    list(params: Stripe.PaymentIntentListParams): Promise<{ data: Stripe.PaymentIntent[] }>;
  };
  refunds: {
    create(params: Stripe.RefundCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Refund>;
  };
  transfers: {
    create(params: Stripe.TransferCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Transfer>;
    list(params: Stripe.TransferListParams): Promise<{ data: Stripe.Transfer[] }>;
  };
  webhooks: {
    constructEvent(payload: string, header: string, secret: string): Stripe.Event;
  };
};

/**
 * True when the in-process fake is in use. It never turns on with a live key or on a Vercel production
 * deployment, even if STRIPE_MOCK is set there by mistake.
 */
export function isStripeMock(): boolean {
  if (process.env.STRIPE_MOCK !== "1" && process.env.STRIPE_MOCK !== "true") return false;
  if ((process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_")) return false;
  if (process.env.VERCEL_ENV === "production") return false;
  return true;
}

/** True when payments can work: a secret key is set, or the fake is on. */
export function isStripeConfigured(): boolean {
  return isStripeMock() || Boolean(process.env.STRIPE_SECRET_KEY);
}

let realClient: Stripe | null = null;

/** The Stripe client, created on first use (so builds and pages that never pay do not need the key). */
export function getStripe(): StripeLike {
  if (isStripeMock()) return mockStripe();
  if (!realClient) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("Missing environment variable STRIPE_SECRET_KEY. See .env.example.");
    realClient = new Stripe(key, { appInfo: { name: "Porch Pickup Laundry" }, maxNetworkRetries: 2 });
  }
  return realClient as unknown as StripeLike;
}

/** Webhook signing secrets to try, in order (platform endpoint, then connected-accounts endpoint). */
export function webhookSecrets(): string[] {
  if (isStripeMock()) return [MOCK_WEBHOOK_SECRET];
  return [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter((s): s is string => Boolean(s));
}

/** Stripe's error types that mean Stripe received the request and refused it (a retry needs a new idempotency key). */
export function isDefiniteStripeRefusal(e: unknown): boolean {
  if (!(e instanceof Stripe.errors.StripeError)) return false;
  return (
    // An idempotency error means Stripe refused this key (for example the same key with other parameters):
    // nothing was done, and the next try needs a new key.
    e instanceof Stripe.errors.StripeIdempotencyError ||
    e instanceof Stripe.errors.StripeInvalidRequestError ||
    e instanceof Stripe.errors.StripeCardError ||
    e instanceof Stripe.errors.StripePermissionError ||
    e instanceof Stripe.errors.StripeAuthenticationError
  );
}

// ---------------------------------------------------------------------------
// In-process fake (STRIPE_MOCK=1)
// ---------------------------------------------------------------------------

export const MOCK_WEBHOOK_SECRET = "whsec_mock_porch_pickup_laundry";

type MockAccount = { id: string; email: string | null; ready: boolean };
type MockSession = {
  id: string;
  amount: number;
  name: string;
  email: string | null;
  metadata: Record<string, string>;
  success_url: string;
  cancel_url: string;
  expires_at: number;
  paid: boolean;
  /** Checkout page language (Stripe's `locale`), echoed back like Stripe does. */
  locale?: string | null;
  /** A US bank account (ACH) payment: processing until settleBankPayment, then succeeded or failed. */
  bank?: "processing" | "succeeded" | "failed";
  /** The Stripe Customer the session charges (and saves the card to). */
  customer?: string | null;
  /** Payment methods the session allows (Stripe's payment_method_types). */
  methods?: string[];
  /** Expired by checkout.sessions.expire. */
  expired?: boolean;
};
type MockCustomer = { id: string; email: string | null };
/** A charge made off-session with a saved card (PaymentIntent pi_mock_<x>, charge ch_mock_<x>). */
type MockCharge = { id: string; paymentIntent: string; amount: number; customer: string | null };
type MockState = {
  accounts: Map<string, MockAccount>;
  sessions: Map<string, MockSession>;
  transfers: Map<string, Stripe.Transfer>;
  transfersByKey: Map<string, string>;
  /** Accounts whose next transfer the fake refuses (tests of the failure path). */
  failNextTransfer: Set<string>;
  customers: Map<string, MockCustomer>;
  charges: Map<string, MockCharge>;
  /** Refunded cents per PaymentIntent. */
  refunded: Map<string, number>;
  refundsByKey: Map<string, Stripe.Refund>;
  intentsByKey: Map<string, Stripe.PaymentIntent>;
  /** Orders (transfer groups) whose first transfer answer the fake already lost (MOCK_LOSE_FIRST_TRANSFER_TAG). */
  lostTransferGroups: Set<string>;
  /** Off-session PaymentIntents by id, newest last (paymentIntents.list). */
  intents: Map<string, Stripe.PaymentIntent>;
  counter: number;
};

/** Kept on globalThis so every route of the dev server shares one fake Stripe. */
function mockState(): MockState {
  const g = globalThis as unknown as { __pplStripeMock?: MockState };
  g.__pplStripeMock ??= {
    accounts: new Map(),
    sessions: new Map(),
    transfers: new Map(),
    transfersByKey: new Map(),
    failNextTransfer: new Set(),
    customers: new Map(),
    charges: new Map(),
    refunded: new Map(),
    refundsByKey: new Map(),
    intentsByKey: new Map(),
    intents: new Map(),
    lostTransferGroups: new Set(),
    counter: 0,
  };
  // A dev server that was running before these maps existed keeps its old state object.
  const m = g.__pplStripeMock;
  m.customers ??= new Map();
  m.charges ??= new Map();
  m.refunded ??= new Map();
  m.refundsByKey ??= new Map();
  m.intentsByKey ??= new Map();
  m.intents ??= new Map();
  m.lostTransferGroups ??= new Set();
  return g.__pplStripeMock;
}

function mockId(prefix: string) {
  return `${prefix}_mock_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

/** Deterministic Stripe Account object for the fake. */
function mockAccountObject(a: MockAccount): Stripe.Account {
  return {
    id: a.id,
    object: "account",
    type: "express",
    email: a.email,
    details_submitted: a.ready,
    payouts_enabled: a.ready,
    charges_enabled: false,
    capabilities: { transfers: a.ready ? "active" : "inactive" },
    requirements: {
      currently_due: a.ready ? [] : ["external_account", "individual.ssn_last_4", "tos_acceptance.date"],
      eventually_due: [],
      past_due: [],
      pending_verification: [],
      errors: [],
      alternatives: [],
      current_deadline: null,
      disabled_reason: a.ready ? null : "requirements.past_due",
    },
  } as unknown as Stripe.Account;
}

function mockSessionObject(s: MockSession, expandPaymentIntent = false): Stripe.Checkout.Session {
  const suffix = s.id.replace(/^cs_mock_/, "");
  const now = Math.floor(Date.now() / 1000);
  const status = s.paid || s.bank ? "complete" : s.expired || s.expires_at <= now ? "expired" : "open";
  const paymentIntent = s.paid || s.bank
    ? expandPaymentIntent
      ? {
          id: `pi_mock_${suffix}`,
          object: "payment_intent",
          latest_charge: `ch_mock_${suffix}`,
          amount: s.amount,
          customer: s.customer ?? null,
          payment_method: `pm_mock_${suffix}`,
          status: s.paid ? "succeeded" : s.bank === "failed" ? "requires_payment_method" : "processing",
        }
      : `pi_mock_${suffix}`
    : null;
  return {
    id: s.id,
    object: "checkout.session",
    mode: "payment",
    amount_total: s.amount,
    currency: "usd",
    customer_email: s.email,
    customer: s.customer ?? null,
    payment_method_types: s.methods ?? ["card"],
    metadata: s.metadata,
    client_reference_id: s.metadata.invoice_id ?? null,
    payment_status: s.paid ? "paid" : "unpaid",
    status,
    payment_intent: paymentIntent,
    success_url: s.success_url,
    cancel_url: s.cancel_url,
    expires_at: s.expires_at,
    locale: s.locale ?? null,
    url: status === "open" ? `${env.appUrl}/dev/stripe-checkout/${s.id}` : null,
  } as unknown as Stripe.Checkout.Session;
}

/** Test-only controls for the fake, used by the /dev/stripe-* routes. */
export const stripeMockControls = {
  /** Finishes mock onboarding: the account can now receive transfers and payouts. */
  completeOnboarding(accountId: string) {
    const st = mockState();
    const a = st.accounts.get(accountId) ?? { id: accountId, email: null, ready: false };
    a.ready = true;
    st.accounts.set(accountId, a);
    return mockAccountObject(a);
  },
  /** The session as the fake knows it, or null (for example after a dev server restart). */
  session(id: string): MockSession | null {
    return mockState().sessions.get(id) ?? null;
  },
  /**
   * Finishes a mock Checkout session and returns the checkout.session.completed event Stripe would send:
   * paid by card, or (method "bank") a US bank account payment that is still processing.
   */
  paySession(id: string, fallback: { amount: number; metadata: Record<string, string>; success_url: string }, method: "card" | "bank" = "card"): Stripe.Event {
    const st = mockState();
    const s =
      st.sessions.get(id) ??
      ({ id, amount: fallback.amount, name: "", email: null, metadata: fallback.metadata, success_url: fallback.success_url, cancel_url: fallback.success_url, expires_at: Math.floor(Date.now() / 1000) + 3600, paid: false } satisfies MockSession);
    if (method === "bank") s.bank = "processing";
    else s.paid = true;
    st.sessions.set(id, s);
    return mockEvent("checkout.session.completed", mockSessionObject(s));
  },
  /**
   * Settles a processing mock bank payment: returns checkout.session.async_payment_succeeded or _failed,
   * or null when the session has no bank payment processing.
   */
  settleBankPayment(id: string, outcome: "succeeded" | "failed"): Stripe.Event | null {
    const s = mockState().sessions.get(id);
    if (!s || s.bank !== "processing") return null;
    s.bank = outcome;
    if (outcome === "succeeded") s.paid = true;
    return mockEvent(`checkout.session.async_payment_${outcome}`, mockSessionObject(s));
  },
  accountEvent(accountId: string): Stripe.Event {
    const a = mockState().accounts.get(accountId) ?? { id: accountId, email: null, ready: true };
    return mockEvent("account.updated", mockAccountObject(a), accountId);
  },
  failNextTransfer(accountId: string) {
    mockState().failNextTransfer.add(accountId);
  },
};

function mockEvent(type: string, object: unknown, account?: string): Stripe.Event {
  return {
    id: mockId("evt"),
    object: "event",
    type,
    api_version: null,
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 0,
    request: { id: null, idempotency_key: null },
    account,
    data: { object },
  } as unknown as Stripe.Event;
}

/** Emails containing this make the fake decline off-session charges (the extra charge at pickup). */
export const MOCK_DECLINE_EMAIL_TAG = "card-declines";
/**
 * Emails containing this make the fake answer an off-session charge with an idempotency conflict (Stripe's answer
 * while an earlier request with the same key is still running): tests that such an answer never fails a charge.
 */
export const MOCK_IDEMPOTENCY_CONFLICT_EMAIL_TAG = "stripe-idem-conflict";
/** A saved payment method starting with this is always charged (tests of a retry that goes through). */
export const MOCK_GOOD_PAYMENT_METHOD = "pm_mock_ok";
/**
 * Emails containing this make the fake charge an off-session payment but lose the answer (a network error after
 * Stripe did the work): tests of the unclear outcome, which must be looked up, never charged again.
 */
export const MOCK_LOST_RESPONSE_EMAIL_TAG = "stripe-timeout";
/**
 * A destination account id containing this makes the fake make the first transfer of each order but lose the
 * answer (tests of a transfer whose outcome is unclear, which must be looked up, never paid twice).
 */
export const MOCK_LOSE_FIRST_TRANSFER_TAG = "losefirst";

function mockChargeAmount(st: MockState, chargeId: string): number | null {
  const c = st.charges.get(chargeId);
  if (c) return c.amount;
  const s = st.sessions.get(`cs_mock_${chargeId.replace(/^ch_mock_/, "")}`);
  return s ? s.amount : null;
}

function mockIntentAmount(st: MockState, pi: string): number | null {
  for (const c of st.charges.values()) if (c.paymentIntent === pi) return c.amount;
  const s = st.sessions.get(`cs_mock_${pi.replace(/^pi_mock_/, "")}`);
  return s && (s.paid || s.bank === "succeeded") ? s.amount : null;
}

let mockSigner: Stripe | null = null;

function mockStripe(): StripeLike {
  const st = mockState();
  // The real library's webhook helpers are pure crypto (no network), so the fake verifies signatures for real.
  mockSigner ??= new Stripe("sk_test_mock_not_used");
  const signer = mockSigner;
  return {
    accounts: {
      async create(params) {
        const a: MockAccount = { id: mockId("acct"), email: params.email ?? null, ready: false };
        st.accounts.set(a.id, a);
        return mockAccountObject(a);
      },
      async retrieve(id) {
        // Unknown ids (seeded demo accounts, or accounts created before a dev server restart) count as ready.
        const a = st.accounts.get(id) ?? { id, email: null, ready: true };
        return mockAccountObject(a);
      },
      async createLoginLink(id) {
        return { object: "login_link", created: Math.floor(Date.now() / 1000), url: `${env.appUrl}/dev/stripe-express/${id}` } as Stripe.LoginLink;
      },
    },
    accountLinks: {
      async create(params) {
        const q = new URLSearchParams({ return_url: params.return_url ?? "", refresh_url: params.refresh_url ?? "" });
        return {
          object: "account_link",
          created: Math.floor(Date.now() / 1000),
          expires_at: Math.floor(Date.now() / 1000) + 300,
          url: `${env.appUrl}/dev/stripe-onboarding/${params.account}?${q}`,
        } as Stripe.AccountLink;
      },
    },
    checkout: {
      sessions: {
        async create(params) {
          const item = params.line_items?.[0];
          const s: MockSession = {
            id: mockId("cs"),
            amount: (item?.price_data?.unit_amount ?? 0) * (item?.quantity ?? 1),
            name: String(item?.price_data?.product_data?.name ?? ""),
            email: params.customer_email ?? null,
            metadata: Object.fromEntries(Object.entries(params.metadata ?? {}).map(([k, v]) => [k, String(v)])),
            success_url: params.success_url ?? "",
            cancel_url: params.cancel_url ?? "",
            expires_at: params.expires_at ?? Math.floor(Date.now() / 1000) + 24 * 3600,
            paid: false,
            locale: params.locale ?? null,
            customer: typeof params.customer === "string" ? params.customer : null,
            methods: params.allowed_payment_method_types ?? ["card"],
          };
          st.sessions.set(s.id, s);
          return mockSessionObject(s);
        },
        async retrieve(id, params) {
          const s = st.sessions.get(id);
          if (!s) {
            // After a dev server restart the fake has forgotten the session; treat it as expired so a new one is made.
            const err = new Stripe.errors.StripeInvalidRequestError({ message: `No such checkout.session: ${id}`, type: "invalid_request_error" });
            throw err;
          }
          return mockSessionObject(s, Boolean(params?.expand?.includes("payment_intent")));
        },
        async expire(id) {
          const s = st.sessions.get(id);
          if (!s) throw new Stripe.errors.StripeInvalidRequestError({ message: `No such checkout.session: ${id}`, type: "invalid_request_error" });
          if (s.paid || s.bank) {
            throw new Stripe.errors.StripeInvalidRequestError({ message: "Only Checkout Sessions with a status of open can be expired.", type: "invalid_request_error" });
          }
          s.expired = true;
          return mockSessionObject(s);
        },
      },
    },
    charges: {
      /** The charge behind a finished mock session (ch_mock_<suffix> pairs with cs_mock_<suffix>). */
      async retrieve(id) {
        const offSession = st.charges.get(id);
        if (offSession) {
          return {
            id,
            object: "charge",
            amount: offSession.amount,
            paid: true,
            payment_intent: offSession.paymentIntent,
            receipt_url: `${env.appUrl}/dev/stripe-receipt/${id}`,
            payment_method_details: { type: "card", card: { last4: "4242", brand: "visa" } },
          } as unknown as Stripe.Charge;
        }
        const suffix = id.replace(/^ch_mock_/, "");
        const s = st.sessions.get(`cs_mock_${suffix}`);
        if (!s || !(s.paid || s.bank)) {
          throw new Stripe.errors.StripeInvalidRequestError({ message: `No such charge: ${id}`, type: "invalid_request_error" });
        }
        const details = s.bank
          ? { type: "us_bank_account", us_bank_account: { last4: "6789", bank_name: "STRIPE TEST BANK" } }
          : { type: "card", card: { last4: "4242", brand: "visa" } };
        return {
          id,
          object: "charge",
          amount: s.amount,
          paid: true,
          receipt_url: `${env.appUrl}/dev/stripe-receipt/${id}`,
          payment_method_details: details,
        } as unknown as Stripe.Charge;
      },
    },
    customers: {
      async create(params) {
        const c: MockCustomer = { id: mockId("cus"), email: params.email ?? null };
        st.customers.set(c.id, c);
        return { id: c.id, object: "customer", email: c.email, name: params.name ?? null } as unknown as Stripe.Customer;
      },
    },
    paymentIntents: {
      /**
       * Off-session charge of a saved card. The fake declines when the customer's email contains
       * MOCK_DECLINE_EMAIL_TAG (tests of the failed extra charge at pickup), like Stripe's decline test cards,
       * unless the payment method starts with MOCK_GOOD_PAYMENT_METHOD.
       */
      async create(params, options) {
        const key = options?.idempotencyKey;
        if (key && st.intentsByKey.has(key)) return st.intentsByKey.get(key)!;
        const customer = typeof params.customer === "string" ? params.customer : null;
        const email = customer ? (st.customers.get(customer)?.email ?? "") : "";
        if (email.includes(MOCK_IDEMPOTENCY_CONFLICT_EMAIL_TAG)) {
          throw new Stripe.errors.StripeIdempotencyError({
            message: "There is currently another in-progress request using this Idempotent Key (test).",
            type: "idempotency_error",
          });
        }
        if (email.includes(MOCK_DECLINE_EMAIL_TAG) && !String(params.payment_method ?? "").startsWith(MOCK_GOOD_PAYMENT_METHOD)) {
          throw new Stripe.errors.StripeCardError({ message: "Your card was declined.", type: "card_error", code: "card_declined", decline_code: "generic_decline" });
        }
        const suffix = mockId("x").replace(/^x_mock_/, "");
        const charge: MockCharge = { id: `ch_mock_${suffix}`, paymentIntent: `pi_mock_${suffix}`, amount: params.amount, customer };
        st.charges.set(charge.id, charge);
        const pi = {
          id: charge.paymentIntent,
          object: "payment_intent",
          amount: params.amount,
          currency: params.currency,
          customer,
          payment_method: params.payment_method ?? null,
          latest_charge: charge.id,
          status: "succeeded",
          metadata: params.metadata ?? {},
        } as unknown as Stripe.PaymentIntent;
        if (key) st.intentsByKey.set(key, pi);
        st.intents.set(pi.id, pi);
        if (email.includes(MOCK_LOST_RESPONSE_EMAIL_TAG)) {
          throw new Stripe.errors.StripeConnectionError({ message: "An error occurred with our connection to Stripe (test: answer lost).", type: "api_error" });
        }
        return pi;
      },
      async list(params) {
        const customer = typeof params.customer === "string" ? params.customer : null;
        const data = [...st.intents.values()].filter((pi) => !customer || pi.customer === customer).reverse();
        return { data: data.slice(0, params.limit ?? 10) };
      },
    },
    refunds: {
      async create(params, options) {
        const key = options?.idempotencyKey;
        if (key && st.refundsByKey.has(key)) return st.refundsByKey.get(key)!;
        const pi = String(params.payment_intent ?? "");
        const paidAmount = mockIntentAmount(st, pi);
        if (paidAmount === null) {
          throw new Stripe.errors.StripeInvalidRequestError({ message: `No such payment_intent: '${pi}'`, type: "invalid_request_error" });
        }
        const already = st.refunded.get(pi) ?? 0;
        const amount = params.amount ?? paidAmount - already;
        if (amount <= 0 || already + amount > paidAmount) {
          throw new Stripe.errors.StripeInvalidRequestError({ message: "Refund amount is greater than the unrefunded amount on the charge.", type: "invalid_request_error" });
        }
        st.refunded.set(pi, already + amount);
        const r = { id: mockId("re"), object: "refund", amount, payment_intent: pi, status: "succeeded" } as unknown as Stripe.Refund;
        if (key) st.refundsByKey.set(key, r);
        return r;
      },
    },
    transfers: {
      async create(params, options) {
        const key = options?.idempotencyKey;
        if (key && st.transfersByKey.has(key)) {
          const earlier = st.transfers.get(st.transfersByKey.get(key)!)!;
          // Like Stripe: the same key with other parameters is refused.
          if (earlier.amount !== params.amount) {
            throw new Stripe.errors.StripeIdempotencyError({ message: "Keys for idempotent requests can only be used with the same parameters they were first used with.", type: "idempotency_error" });
          }
          return earlier;
        }
        // Like Stripe: a transfer from a charge cannot be larger than that charge.
        if (params.source_transaction) {
          const chargeAmount = mockChargeAmount(st, params.source_transaction);
          if (chargeAmount !== null && (params.amount ?? 0) > chargeAmount) {
            throw new Stripe.errors.StripeInvalidRequestError({
              message: "The transfer amount exceeds the amount of the source transaction.",
              type: "invalid_request_error",
            });
          }
        }
        const destination = String(params.destination);
        const account = st.accounts.get(destination) ?? { id: destination, email: null, ready: true };
        if (st.failNextTransfer.delete(destination) || !account.ready) {
          throw new Stripe.errors.StripeInvalidRequestError({
            message: "Your destination account needs to have at least one of the following capabilities enabled: transfers",
            type: "invalid_request_error",
          });
        }
        const t = {
          id: mockId("tr"),
          object: "transfer",
          amount: params.amount,
          currency: params.currency,
          destination,
          transfer_group: params.transfer_group ?? null,
          source_transaction: params.source_transaction ?? null,
          metadata: params.metadata ?? {},
          created: Math.floor(Date.now() / 1000),
          reversed: false,
        } as unknown as Stripe.Transfer;
        st.transfers.set(t.id, t);
        if (key) st.transfersByKey.set(key, t.id);
        const group = String(params.transfer_group ?? "");
        if (destination.includes(MOCK_LOSE_FIRST_TRANSFER_TAG) && group && !st.lostTransferGroups.has(group)) {
          st.lostTransferGroups.add(group);
          throw new Stripe.errors.StripeConnectionError({ message: "An error occurred with our connection to Stripe (test: answer lost).", type: "api_error" });
        }
        return t;
      },
      async list(params) {
        const data = [...st.transfers.values()].filter((t) => !params.transfer_group || t.transfer_group === params.transfer_group);
        return { data };
      },
    },
    webhooks: {
      constructEvent(payload, header, secret) {
        return signer.webhooks.constructEvent(payload, header, secret);
      },
    },
  };
}
