import { notFound } from "next/navigation";
import { BrandShell } from "@/components/brand-shell";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import type { Locale } from "@/i18n/config";
import { getLocale, getT } from "@/i18n/server";
import type { Translator } from "@/i18n/translate";
import { LINK_TTL_MINUTES } from "@/lib/auth/links";
import { formatDate, formatDateTime, windowLabel } from "@/lib/format";
import { firstNameOf, invoiceNumber } from "@/lib/order-notifications";
import { estimatedReturn } from "@/lib/estimated-return";
import { cancelQuote, orderNumber, type OrderRow } from "@/lib/orders";
import { formatCents, invoiceLineItems, orderRushPct } from "@/lib/pricing";
import { loadPayments, netPaid, receiptPdfUrl, bookingChargeCents } from "@/lib/payments";
import { buildReceipt, cardLabel, returnLine } from "@/lib/receipt";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cancelMyOrder } from "./actions";
import { RequestLinkForm } from "./request-link-form";
import { TipBox } from "@/components/tip-box";
import { tipWindow } from "@/lib/tip-logic";
import { loadTip, tipViewer, type TipAccess } from "@/lib/tips";
import { orderViewTokenValid, withOrderToken } from "@/lib/order-access";

export async function generateMetadata() {
  const t = await getT("order");
  return { title: t("metaTitle") };
}
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type OrderT = Translator<"order">;

const STEPS: { status: OrderRow["status"] | "paid"; label: Parameters<OrderT>[0] }[] = [
  { status: "pending", label: "stepPending" },
  { status: "paid", label: "stepPaid" },
  { status: "accepted", label: "stepAccepted" },
  { status: "picked_up", label: "stepPickedUp" },
  { status: "washing", label: "stepWashing" },
  { status: "out_for_delivery", label: "stepOutForDelivery" },
  { status: "delivered", label: "stepDelivered" },
];
/** The last step done for each status. Step 1 ("Payment received") is done once the booking is paid. */
const STEP_INDEX: Record<string, number> = {
  awaiting_payment: 0,
  pending: 1,
  pending_out_of_area: 1,
  waiting_for_runners: 1,
  accepted: 2,
  picked_up: 3,
  washing: 4,
  out_for_delivery: 5,
  delivered: 6,
  completed: 6,
};

function maskEmail(email: string | null) {
  if (!email) return null;
  const [user, domain] = email.split("@");
  if (!domain) return null;
  return `${user.slice(0, 1)}${"*".repeat(Math.max(2, user.length - 1))}@${domain}`;
}

