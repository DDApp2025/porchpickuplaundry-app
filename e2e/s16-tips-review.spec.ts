import { expect, test, type APIRequestContext } from "@playwright/test";
import { seedApprovedRunner } from "./admin-helpers";
import { extractLink, latestEmail, service, signInAsAdmin, stripeReadyColumns } from "./helpers";
import { paymentsOf, sendStripeEvent } from "./payment-helpers";
import { cron, deliverInDb, paidOrder, postCard, postTip, receiptAccess, tipsOf, type Access } from "./tip-helpers";

// The review of the tips work (commit 3630ac3): refunds seen across several charges, a second charge recorded at
// the same moment, open payment pages closed, unclear Stripe answers never failing a tip, who may tip, refunded and
// reversed tips, and lost charges looked up with their own key.

test.beforeAll(async () => {
  for (let i = 0; i < 3; i++) await seedApprovedRunner(`s16-launch-${i}`, ["89199"]);
});

/** Delivered, back on the receipt page, with the tip box's access read: ready to tip by form posts. */
async function readyToTip(page: import("@playwright/test").Page, request: APIRequestContext, prefix: string, overrides: Record<string, string> = {}) {
  const ctx = await paidOrder(page, request, prefix, overrides);
  await deliverInDb(ctx.b.orderId, ctx.runner.id);
  await page.goto(ctx.receiptUrl);
  const access = await receiptAccess(page);
  return { ...ctx, access, origin: new URL(page.url()).origin };
}

async function notesOf(orderId: string) {
  const { data } = await service().from("order_events").select("note").eq("order_id", orderId).eq("event_type", "note");
  return (data ?? []).map((r) => r.note ?? "");
}

async function adminTipMails(orderId: string) {
  const { data } = await service().from("email_log").select("to_email, subject").eq("template", "admin-tip-after-refund").eq("related_order_id", orderId);
  return data ?? [];
}

/** A tip paid through a Stripe payment page that is still open: the session id of that page. */
async function openTipPage(request: APIRequestContext, origin: string, orderId: string, cents: string, access: Access) {
  const res = await postCard(request, origin, orderId, cents, access);
  expect(res.status()).toBe(303);
  const location = res.headers()["location"] ?? "";
  expect(location).toContain("/dev/stripe-checkout/cs_mock_");
  return location.split("/").pop()!;
}

const vegasYear = () => Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }).slice(0, 4));

test("Review 1: an order with two charges refunded one by one in the Stripe dashboard flags the tip", async ({ page, request }) => {
  const db = service();
  const { b, access, origin } = await readyToTip(page, request, "s16-two-charges");
  expect((await postTip(request, origin, b.orderId, "300", access)).status()).toBe(303);
  expect((await tipsOf(b.orderId))[0]).toMatchObject({ status: "succeeded", transfer_status: "transferred" });

  // A second charge of the order (a pickup extra), paid.
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const { error } = await db.from("payments").insert({
    order_id: b.orderId,
    kind: "pickup_extra",
    amount_cents: 1799,
    status: "succeeded",
    stripe_charge_id: `ch_e2e_second_${tag}`,
    stripe_payment_intent_id: `pi_e2e_second_${tag}`,
    paid_at: new Date().toISOString(),
  });
  expect(error).toBeNull();
  const [booking, extra] = await paymentsOf(b.orderId);

  // The booking charge is refunded in full: the extra is still kept, so no flag yet.
  await sendStripeEvent(request, "charge.refunded", { id: booking.stripe_charge_id, object: "charge", amount: booking.amount_cents, amount_refunded: booking.amount_cents, payment_intent: booking.stripe_payment_intent_id });
  expect((await tipsOf(b.orderId))[0].refund_flagged_at).toBeNull();
  // Then the extra: everything is refunded now, across two events.
  await sendStripeEvent(request, "charge.refunded", { id: extra.stripe_charge_id, object: "charge", amount: extra.amount_cents, amount_refunded: extra.amount_cents, payment_intent: extra.stripe_payment_intent_id });
  const [tip] = await tipsOf(b.orderId);
  expect(tip.refund_flagged_at).toBeTruthy();
  expect(tip).toMatchObject({ transfer_status: "transferred", transferred_cents: 300 });
  expect((await adminTipMails(b.orderId)).length).toBeGreaterThan(0);
  // Stripe's refunds are kept per charge, apart from the app's own refunds (refunded_cents, read by the order's rules).
  const after = await paymentsOf(b.orderId);
  expect(after.map((p) => [p.stripe_refunded_cents, p.refunded_cents])).toEqual([
    [booking.amount_cents, 0],
    [1799, 0],
  ]);
});

