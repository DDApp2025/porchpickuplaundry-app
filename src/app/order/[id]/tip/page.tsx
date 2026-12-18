import { notFound } from "next/navigation";
import { orderViewTokenValid, withOrderToken } from "@/lib/order-access";
import { BrandShell } from "@/components/brand-shell";
import { TipAccessInputs, TipBox, TipCardForm } from "@/components/tip-box";
import { getLocale, getT } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { firstNameOf } from "@/lib/order-notifications";
import { orderNumber } from "@/lib/orders";
import { receiptPageUrl } from "@/lib/payments";
import { formatCents } from "@/lib/pricing";
import { cardLabel } from "@/lib/receipt";
import { createServiceClient } from "@/lib/supabase/service";
import { parseTipCents, parseTipChoice, tipWindow, type TipAmountError } from "@/lib/tip-logic";
import { canTip, loadTip, savedCardOf, tipAccessQuery, tipReceiptPdfUrl } from "@/lib/tips";

export async function generateMetadata() {
  const t = await getT("order");
  return { title: t("tipConfirmTitle") };
}
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AMOUNT_ERRORS: Record<TipAmountError, "tipErrChoose" | "tipErrInvalid" | "tipErrBelowMin" | "tipErrAboveMax"> = {
  choose: "tipErrChoose",
  invalid: "tipErrInvalid",
  below_min: "tipErrBelowMin",
  above_max: "tipErrAboveMax",
};

/**
 * The tip confirm page: the amount and the card it goes on, with one Confirm button (a plain form post to
 * /order/[id]/tip/charge). Without a card on file, or after the card on file failed, the tip is paid with another
 * card through Stripe Checkout (/order/[id]/tip/card). Only the customer may tip (canTip).
 */
