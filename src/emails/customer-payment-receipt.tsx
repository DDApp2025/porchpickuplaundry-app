import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerPaymentReceiptProps = {
  firstName: string;
  orderNumber: string;
  amount: string;
  paidAt: string;
  /** "Visa ending in 4242", or null when Stripe did not give the card details. */
  card: string | null;
  /** What the payment was for ("2-bag minimum, charged at booking"). */
  kindLabel: string;
  /** The booking payment confirms the pickup. */
  booking: boolean;
  /** A tip for the Linen Concierge (100% of it is theirs). */
  tip?: boolean;
  pickup: string;
  lines: { label: string; amount: string }[];
  backLine: string | null;
  note: string | null;
  pdfUrl: string;
  receiptUrl: string;
  locale?: Locale;
};

/** A receipt, sent after every card charge (at booking, extra at pickup, or a balance paid online). */
export default function CustomerPaymentReceipt({
  firstName,
  orderNumber,
  amount,
  paidAt,
  card,
  kindLabel,
  booking,
  tip = false,
  pickup,
  lines,
  backLine,
  note,
  pdfUrl,
  receiptUrl,
  locale = "en",
}: CustomerPaymentReceiptProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("rcPreview", { amount, order: orderNumber })} heading={t("rcHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t(tip ? "rcBodyTip" : booking ? "rcBodyBooking" : "rcBody", { amount })}</P>
      <Details
        rows={[
          [t("rowOrder"), orderNumber],
          [t("rcRowFor"), kindLabel],
          [t("rcRowDate"), paidAt],
          ...(card ? [[t("rcRowPaidWith"), card] as [string, string]] : []),
          [t("rcRowPickup"), pickup],
          ...lines.map((l) => [l.label, l.amount] as [string, string]),
        ]}
      />
      {tip ? null : <Muted>{t("bagDef")}</Muted>}
      {backLine ? <P>{backLine}</P> : null}
      <CTA href={pdfUrl}>{t("rcDownload")}</CTA>
      {note ? <Muted>{note}</Muted> : null}
      <Muted>{t("rcView", { url: receiptUrl })}</Muted>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

CustomerPaymentReceipt.PreviewProps = {
  firstName: "Alex",
  orderNumber: "A1B2C3D4",
  amount: "$35.98",
  paidAt: "Dec 17, 2:18 PM",
  card: "Visa ending in 4242",
  kindLabel: "2-bag minimum, charged at booking",
  booking: true,
  pickup: "Fri, Dec 18, 2026, AM (8am to 12pm)",
  lines: [
    { label: "2 bags at $17.99", amount: "$35.98" },
    { label: "2-bag minimum, charged at booking", amount: "$35.98" },
  ],
  backLine: null,
  note: "If your Linen Concierge counts more than 2 bags or adds specialty items at pickup, we charge the difference to the same card.",
  pdfUrl: "https://app.porchpickuplaundry.com/order/example/receipt/pdf?payment=example&t=example",
  receiptUrl: "https://app.porchpickuplaundry.com/order/example/receipt?payment=example&t=example",
} satisfies CustomerPaymentReceiptProps;