test("Review 2: two charges recorded for one tip at the same moment: one is the tip, the other is refunded, nothing is sent twice", async ({ page, request }) => {
  const { b, runner, access, origin } = await readyToTip(page, request, "s16-race");
  await openTipPage(request, origin, b.orderId, "500", access);
  const [pending] = await tipsOf(b.orderId);
  expect(pending.status).toBe("pending");
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const pis = [`pi_e2e_a_${tag}`, `pi_e2e_b_${tag}`];
  const statuses = await Promise.all(
    pis.map((id) =>
      sendStripeEvent(request, "payment_intent.succeeded", {
        id,
        object: "payment_intent",
        status: "succeeded",
        amount: 500,
        latest_charge: null,
        metadata: { order_id: b.orderId, tip_id: pending.id, kind: "tip" },
      }),
    ),
  );
  expect(statuses).toEqual([200, 200]);
  const [tip] = await tipsOf(b.orderId);
  expect(tip.status).toBe("succeeded");
  expect(pis).toContain(tip.stripe_payment_intent_id);
  const loser = pis.find((p) => p !== tip.stripe_payment_intent_id)!;
  // The other charge went to the duplicate refund (the fake does not know these made-up charges, so the note says
  // it could not be refunded and asks for the dashboard; with a real charge it is refunded).
  expect((await notesOf(b.orderId)).some((n) => n.startsWith(`A second charge for the tip (${loser})`))).toBe(true);
  expect(tip).toMatchObject({ transfer_status: "transferred", transferred_cents: 500 });
  const { data: mails } = await service().from("email_log").select("id").eq("template", "runner-tip-received").eq("related_runner_id", runner.id);
  expect(mails).toHaveLength(1);
});

test("Review 3: a tip paid another way closes the tip's open payment page", async ({ page, request }) => {
  const { b, access, origin } = await readyToTip(page, request, "s16-close-page");
  const session = await openTipPage(request, origin, b.orderId, "500", access);
  const [pending] = await tipsOf(b.orderId);
  // The tip's charge succeeds without that page (for example the card on file, after a lost answer).
  expect(
    await sendStripeEvent(request, "payment_intent.succeeded", {
      id: `pi_e2e_other_${Date.now()}`,
      object: "payment_intent",
      status: "succeeded",
      amount: 500,
      latest_charge: null,
      metadata: { order_id: b.orderId, tip_id: pending.id, kind: "tip" },
    }),
  ).toBe(200);
  expect((await tipsOf(b.orderId))[0].status).toBe("succeeded");
  await page.goto(`/dev/stripe-checkout/${session}`);
  await expect(page.getByTestId("mock-session-expired")).toBeVisible();
});

test("Review 4 and 9: an unclear answer never fails a tip; a lost charge is found again with its own key", async ({ page, request }) => {
  // An idempotency conflict (another request with the key may still be running): pending, not failed, also after the cron.
  const conflict = await readyToTip(page, request, "s16-idem", { email: `stripe-idem-conflict-${Date.now()}@example.com` });
  const res = await postTip(request, conflict.origin, conflict.b.orderId, "500", conflict.access);
  expect(res.headers()["location"]).toContain("error=processing");
  let [tip] = await tipsOf(conflict.b.orderId);
  expect(tip.status).toBe("pending");
  expect(tip.failure_message).toContain("Outcome unclear");
  await service().from("tips").update({ created_at: new Date(Date.now() - 2 * 60_000).toISOString() }).eq("id", tip.id);
  expect((await cron(request)).status()).toBe(200);
  [tip] = await tipsOf(conflict.b.orderId);
  expect(tip.status).toBe("pending");
  // Nor can the customer open a second way to pay while it is being confirmed.
  const card = await postCard(request, conflict.origin, conflict.b.orderId, "500", conflict.access);
  expect(card.headers()["location"]).toContain("error=processing");

  // The charge was made but its answer was lost: the cron sends it again with the same key and records it, once.
  const lost = await readyToTip(page, request, "s16-lost", { email: `stripe-timeout-tip-${Date.now()}@example.com` });
  const res2 = await postTip(request, lost.origin, lost.b.orderId, "1000", lost.access);
  expect(res2.headers()["location"]).toContain("error=processing");
  [tip] = await tipsOf(lost.b.orderId);
  expect(tip.status).toBe("pending");
  await service().from("tips").update({ created_at: new Date(Date.now() - 2 * 60_000).toISOString() }).eq("id", tip.id);
  expect((await cron(request)).status()).toBe(200);
  [tip] = await tipsOf(lost.b.orderId);
  expect(tip).toMatchObject({ status: "succeeded", amount_cents: 1000, transfer_status: "transferred", transferred_cents: 1000 });
  expect(tip.stripe_payment_intent_id).toBeTruthy();
});

