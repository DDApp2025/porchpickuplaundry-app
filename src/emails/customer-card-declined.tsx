import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerCardDeclinedProps = {
  firstName: string;
  runnerFirstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  lines: { label: string; amount: string }[];
  totalFormatted: string;
  /** The difference the saved card was declined for. */
  dueFormatted: string;
  /** How many more times the saved card will be tried (once a day). */
  retriesLeft: number;
  locale?: Locale;
};

/** At pickup the saved card was declined for the difference: the customer pays it with another card. */
export default function CustomerCardDeclined({ firstName, runnerFirstName, orderUrl, payUrl, invoiceNumber, lines, totalFormatted, dueFormatted, retriesLeft, locale = "en" }: CustomerCardDeclinedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("cdPreview", { amount: dueFormatted })} heading={t("cdHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("cdBody", { runner: runnerFirstName, total: totalFormatted, amount: dueFormatted })}</P>
      <Details
        rows={[
          [t("rowInvoice"), invoiceNumber],
          ...lines.map((l) => [l.label, l.amount] as [string, string]),
          [t("rowTotal"), totalFormatted],
          [t("rowAmountDue"), dueFormatted],
        ]}
      />
      <Muted>{t("bagDef")}</Muted>
      <P>{retriesLeft > 1 ? t("cdRetries", { n: retriesLeft }) : retriesLeft === 1 ? t("cdRetriesOne") : t("cdNoRetries")}</P>
      <Callout>
        <P>{t("cdCallout", { amount: dueFormatted })}</P>
      </Callout>
      <Muted>{t("cdBlocked")}</Muted>
      <CTA href={payUrl}>{t("payAmount", { amount: dueFormatted })}</CTA>
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("invoiceQuestions")}</Muted>
    </EmailLayout>
  );
}

CustomerCardDeclined.PreviewProps = {
  firstName: "Alex",
  runnerFirstName: "Jordan",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  lines: [
    { label: "4 bags at $17.99", amount: "$71.96" },
  ],
  totalFormatted: "$71.96",
  dueFormatted: "$35.98",
  retriesLeft: 3,
} satisfies CustomerCardDeclinedProps;
