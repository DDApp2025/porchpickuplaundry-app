import { formatCents } from "@/lib/pricing";
import { notFound } from "next/navigation";
import { BrandShell } from "@/components/brand-shell";
import { getLocale, getLocaleForOrder, getT } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { env } from "@/lib/env";
import { withOrderToken } from "@/lib/order-access";
import { receiptPdfUrl } from "@/lib/payments";
import { buildReceipt, buildTipReceipt, resolveReceiptAccess } from "@/lib/receipt";
import { TipBox } from "@/components/tip-box";
import { firstNameOf } from "@/lib/order-notifications";
import { createServiceClient } from "@/lib/supabase/service";
import { tipWindow } from "@/lib/tip-logic";
import { loadTip, tipAccessFor, tipReceiptPdfUrl, tipViewer } from "@/lib/tips";

export async function generateMetadata() {
  const t = await getT("order");
  return { title: t("receiptTitle") };
}
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The receipt of one card payment, styled like porchpickuplaundry.com. Stripe Checkout returns here after
 * every payment (session_id); receipt emails and the order page link here with a token. Buttons: Download
 * receipt (PDF), View my order, Back to porchpickuplaundry.com.
 */
export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ session_id?: string; payment?: string; tip?: string; t?: string; c?: string }>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const q = await searchParams;
  const access = await resolveReceiptAccess(id, q);
  // Coming back from Stripe there is no language cookie yet: use the language the order was booked in.
  const locale = access.kind === "ok" || access.kind === "tip" ? await getLocaleForOrder(access.order.language) : await getLocale();
  const t = translator(locale, "order");
  // "View my order" (Robert, 2026-12-18): reached by the customer's own link (Stripe's return, a receipt link or the
  // order's link c), it carries the customer's access, so it opens the customer's order page whoever is signed in on
  // this device. It was a bare /order/<id> link, which an admin's session opened as the staff view of the order.
  const customerLink = access.kind !== "denied" && Boolean(access.byLink);
  const orderHref = customerLink ? withOrderToken(`/order/${id}`, id) : `/order/${id}`;

  const buttons = (pdf: string | null) => (
    <div className="flex flex-wrap gap-3 pt-2">
      {pdf ? (
        <a className="btn btn-gold" href={pdf} data-testid="receipt-download">
          {t("receiptDownload")}
        </a>
      ) : null}
      <a className="btn btn-primary" href={orderHref} data-testid="receipt-view-order">
        {t("receiptViewOrder")}
      </a>
      <a className="btn btn-outline" href={env.marketingUrl} data-testid="receipt-back-site">
        {t("receiptBackSite")}
      </a>
    </div>
  );

  if (access.kind === "denied") {
    return (
      <BrandShell>
        <div className="mx-auto max-w-xl card mt-6 space-y-3" data-testid="receipt-denied">
          <h1 className="text-3xl text-navy">{t("receiptTitle")}</h1>
          <p className="text-muted">{t("receiptNotFound")}</p>
          {buttons(null)}
        </div>
      </BrandShell>
    );
  }
  if (access.kind === "confirming") {
    return (
      <BrandShell>
        <div className="mx-auto max-w-xl card mt-6 space-y-3" data-testid="receipt-confirming" role="status">
          <h1 className="text-3xl text-navy">{t("receiptConfirmingTitle")}</h1>
          <p className="text-muted">{t("receiptConfirming")}</p>
          {buttons(null)}
        </div>
      </BrandShell>
    );
  }

  const isTip = access.kind === "tip";
  const r = access.kind === "tip" ? await buildTipReceipt(access.order, access.tip, locale) : await buildReceipt(access.order, access.payment, locale);
  // Paid on a booking that was already canceled: the payment went straight back.
  const canceledRefund = access.kind === "ok" && (access.order.status === "canceled" || access.order.status === "no_show") && access.payment.refunded_cents > 0;
  const pdfUrl = access.kind === "tip" ? tipReceiptPdfUrl(r.orderId, access.tip.id) : receiptPdfUrl(r.orderId, r.paymentId);

  // The tip box, once the order is delivered: whoever holds this receipt (the customer) can tip from here.
  let tipBox: React.ReactNode = null;
  if (access.kind === "ok") {
    const window = tipWindow(access.order);
    const tip = await loadTip(access.order.id);
    if (window.state === "open" || tip) {
      // This page was opened by the payer (back from Stripe, or a valid receipt link) or by a signed-in viewer
      // (the customer or an admin). A valid receipt link decides the view, like the email's tip link: whoever holds it may tip, except the Linen
      // Concierge who did the order. Reached only by signing in (no link), the signed-in customer may tip; an admin
      // without a link may not.
      const linkAccess = window.state === "open" && access.byLink ? tipAccessFor(access.order, access.payment.id) : null;
      const viewer = await tipViewer(access.order, linkAccess);
      const tipAccess = viewer === "allowed" ? linkAccess : null;
      const canAct = viewer === "allowed";
      const ownOrderNote = viewer === "own_order";
      const { data: runner } = access.order.runner_id ? await createServiceClient().from("runners").select("name").eq("id", access.order.runner_id).maybeSingle() : { data: null };
      tipBox = <TipBox orderId={access.order.id} tip={tip} window={window} runnerFirstName={runner ? firstNameOf(runner.name) : null} canAct={canAct} access={tipAccess} ownOrderNote={ownOrderNote} locale={locale} />;
    }
  }
  return (
    <BrandShell
      hero={
        <section className="bg-navy text-cream">
          <div className="mx-auto max-w-2xl px-4 py-10 text-center">
            <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-3">{t("orderLabel", { number: r.orderNumber })}</p>
            <h1 className="font-display text-4xl sm:text-5xl mb-3" data-testid="receipt-heading">
              {isTip ? t("tipThanksHeading") : t("receiptTitle")}
            </h1>
            <p className="text-3xl font-semibold text-gold" data-testid="receipt-amount">
              {r.amount}
            </p>
            {isTip ? (
              <p className="mt-3 text-cream/90" data-testid="tip-thanks">
                {t("tipThanks", { amount: r.amount })}
              </p>
            ) : canceledRefund && access.kind === "ok" ? (
              <p className="mt-3 text-cream/90" data-testid="receipt-canceled">
                {t("receiptCanceledRefunded", { amount: formatCents(access.payment.refunded_cents) })}
              </p>
            ) : r.kind === "booking" ? (
              <p className="mt-3 text-cream/90">{t("receiptBooked")}</p>
            ) : null}
          </div>
        </section>
      }
    >
      <div className="mx-auto max-w-2xl space-y-5" data-testid="payment-receipt-page">
        <section className="card space-y-4">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-muted">{t("receiptDate")}</dt>
              <dd data-testid="receipt-date">{r.paidAt}</dd>
            </div>
            {r.card ? (
              <div>
                <dt className="text-muted">{t("receiptPaidWith")}</dt>
                <dd data-testid="receipt-method">{r.card}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted">{t("receiptOrder")}</dt>
              <dd>
                {r.orderNumber} ({r.kindLabel})
              </dd>
            </div>
            <div>
              <dt className="text-muted">{t("receiptPickup")}</dt>
              <dd>{r.pickup}</dd>
            </div>
          </dl>
          <ul className="text-sm space-y-1 border-t border-stone pt-3" data-testid="receipt-lines">
            {r.lines.map((l, i) => (
              <li key={`${l.label}-${i}`} className={`flex justify-between gap-4 ${l.strong ? "font-semibold border-t border-stone pt-2" : ""}`}>
                <span>{l.label}</span>
                <span>{l.amount}</span>
              </li>
            ))}
          </ul>
          {r.refunded ? <p className="text-sm text-muted" data-testid="receipt-refunded">{r.refunded}</p> : null}
          {r.backLine ? (
            <p className="rounded-lg bg-cream-2 px-4 py-3 text-sm font-medium text-navy" data-testid="receipt-back">
              {r.backLine}
            </p>
          ) : null}
          {r.note ? <p className="text-sm text-muted">{r.note}</p> : null}
          {r.bagDef ? (
            <p className="text-sm text-muted" data-testid="bag-definition">
              {r.bagDef}
            </p>
          ) : null}
          {buttons(pdfUrl)}
        </section>
        {tipBox}
      </div>
    </BrandShell>
  );
}
