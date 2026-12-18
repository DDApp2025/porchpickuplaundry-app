import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerBankPaymentFailedProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  totalFormatted: string;
  /** The order's language. */
  locale?: Locale;
};

/** Sent when a US bank account (ACH) payment made through Stripe Checkout fails to clear. */
export default function CustomerBankPaymentFailed({ firstName, orderUrl, payUrl, invoiceNumber, totalFormatted, locale = "en" }: CustomerBankPaymentFailedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("bfPreview", { invoice: invoiceNumber })} heading={t("bfHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("bfBody")}</P>
      <Details
        rows={[
          [t("rowInvoice"), invoiceNumber],
          [t("rowAmountDue"), totalFormatted],
        ]}
      />
      <Callout>
        <P>{t("bfCallout")}</P>
      </Callout>
      <CTA href={payUrl}>{t("payAmount", { amount: totalFormatted })}</CTA>
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("invoiceQuestions")}</Muted>
    </EmailLayout>
  );
}

CustomerBankPaymentFailed.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-1A2B3C4D",
  totalFormatted: "$69.98",
} satisfies CustomerBankPaymentFailedProps;