test("Review 6: admins cannot tip, the card route is a form post only, and receipt links cannot tip on their own", async ({ page, request, browser }) => {
  const customer = await browser.newPage();
  const { b, access, origin } = await readyToTip(customer, request, "s16-who");

  // (b) The card route changes the tip: a GET does nothing.
  const get = await request.get(`/order/${b.orderId}/tip/card?amount=500&payment=${access.payment}&k=${access.k}`, { maxRedirects: 0 });
  expect(get.status()).toBe(405);
  // A post from another site is refused.
  const foreign = await request.post(`/order/${b.orderId}/tip/card`, { form: { amount_cents: "500", ...access }, headers: { Origin: "https://evil.example" }, maxRedirects: 0 });
  expect(foreign.status()).toBe(403);
  expect(await tipsOf(b.orderId)).toHaveLength(0);

  // (c) The receipt link's own code (from the receipt email) is not a tipping code.
  const mail = await latestEmail(b.fields.email, { template: "customer-payment-receipt" });
  const receiptLink = new URL(extractLink(mail.body_text, "/receipt?payment="));
  const receiptCode = receiptLink.searchParams.get("t")!;
  expect(receiptCode).toHaveLength(32);
  const withReceiptCode = await postTip(request, origin, b.orderId, "500", { payment: access.payment, k: receiptCode });
  expect(withReceiptCode.headers()["location"]).toContain("/tip?amount=");
  // The tipping code belongs to this tip window: when the window changes, the old code stops working.
  const { data: order } = await service().from("orders").select("delivered_at").eq("id", b.orderId).single();
  await service().from("orders").update({ delivered_at: new Date(new Date(order!.delivered_at!).getTime() - 3600_000).toISOString() }).eq("id", b.orderId);
  const oldCode = await postTip(request, origin, b.orderId, "500", access);
  expect(oldCode.headers()["location"]).toContain("/tip?amount=");
  expect(await tipsOf(b.orderId)).toHaveLength(0);

  // (a) A signed-in admin sees the receipt but no tip box, and cannot tip even with the customer's code.
  await customer.goto(receiptLink.pathname + receiptLink.search);
  const fresh = await receiptAccess(customer);
  await signInAsAdmin(page);
  await page.goto(`/order/${b.orderId}/receipt?payment=${access.payment}`);
  await expect(page.getByTestId("payment-receipt-page")).toBeVisible();
  await expect(page.getByTestId("tip-box")).toHaveCount(0);
  const asAdmin = await page.request.post(`/order/${b.orderId}/tip/charge`, { form: { amount_cents: "500", ...fresh }, headers: { Origin: origin }, maxRedirects: 0 });
  expect(asAdmin.status()).toBe(303);
  expect(await tipsOf(b.orderId)).toHaveLength(0);
  // The customer, with the same code, can.
  expect((await postTip(request, origin, b.orderId, "500", fresh)).headers()["location"]).toContain("tip=");
  expect((await tipsOf(b.orderId))[0].status).toBe("succeeded");
  await customer.close();
});

