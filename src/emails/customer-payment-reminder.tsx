import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerPaymentReminderProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  totalFormatted: string;
  daysOutstanding: number;
  /** The order's language. */
  locale?: Locale;
};

export default function CustomerPaymentReminder({ firstName, orderUrl, payUrl, invoiceNumber, totalFormatted, daysOutstanding, locale = "en" }: CustomerPaymentReminderProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("prPreview", { invoice: invoiceNumber })} heading={t("prHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t(daysOutstanding === 1 ? "prBodyOne" : "prBodyMany", { days: daysOutstanding })}</P>
      <Details
        rows={[
          [t("rowInvoice"), invoiceNumber],
          [t("rowAmountDue"), totalFormatted],
        ]}
      />
      <Callout>
        <P>{t("payStripeCallout")}</P>
      </Callout>
      <CTA href={payUrl}>{t("payAmount", { amount: totalFormatted })}</CTA>
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("invoiceQuestions")}</Muted>
    </EmailLayout>
  );
}

CustomerPaymentReminder.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  totalFormatted: "$105.00",
  daysOutstanding: 5,
} satisfies CustomerPaymentReminderProps;