export default async function TipPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ choice?: string; other?: string; amount?: string; payment?: string; k?: string; c?: string; error?: string }>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const q = await searchParams;
  const locale = await getLocale();
  const t = translator(locale, "order");
  const service = createServiceClient();
  const { data: order } = await service.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) notFound();

  const access = { payment: q.payment ?? null, k: q.k ?? null, c: orderViewTokenValid(id, q.c) ? (q.c ?? null) : null };
  const accessQuery = tipAccessQuery(access);
  // canTip also requires the tip window to be open (the tipping code expires with it) and refuses the Linen Concierge who did the order.
  const window = tipWindow(order);
  const allowed = await canTip(order, access);
  const back =
    access.payment && access.k && allowed
      ? receiptPageUrl(order.id, access.payment).replace(/^https?:\/\/[^/]+/, "")
      : access.c
        ? withOrderToken(`/order/${order.id}#tip`, order.id)
        : `/order/${order.id}#tip`;
  const shell = (body: React.ReactNode) => (
    <BrandShell>
      <div className="mx-auto max-w-xl card mt-6 space-y-4" data-testid="tip-page">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold">{t("orderLabel", { number: orderNumber(order.id) })}</p>
        <h1 className="text-3xl text-navy">{t("tipConfirmTitle")}</h1>
        {body}
        <a className="text-sm text-navy underline block" href={back} data-testid="tip-back">
          {t("tipBackToOrder")}
        </a>
      </div>
    </BrandShell>
  );
  const notice = (text: string, testId: string, tone: "info" | "error" = "info") => (
    <p
      className={`rounded-lg px-4 py-3 text-sm ${tone === "error" ? "border border-red-300 bg-red-50 text-red-900" : "border border-gold bg-gold-light"}`}
      role={tone === "error" ? "alert" : "status"}
      data-testid={testId}
    >
      {text}
    </p>
  );

  if (window.state === "not_yet") return shell(notice(t("tipErrNotDelivered"), "tip-error"));
  if (window.state === "closed") return shell(notice(t("tipErrClosed"), "tip-error"));
  if (!allowed) return shell(notice(t("tipErrSignIn"), "tip-error"));
  const tip = await loadTip(order.id);
  if (tip?.status === "succeeded") {
    return shell(
      <>
        <p className="text-lg font-semibold text-navy" data-testid="tip-thanks">
          {t("tipThanks", { amount: formatCents(tip.amount_cents) })}
        </p>
        <p className="text-sm text-muted">{t("tipAllYours")}</p>
        <a className="btn btn-gold" href={tipReceiptPdfUrl(order.id, tip.id)} data-testid="tip-receipt-download">
          {t("tipReceiptLink")}
        </a>
      </>,
    );
  }
  if (tip?.status === "pending") return shell(notice(t("tipErrProcessing"), "tip-error"));

  const { data: runner } = order.runner_id ? await service.from("runners").select("name").eq("id", order.runner_id).maybeSingle() : { data: null };
  const runnerFirst = runner?.name ? firstNameOf(runner.name) : null;
  const amount = q.amount !== undefined ? parseTipCents(q.amount) : parseTipChoice(q.choice, q.other);
  if (!amount.ok) {
    // Opened without an amount ("Change the amount"): just the choices, no error yet. The box's form always
    // sends "other", so Continue with nothing chosen says "Choose a tip amount."
    const chose = q.amount !== undefined || q.choice !== undefined || q.other !== undefined;
    return shell(
      <>
        {chose ? notice(t(AMOUNT_ERRORS[amount.error]), "tip-error", "error") : null}
        <TipBox orderId={order.id} tip={tip} window={window} runnerFirstName={runnerFirst} canAct access={access} locale={locale} />
      </>,
    );
  }

  const cents = amount.cents;
  const formatted = formatCents(cents);
  const card = await savedCardOf(order);
  const hasCard = Boolean(order.stripe_customer_id && order.stripe_payment_method_id);
  // After the card on file was refused (now, or on an earlier try), the tip goes on another card. A payment page
  // that closed unpaid is not a refusal: the card on file is offered again.
  const savedCardRefused = tip?.status === "failed" && tip.method === "saved_card";
  const cardFailed = q.error === "card_failed" || savedCardRefused;
  const pageClosed = tip?.status === "failed" && tip.method === "checkout";
  const errorText =
    q.error === "card_failed"
      ? t("tipErrCardFailed", { amount: formatted })
      : q.error === "processing"
        ? t("tipErrProcessing")
        : q.error === "generic"
          ? t("tipErrGeneric")
          : savedCardRefused
            ? t("tipErrCardFailed", { amount: formatCents(tip.amount_cents) })
            : null;

  return shell(
    <>
      {errorText ? notice(errorText, "tip-error", "error") : pageClosed ? notice(t("tipPageClosed"), "tip-page-closed") : null}
      <div className="rounded-lg bg-cream-2 px-4 py-3">
        <p className="text-sm text-muted">{t("tipConfirmAmount", { name: runnerFirst ?? t("tipYourConcierge") })}</p>
        <p className="text-3xl font-semibold text-navy" data-testid="tip-confirm-amount">
          {formatted}
        </p>
      </div>
      <p className="text-sm font-medium text-navy">{t("tipAllYours")}</p>
      {hasCard && !cardFailed ? (
        <>
          <p className="text-sm" data-testid="tip-card">
            {card ? t("tipConfirmCard", { card: cardLabel({ card_brand: card.brand, card_last4: card.last4 }, locale) ?? "" }) : t("tipConfirmCardUnknown")}
          </p>
          <form method="post" action={`/order/${order.id}/tip/charge`}>
            <input type="hidden" name="amount_cents" value={String(cents)} />
            <TipAccessInputs access={access} />
            <button type="submit" className="btn btn-gold btn-lg" data-testid="tip-confirm">
              {t("tipConfirmButton", { amount: formatted })}
            </button>
          </form>
          <TipCardForm orderId={order.id} amountCents={cents} access={access} label={t("tipUseOtherCard")} testId="tip-use-other-card" className="text-sm text-navy underline" />
        </>
      ) : (
        <>
          {!hasCard ? <p className="text-sm text-muted">{t("tipNoCard")}</p> : null}
          <TipCardForm orderId={order.id} amountCents={cents} access={access} label={t("tipPayByCard", { amount: formatted })} testId="tip-pay-card" className="btn btn-gold btn-lg" />
        </>
      )}
      <a className="text-sm text-navy underline block" href={`/order/${order.id}/tip?${accessQuery.replace(/^&/, "")}`.replace(/\?$/, "")} data-testid="tip-change">
        {t("tipChangeAmount")}
      </a>
    </>,
  );
}
