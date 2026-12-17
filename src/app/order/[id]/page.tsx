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
import { formatCents, invoiceLineItems, RUSH_PCT } from "@/lib/pricing";
import { brandName, paymentDetails } from "@/lib/receipt";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cancelMyOrder } from "./actions";
import { RequestLinkForm } from "./request-link-form";

export async function generateMetadata() {
  const t = await getT("order");
  return { title: t("metaTitle") };
}
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type OrderT = Translator<"order">;

const STEPS: { status: OrderRow["status"]; label: Parameters<OrderT>[0] }[] = [
  { status: "pending", label: "stepPending" },
  { status: "accepted", label: "stepAccepted" },
  { status: "picked_up", label: "stepPickedUp" },
  { status: "washing", label: "stepWashing" },
  { status: "out_for_delivery", label: "stepOutForDelivery" },
  { status: "delivered", label: "stepDelivered" },
];
const STEP_INDEX: Record<string, number> = {
  pending: 0,
  pending_out_of_area: 0,
  waiting_for_runners: 0,
  accepted: 1,
  picked_up: 2,
  washing: 3,
  out_for_delivery: 4,
  delivered: 5,
  completed: 5,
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
  searchParams: Promise<{ new?: string; notice?: string; error?: string; paid?: string }>;
}) {
  const { id } = await params;
  const { new: isNew, notice, error, paid } = await searchParams;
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
  const isOwner = Boolean(user?.email && order.email && user.email.toLowerCase() === order.email.toLowerCase());
  const { data: isAdmin } = user ? await supabase.rpc("is_admin") : { data: false };
  const canView = isOwner || Boolean(isAdmin);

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
  const isPaid = invoice?.status === "paid";
  const payment = isPaid ? await paymentDetails(invoice.stripe_charge_id) : null;
  const paidWith = payment?.last4
    ? payment.method === "bank"
      ? t("receiptBank", { last4: payment.last4 })
      : payment.brand
        ? t("receiptCard", { brand: brandName(payment.brand) ?? "", last4: payment.last4 })
        : t("receiptCardGeneric", { last4: payment.last4 })
    : null;
  // One line on when the laundry is back: delivered already, Rush same day, or about 24 hours after pickup.
  const backLine =
    order.status === "delivered" || order.status === "completed"
      ? order.delivered_at
        ? t("receiptDelivered", { when: formatDate(order.delivered_at, locale) })
        : null
      : ret
        ? order.rush
          ? t("receiptBackRush", { when: ret })
          : t("receiptBackBy", { when: ret })
        : null;

  return (
    <BrandShell>
      <div className="mx-auto max-w-2xl space-y-5" data-testid="order-private">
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
        {invoice && isPaid ? (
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
                {formatCents(invoice.amount_cents)}
              </span>
            </div>
            <p className="text-sm text-muted">
              <span data-testid="receipt-date">{t("receiptPaidOn", { when: formatDateTime(invoice.paid_at, locale) })}</span>
              {paidWith ? (
                <>
                  {" · "}
                  <span data-testid="receipt-method">{paidWith}</span>
                </>
              ) : null}
            </p>
            <p className="text-xs text-muted mb-3">{t("invoiceTitle", { number: invoiceNumber(order.id) })}</p>
            <ul className="text-sm space-y-1 mb-3" data-testid="receipt-lines">
              {invoiceLineItems(order, locale).map((l) => (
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
            {backLine ? (
              <p className="rounded-lg bg-cream-2 px-4 py-3 text-sm font-medium text-navy mb-3" data-testid="receipt-back">
                {backLine}
              </p>
            ) : null}
            {payment?.receiptUrl ? (
              <a className="btn btn-outline" href={payment.receiptUrl} target="_blank" rel="noopener noreferrer" data-testid="receipt-link">
                {t("receiptView")}
              </a>
            ) : null}
          </section>
        ) : null}
        {paid && invoice && !isPaid ? (
          <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status" data-testid="payment-notice">
            {invoice.bank_payment_pending_since
                ? t("paidBankPending")
                : t("paidConfirming")}
          </div>
        ) : null}
        {message ? <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm">{message}</div> : null}

        {!ended && stepIndex !== undefined ? (
          <ol className="card space-y-3" aria-label={t("progressAria")}>
            {STEPS.map((s, i) => (
              <li key={s.status} className="flex items-center gap-3">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    i <= stepIndex ? "bg-navy text-cream" : "border border-stone text-muted"
                  }`}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className={i <= stepIndex ? "text-navy font-medium" : "text-muted"}>
                  {t(s.label)}
                  {i === 1 && runner ? `: ${firstNameOf(runner.name)}` : ""}
                </span>
              </li>
            ))}
          </ol>
        ) : null}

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
          {order.rush ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">{t("rushService")}</span>
              <span data-testid="order-rush">{t("rushYes", { pct: RUSH_PCT })}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <span className="text-muted">{order.actual_bags || ended ? t("total") : t("estimatedTotal")}</span>
            <span className="font-medium">{formatCents(order.total_cents)}</span>
          </div>
        </div>

        {invoice && !isPaid ? (
          <div className="card" data-testid="invoice">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-xl text-navy">{t("invoiceTitle", { number: invoiceNumber(order.id) })}</h2>
              <StatusBadge status={invoice.status} />
            </div>
            <ul className="text-sm space-y-1 mb-3">
              {invoiceLineItems(order, locale).map((l) => (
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
            ) : invoice.status === "unpaid" ? (
              <div className="rounded-lg bg-gold-light border-l-4 border-gold px-4 py-3 text-sm space-y-2">
                {invoice.bank_payment_failed_at ? (
                  <p className="text-red-900" data-testid="bank-payment-failed">
                    {t("bankFailed")}
                  </p>
                ) : null}
                <p>{t("payNote")}</p>
                {/* Plain link to a route that opens Stripe Checkout (not a server action). */}
                <a className="btn btn-gold" href={`/order/${order.id}/pay`} data-testid="pay-button">
                  {t("payButton", { amount: formatCents(invoice.amount_cents) })}
                </a>
              </div>
            ) : null}
          </div>
        ) : null}

        {isOwner && quote.allowed ? (
          <form action={cancelMyOrder} className="card space-y-3">
            <input type="hidden" name="order_id" value={order.id} />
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
