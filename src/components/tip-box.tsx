import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { formatDate } from "@/lib/format";
import { formatCents } from "@/lib/pricing";
import { TIP_PRESETS_CENTS, type TipWindow } from "@/lib/tip-logic";
import { tipReceiptPdfUrl, type TipAccess, type TipRow } from "@/lib/tips";

/**
 * "Add a tip for your Linen Concierge" (LAUNCH_PLAN.md section 12), on the order page and the receipt page.
 * Optional and never pre-selected: $3, $5, $10 or Other ($1.00 to $100.00). Continue opens the confirm page, which
 * shows the amount and the card before anything is charged. After tipping: "You tipped $X. Thank you."
 * A plain HTML form (GET), so it works before the page's JavaScript has loaded.
 */
export function TipBox({
  orderId,
  tip,
  window,
  runnerFirstName,
  canAct,
  access,
  staffNote = false,
  ownOrderNote = false,
  locale,
}: {
  orderId: string;
  tip: TipRow | null;
  window: TipWindow;
  runnerFirstName: string | null;
  /** The customer (signed in, or holding a receipt link). Others (an admin) only see the tip. */
  canAct: boolean;
  access?: TipAccess | null;
  /** An admin is looking: say why there is no tip box instead of showing nothing. */
  staffNote?: boolean;
  /** The Linen Concierge who did this order is looking: they cannot tip themselves. */
  ownOrderNote?: boolean;
  locale: Locale;
}) {
  const t = translator(locale, "order");
  const name = runnerFirstName || t("tipYourConcierge");

  if (tip?.status === "succeeded") {
    return (
      <section id="tip" className="card border-2 border-green-300 space-y-2" data-testid="tip-box">
        <p className="text-lg font-semibold text-navy" data-testid="tip-thanks">
          {t("tipThanks", { amount: formatCents(tip.amount_cents) })}
        </p>
        <p className="text-sm text-muted">{t("tipAllYours")}</p>
        <a className="text-sm text-navy underline" href={tipReceiptPdfUrl(orderId, tip.id)} data-testid="tip-receipt-download">
          {t("tipReceiptLink")}
        </a>
      </section>
    );
  }
  if (tip?.status === "pending") {
    return (
      <section id="tip" className="card space-y-2" data-testid="tip-box">
        <p className="text-sm" role="status" data-testid="tip-confirming">
          {t("tipConfirming", { amount: formatCents(tip.amount_cents) })}
        </p>
      </section>
    );
  }
  if (window.state === "open" && !canAct && ownOrderNote) {
    return (
      <section id="tip" className="card space-y-1 text-sm" data-testid="tip-own-order-note">
        <p className="font-medium text-navy">{t("tipOwnOrderTitle")}</p>
        <p className="text-muted">{t("tipOwnOrder")}</p>
      </section>
    );
  }
  if (window.state === "open" && !canAct && staffNote) {
    return (
      <section id="tip" className="card space-y-1 text-sm" data-testid="tip-staff-note">
        <p className="font-medium text-navy">{t("tipStaffNoteTitle")}</p>
        <p className="text-muted">{t("tipStaffNote")}</p>
      </section>
    );
  }
  if (window.state !== "open" || !canAct) return null;

  // Only a refused card on file is "your card did not go through"; a payment page that closed unpaid is not.
  const cardFailed = tip?.status === "failed" && tip.method === "saved_card" ? tip : null;
  const pageClosed = tip?.status === "failed" && tip.method === "checkout";
  const hidden = hasTipAccess(access) ? access : null;
  return (
    <section id="tip" className="card space-y-3" data-testid="tip-box" aria-labelledby="tip-title">
      <h2 id="tip-title" className="text-xl text-navy">
        {runnerFirstName ? t("tipTitleNamed", { name }) : t("tipTitle")}
      </h2>
      <p className="text-sm font-medium text-navy" data-testid="tip-all-yours">
        {t("tipAllYours")}
      </p>
      <p className="text-sm text-muted">{t("tipOptional", { date: formatDate(window.closesAt.toISOString(), locale) })}</p>
      {cardFailed ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 space-y-2" role="alert" data-testid="tip-failed">
          <p>{t("tipErrCardFailed", { amount: formatCents(cardFailed.amount_cents) })}</p>
          <TipCardForm orderId={orderId} amountCents={cardFailed.amount_cents} access={hidden} label={t("tipUseOtherCard")} testId="tip-other-card" className="btn btn-gold" />
        </div>
      ) : pageClosed ? (
        <p className="text-sm text-muted" role="status" data-testid="tip-page-closed">
          {t("tipPageClosed")}
        </p>
      ) : null}
      <form method="get" action={`/order/${orderId}/tip`} className="space-y-3">
        <TipAccessInputs access={hidden} />
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{t("tipTitle")}</legend>
          {TIP_PRESETS_CENTS.map((cents) => (
            <label key={cents} className="flex items-center gap-2 rounded-lg border border-stone px-4 py-2 cursor-pointer has-[:checked]:border-navy has-[:checked]:bg-cream-2">
              <input type="radio" name="choice" value={String(cents)} data-testid={`tip-choice-${cents}`} />
              <span className="font-medium">{formatCents(cents)}</span>
            </label>
          ))}
          <label className="flex items-center gap-2 rounded-lg border border-stone px-4 py-2 cursor-pointer has-[:checked]:border-navy has-[:checked]:bg-cream-2">
            <input type="radio" name="choice" value="other" data-testid="tip-choice-other" />
            <span className="font-medium">{t("tipOther")}</span>
          </label>
        </fieldset>
        <label className="block max-w-xs">
          <span className="field-label">{t("tipOtherLabel")}</span>
          <input
            className="field"
            name="other"
            inputMode="decimal"
            autoComplete="off"
            placeholder="5.00"
            data-testid="tip-other-amount"
          />
        </label>
        <button type="submit" className="btn btn-primary" data-testid="tip-continue">
          {t("tipContinue")}
        </button>
      </form>
    </section>
  );
}

/**
 * "Pay the tip with a different card": a form post (it opens a Stripe page and may close an older one, so it is
 * never a plain link), checked for this site's origin like the Confirm button.
 */
export function TipCardForm({
  orderId,
  amountCents,
  access,
  label,
  testId,
  className,
}: {
  orderId: string;
  amountCents: number;
  access?: TipAccess | null;
  label: string;
  testId: string;
  className: string;
}) {
  return (
    <form method="post" action={`/order/${orderId}/tip/card`}>
      <input type="hidden" name="amount_cents" value={String(amountCents)} />
      <TipAccessInputs access={access} />
      <button type="submit" className={className} data-testid={testId}>
        {label}
      </button>
    </form>
  );
}

/** True when the link carried a tipping code (payment + k) or the customer's own order access (c). */
export function hasTipAccess(access: TipAccess | null | undefined): access is TipAccess {
  return Boolean((access?.payment && access.k) || access?.c);
}

/** The link's access, kept as hidden fields on the tip forms, so the next step is still the customer's. */
export function TipAccessInputs({ access }: { access?: TipAccess | null }) {
  if (!access) return null;
  return (
    <>
      {access.payment && access.k ? (
        <>
          <input type="hidden" name="payment" value={access.payment} />
          <input type="hidden" name="k" value={access.k} />
        </>
      ) : null}
      {access.c ? <input type="hidden" name="c" value={access.c} /> : null}
    </>
  );
}