test("Review 7: a tip refunded before it was sent is never sent; one refunded after it was sent flags the admin", async ({ page, request }) => {
  const db = service();
  // Not sent yet: the Linen Concierge's Stripe account cannot receive money.
  const first = await readyToTip(page, request, "s16-refund-before");
  await db.from("runners").update({ stripe_payouts_enabled: false, stripe_transfers_active: false, stripe_requirements: ["external_account"] }).eq("id", first.runner.id);
  await postTip(request, first.origin, first.b.orderId, "500", first.access);
  let [tip] = await tipsOf(first.b.orderId);
  expect(tip).toMatchObject({ status: "succeeded", transfer_status: "pending" });
  await sendStripeEvent(request, "charge.refunded", { id: tip.stripe_charge_id, object: "charge", amount: 500, amount_refunded: 500, payment_intent: tip.stripe_payment_intent_id });
  [tip] = await tipsOf(first.b.orderId);
  expect(tip).toMatchObject({ refunded_cents: 500, transfer_status: "canceled", transferred_cents: 0 });
  // The account becomes ready: the cron still sends nothing.
  await db.from("runners").update(stripeReadyColumns()).eq("id", first.runner.id);
  expect((await cron(request)).status()).toBe(200);
  [tip] = await tipsOf(first.b.orderId);
  expect(tip).toMatchObject({ transfer_status: "canceled", transferred_cents: 0 });
  expect(tip.stripe_transfer_id).toBeNull();

  // Already sent, then refunded at Stripe: recorded, the admin is told once, nothing is pulled back.
  const second = await readyToTip(page, request, "s16-refund-after");
  await postTip(request, second.origin, second.b.orderId, "300", second.access);
  [tip] = await tipsOf(second.b.orderId);
  expect(tip.transfer_status).toBe("transferred");
  await sendStripeEvent(request, "charge.refunded", { id: tip.stripe_charge_id, object: "charge", amount: 300, amount_refunded: 300, payment_intent: tip.stripe_payment_intent_id });
  await sendStripeEvent(request, "charge.refunded", { id: tip.stripe_charge_id, object: "charge", amount: 300, amount_refunded: 300, payment_intent: tip.stripe_payment_intent_id });
  [tip] = await tipsOf(second.b.orderId);
  expect(tip).toMatchObject({ refunded_cents: 300, transfer_status: "transferred", transferred_cents: 300 });
  const mails = await adminTipMails(second.b.orderId);
  expect(mails.length).toBeGreaterThan(0);
  expect(mails.every((m) => m.subject.includes("was refunded after it was sent"))).toBe(true);
  expect(new Set(mails.map((m) => m.to_email)).size).toBe(mails.length);
  await signInAsAdmin(page);
  await page.goto(`/admin/orders/${second.b.orderId}`);
  await expect(page.getByTestId("admin-tip-refunded-after-sent")).toBeVisible();
});

test("Review 8: a reversed tip transfer comes off the yearly totals of what was sent", async ({ page, request }) => {
  const { b, runner, access, origin } = await readyToTip(page, request, "s16-reversed");
  await postTip(request, origin, b.orderId, "1000", access);
  const [tip] = await tipsOf(b.orderId);
  expect(tip.transfer_status).toBe("transferred");
  const year = vegasYear();
  await signInAsAdmin(page);
  const rowOf = async () => {
    const csv = await (await page.request.get(`/admin/payouts/csv?year=${year}`)).text();
    expect(csv.split("\r\n")[0]).toBe('"year","runner","email","order_pay_sent","tips_sent","total_sent"');
    return csv.split("\r\n").find((l) => l.includes(runner.email)) ?? "";
  };
  expect(await rowOf()).toContain('"10.00"');
  expect(await sendStripeEvent(request, "transfer.reversed", { id: tip.stripe_transfer_id, object: "transfer", amount: 1000, amount_reversed: 1000, metadata: { tip_id: tip.id } })).toBe(200);
  expect((await tipsOf(b.orderId))[0].reversed_cents).toBe(1000);
  expect(await rowOf()).toContain(`"${year}","Riley Linen Concierge","${runner.email}","0.00","0.00","0.00"`);
});

test("Review 10: after the tip's payment page closed unpaid, the card on file is offered again, not called refused", async ({ page, request }) => {
  const { b, access, origin } = await readyToTip(page, request, "s16-page-closed");
  await openTipPage(request, origin, b.orderId, "500", access);
  // The page expired unpaid (what reconcilePendingTips records for an expired page).
  const [pending] = await tipsOf(b.orderId);
  await service().from("tips").update({ status: "failed", failure_message: "Payment page closed" }).eq("id", pending.id);

  await page.goto(`/order/${b.orderId}/tip?amount=500&payment=${access.payment}&k=${access.k}`);
  await expect(page.getByTestId("tip-page-closed")).toHaveText("The payment page closed before the tip was paid. Nothing was charged. You can still add a tip.");
  await expect(page.getByTestId("tip-error")).toHaveCount(0);
  await expect(page.getByTestId("tip-card")).toContainText("4242");
  await page.getByTestId("tip-confirm").click();
  await expect(page.getByTestId("tip-thanks")).toHaveText("You tipped $5.00. Thank you.");
  const [tip] = await tipsOf(b.orderId);
  expect(tip).toMatchObject({ status: "succeeded", method: "saved_card", attempts: pending.attempts + 1, transferred_cents: 500 });
  expect(await tipsOf(b.orderId)).toHaveLength(1);
});