function stateMessage(order: OrderRow, t: OrderT) {
  switch (order.status) {
    case "waiting_for_runners":
      return t("stateWaitingRunners");
    case "pending_out_of_area":
      return t("stateOutOfArea");
    case "pending":
      return t("statePending");
    default:
      return null;
  }
}

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; notice?: string; error?: string; paid?: string; payment?: string; k?: string; c?: string }>;
}) {
  const { id } = await params;
  const { new: isNew, notice, error, paid, payment: tipPayment, k: tipK, c: orderToken } = await searchParams;
  if (!UUID.test(id)) notFound();
  const locale: Locale = await getLocale();
  const t = await getT("order");

  const service = createServiceClient();
  const { data: order } = await service.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // The customer's own link (c, in every customer email and customer page) opens the customer's view of this order,
  // whoever is signed in on the device: nobody, an admin or a Linen Concierge (Robert, 2026-12-18). It never grants
  // an admin or Linen Concierge page, and opens no other order.
  const byLink = orderViewTokenValid(order.id, orderToken);
  const signedInOwner = Boolean(user?.email && order.email && user.email.toLowerCase() === order.email.toLowerCase());
  const isOwner = signedInOwner || byLink;
  const { data: isAdmin } = user ? await supabase.rpc("is_admin") : { data: false };
  // The "Add a tip" button in the "your laundry is back" email carries a tipping code (payment + k), valid only while
  // the 7-day tip window is open. The link decides the view, not the sign-in (Robert, 2026-12-18): whoever opens it
  // sees the customer's order with the tip box, signed out, as an admin or as a Linen Concierge. Only the Linen
  // Concierge who did the order cannot tip themselves (tipViewer answers own_order).
  const tipAccess: TipAccess | null =
    tipPayment && tipK ? { payment: tipPayment, k: tipK, c: byLink ? orderToken : null } : byLink ? { c: orderToken } : null;
  const viewer = await tipViewer(order, tipAccess);
  const tipByCode = Boolean(tipAccess) && viewer === "allowed" && !isOwner;
  // The customer's view: the customer (signed in or by their link) or a valid tipping code. Otherwise an admin's view.
  const customerView = isOwner || tipByCode || (Boolean(tipAccess) && viewer === "own_order");
  const canView = customerView || Boolean(isAdmin);
  // Links on this page keep the customer's access when they arrived by their link, so they never lose it mid-flow.
  const keepAccess = (path: string) => (byLink ? withOrderToken(path, order.id) : path);

  if (!canView) {
    return (
      <BrandShell>
        <div className="mx-auto max-w-xl card mt-6" data-testid="order-public">
          <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">{t("orderLabel", { number: orderNumber(order.id) })}</p>
          <h1 className="text-3xl text-navy mb-3">{isNew ? t("thanksTitle") : t("publicTitle")}</h1>
          <p className="text-muted mb-5">{t("privacyNote")}</p>
          <RequestLinkForm orderId={order.id} maskedEmail={maskEmail(order.email)} ttlMinutes={LINK_TTL_MINUTES.customer} />
        </div>
      </BrandShell>
    );
  }

  const settings = await getSettings();
  const [{ data: invoice }, { data: runner }] = await Promise.all([
    service.from("invoices").select("*").eq("order_id", order.id).maybeSingle(),
    order.runner_id ? service.from("runners").select("name").eq("id", order.runner_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const quote = cancelQuote(order, settings, locale);
  const stepIndex = STEP_INDEX[order.status];
  const ended = order.status === "canceled" || order.status === "no_show";
  const ret = estimatedReturn(order, new Date(), locale);
  const message = stateMessage(order, t);
  const bags = order.actual_bags ?? order.estimated_bags;
  const payments = await loadPayments(order.id);
  const succeeded = payments.filter((p) => p.status === "succeeded");
  const paidSoFar = netPaid(payments);
  const latest = succeeded[succeeded.length - 1] ?? null;
  const receipt = latest ? await buildReceipt(order, latest, locale, payments) : null;
  const isPaid = invoice?.status === "paid";
  // Paid upfront and something is still due (the extra at pickup was declined): pay it with another card.
  const due = invoice && invoice.status === "unpaid" ? Math.max(0, invoice.amount_cents - paidSoFar) : 0;
  const awaiting = order.status === "awaiting_payment";
  const bookingCents = awaiting ? bookingChargeCents(settings, order.rush, order) : 0;
  const backLine = returnLine(order, locale);
  // Tips open at delivery for 7 days; only the customer can tip (an admin sees the tip, not the box).
  const tip = await loadTip(order.id);
  const window = tipWindow(order);
  const canActOnTip = viewer === "allowed";
  const tipBox = (
    <TipBox
      orderId={order.id}
      tip={tip}
      window={window}
      runnerFirstName={runner ? firstNameOf(runner.name) : null}
      canAct={canActOnTip}
      access={tipByCode || byLink ? tipAccess : null}
      staffNote={viewer === "staff"}
      ownOrderNote={viewer === "own_order"}
      locale={locale}
    />
  );
  // On a delivered or completed order the receipt card's big number is the order total; before that, this payment.
  const finished = order.status === "delivered" || order.status === "completed";
  const headlineAmount = finished && receipt ? formatCents(invoice?.amount_cents ?? order.total_cents) : receipt?.amount;

  return (
    <BrandShell>
      <div className="mx-auto max-w-2xl space-y-5" data-testid="order-private" data-view={customerView ? "customer" : "staff"}>
        <div>
          <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">{t("orderLabel", { number: orderNumber(order.id) })}</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl text-navy">{t("hi", { name: firstNameOf(order.name) })}</h1>
            <StatusBadge status={order.status} />
          </div>
        </div>

        {notice === "canceled" ? (
          <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
            {t("noticeCanceled")}
          </div>
        ) : null}
        {error ? (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
            {error}
          </div>
        ) : null}
        {awaiting ? (
          <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm space-y-2" data-testid="awaiting-payment">
            <p>{t("awaitingPayment", { amount: formatCents(bookingCents) })}</p>
            <a className="btn btn-gold" href={keepAccess(`/order/${order.id}/pay`)} data-testid="pay-button">
              {t("checkoutCanceledPay")}
            </a>
          </div>
        ) : null}
        {receipt && latest ? (
          <section className="card border-2 border-green-300" data-testid="payment-receipt" aria-labelledby="receipt-title">
            <div className="flex items-start gap-3 mb-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-800 text-lg" aria-hidden="true">
                &#10003;
              </span>
              <div>
                <h2 id="receipt-title" className="text-2xl text-navy" data-testid="invoice-paid">
                  {t("receiptTitle")}
                </h2>
                {paid ? (
                  <p className="text-sm text-green-900" role="status" data-testid="payment-notice">
                    {t("paidThanks")}
                  </p>
                ) : null}
              </div>
              <span className="ml-auto text-2xl font-semibold text-navy" data-testid="receipt-amount">
                {headlineAmount}
              </span>
            </div>
            <p className="text-sm text-muted">
              <span data-testid="receipt-date">{t("receiptPaidOn", { when: receipt.paidAt })}</span>
              {receipt.card ? (
                <>
                  {" · "}
                  <span data-testid="receipt-method">{receipt.card}</span>
                </>
              ) : null}
            </p>
            <p className="text-xs text-muted mb-3">
              {t("invoiceTitle", { number: invoiceNumber(order.id) })} · {receipt.kindLabel}
            </p>
            <ul className="text-sm space-y-1 mb-3" data-testid="receipt-lines">
              {receipt.lines.map((l, i) => (
                <li key={`${l.label}-${i}`} className={`flex justify-between gap-4 ${l.strong ? "font-semibold border-t border-stone pt-2" : ""}`}>
                  <span>{l.label}</span>
                  <span>{l.amount}</span>
                </li>
              ))}
            </ul>
            {backLine ? (
              <p className="rounded-lg bg-cream-2 px-4 py-3 text-sm font-medium text-navy mb-3" data-testid="receipt-back">
                {backLine}
              </p>
            ) : null}
            {/* Tips open at delivery for 7 days: right under "Your laundry was delivered", above the receipt buttons. */}
            {window.state === "open" || tip ? <div className="mb-3">{tipBox}</div> : null}
            <div className="flex flex-wrap gap-3">
              <a className="btn btn-gold" href={receiptPdfUrl(order.id, latest.id)} data-testid="receipt-download">
                {t("receiptDownload")}
              </a>
              {latest.receipt_url ? (
                <a className="btn btn-outline" href={latest.receipt_url} target="_blank" rel="noopener noreferrer" data-testid="receipt-link">
                  {t("receiptView")}
                </a>
              ) : null}
            </div>
            {succeeded.length > 1 || payments.some((p) => p.refunded_cents > 0) ? (
              <div className="mt-4 border-t border-stone pt-3">
                <h3 className="text-sm font-semibold text-navy mb-2">{t("receiptsTitle")}</h3>
                <ul className="text-sm space-y-2" data-testid="payments-list">
                  {succeeded.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2" data-testid={`payment-${p.kind}`}>
                      <span>
                        {formatCents(p.amount_cents)} · {formatDateTime(p.paid_at ?? p.created_at, locale)}
                        {cardLabel(p, locale) ? ` · ${cardLabel(p, locale)}` : ""}
                        {p.refunded_cents > 0 ? <span className="block text-muted">{t("receiptRefunded", { amount: formatCents(p.refunded_cents) })}</span> : null}
                      </span>
                      <a className="underline text-navy" href={receiptPdfUrl(order.id, p.id)}>
                        {t("receiptDownload")}
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="text-sm font-semibold mt-2" data-testid="paid-so-far">
                  {t("paidSoFar")}: {formatCents(paidSoFar)}
                </p>
              </div>
            ) : null}
          </section>
        ) : null}
        {paid && invoice && !isPaid && !receipt ? (
          <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status" data-testid="payment-notice">
            {invoice.bank_payment_pending_since ? t("paidBankPending") : t("paidConfirming")}
          </div>
        ) : null}
        {message ? <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm">{message}</div> : null}

        {!ended && stepIndex !== undefined ? (
          <ol className="card space-y-3" aria-label={t("progressAria")}>
            {STEPS.map((s, i) => {
              // "Payment received" is done only once something was paid (orders booked before upfront payments pay later).
              const done = i <= stepIndex && (s.status !== "paid" || paidSoFar > 0 || isPaid);
              return (
              <li key={s.status} className="flex items-center gap-3" data-done={done ? "yes" : "no"}>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    done ? "bg-navy text-cream" : "border border-stone text-muted"
                  }`}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className={done ? "text-navy font-medium" : "text-muted"} data-testid={`step-${s.status}`}>
                  {s.status === "paid" && paidSoFar > 0 ? t("stepPaidAmount", { amount: formatCents(paidSoFar) }) : t(s.label)}
                  {s.status === "accepted" && runner ? `: ${firstNameOf(runner.name)}` : ""}
                </span>
              </li>
              );
            })}
          </ol>
        ) : null}

        {/* No receipt card (an order from before upfront payments): the tip box stands on its own here. */}
        {receipt && latest ? null : tipBox}

        <div className="card text-sm space-y-2">
          <div className="flex justify-between gap-4">
            <span className="text-muted">{t("pickup")}</span>
            <span className="text-right">
              {formatDate(order.pickup_date, locale)}, {windowLabel(order.window, locale)}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted">{t("address")}</span>
            <span className="text-right">
              {order.street}, {order.city} {order.zip}
            </span>
          </div>
          {runner ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">{t("yourRunner")}</span>
              <span>{firstNameOf(runner.name)}</span>
            </div>
          ) : null}
          {ret ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">{t("estimatedReturn")}</span>
              <span data-testid="estimated-return">{ret}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <span className="text-muted">{order.actual_bags ? t("bags") : t("estimatedBags")}</span>
            <span>{bags}</span>
          </div>
          <p className="text-xs text-muted" data-testid="bag-definition">
            {(await getT("common"))("bagDef")}
          </p>
          {order.rush ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">{t("rushService")}</span>
              <span data-testid="order-rush">{t("rushYes", { pct: orderRushPct(order) })}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <span className="text-muted">{order.actual_bags || ended ? t("total") : t("estimatedTotal")}</span>
            <span className="font-medium">{formatCents(order.total_cents)}</span>
          </div>
        </div>

        {invoice && (!isPaid || !receipt) ? (
          <div className="card" data-testid="invoice">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-xl text-navy">{t("invoiceTitle", { number: invoiceNumber(order.id) })}</h2>
              <StatusBadge status={invoice.status} />
            </div>
            <ul className="text-sm space-y-1 mb-3">
              {invoiceLineItems(order, locale, settings.min_bags).map((l) => (
                <li key={l.label} className="flex justify-between gap-4">
                  <span>{l.label}</span>
                  <span>{formatCents(l.cents)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-4 border-t border-stone pt-2 font-semibold">
                <span>{t("total")}</span>
                <span>{formatCents(invoice.amount_cents)}</span>
              </li>
            </ul>
            {invoice.status === "unpaid" && invoice.bank_payment_pending_since ? (
              <p className="rounded-lg bg-cream-2 px-4 py-3 text-sm" data-testid="bank-payment-processing">
                {t("bankProcessing", { when: formatDateTime(invoice.bank_payment_pending_since, locale) })}
              </p>
            ) : invoice.status === "unpaid" && paidSoFar > 0 ? (
              <div className="rounded-lg bg-gold-light border-l-4 border-gold px-4 py-3 text-sm space-y-2" data-testid="balance-due">
                <p>{t("paidSoFar")}: {formatCents(paidSoFar)}</p>
                <p className="text-red-900">{t("balanceDue", { amount: formatCents(due) })}</p>
                <a className="btn btn-gold" href={keepAccess(`/order/${order.id}/pay`)} data-testid="pay-button">
                  {t("balanceButton", { amount: formatCents(due) })}
                </a>
              </div>
            ) : invoice.status === "unpaid" ? (
              <div className="rounded-lg bg-gold-light border-l-4 border-gold px-4 py-3 text-sm space-y-2">
                {invoice.bank_payment_failed_at ? (
                  <p className="text-red-900" data-testid="bank-payment-failed">
                    {t("bankFailed")}
                  </p>
                ) : null}
                <p>{t("payNote")}</p>
                {/* Plain link to a route that opens Stripe Checkout (not a server action). */}
                <a className="btn btn-gold" href={keepAccess(`/order/${order.id}/pay`)} data-testid="pay-button">
                  {t("payButton", { amount: formatCents(invoice.amount_cents) })}
                </a>
              </div>
            ) : invoice.status === "paid" ? (
              <p className="text-sm text-green-900" data-testid="invoice-paid">
                {t("receiptPaidOn", { when: formatDateTime(invoice.paid_at, locale) })}
              </p>
            ) : null}
          </div>
        ) : null}

        {isOwner && quote.allowed ? (
          <form action={cancelMyOrder} className="card space-y-3">
            <input type="hidden" name="order_id" value={order.id} />
            {byLink ? <input type="hidden" name="c" value={orderToken} /> : null}
            <h2 className="text-lg text-navy">{t("cancelTitle")}</h2>
            <p className="text-sm text-muted">
              {quote.feeCents > 0
                ? t("cancelLateFee", { fee: formatCents(quote.feeCents) })
                : t("cancelFree")}
            </p>
            <label className="block">
              <span className="field-label">{t("cancelReason")}</span>
              <input name="reason" className="field" maxLength={300} />
            </label>
            <SubmitButton className="btn btn-outline" pendingLabel={t("canceling")}>
              {quote.feeCents > 0 ? t("cancelAndPay", { fee: formatCents(quote.feeCents) }) : t("cancelPickup")}
            </SubmitButton>
          </form>
        ) : null}
      </div>
    </BrandShell>
  );
}
