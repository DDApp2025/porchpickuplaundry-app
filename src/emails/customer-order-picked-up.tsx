import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderPickedUpProps = {
  firstName: string;
  orderUrl: string;
  invoiceNumber: string;
  runnerFirstName: string;
  bags: number;
  /** Invoice line items (bags, delivery fee, specialty items, rush). */
  lines: { label: string; amount: string }[];
  totalFormatted: string;
  /** The difference charged to the saved card at pickup, or null when the booking payment covers the total. */
  extraFormatted?: string | null;
  /** Only for an order with nothing paid upfront (booked before upfront payments): the Pay link for the total. */
  payUrl?: string | null;
  /** For a Rush order, when it comes back, like "today by 8 PM". */
  rushReturn?: string | null;
  /** The order's language. */
  locale?: Locale;
};

/**
 * Sent at pickup when the total is fully paid: by the booking payment, or with the difference charged to the
 * saved card. (When that charge fails, the customer gets customer-card-declined instead.)
 */
export default function CustomerOrderPickedUp({ firstName, orderUrl, invoiceNumber, runnerFirstName, bags, lines, totalFormatted, extraFormatted, payUrl, rushReturn, locale = "en" }: CustomerOrderPickedUpProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("puPreview", { total: totalFormatted })} heading={t("puHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("puBody", { runner: runnerFirstName })}</P>
      <Details
        rows={[
          [t("puRowBags"), String(bags)],
          [t("rowInvoice"), invoiceNumber],
          ...lines.map((l) => [l.label, l.amount] as [string, string]),
          [t("rowTotal"), totalFormatted],
          ...(rushReturn ? [[t("rowEstimatedReturn"), rushReturn] as [string, string]] : []),
        ]}
      />
      <Muted>{t("bagDef")}</Muted>
      {payUrl ? (
        <>
          <P>{t("puPayNow")}</P>
          <CTA href={payUrl}>{t("payAmount", { amount: totalFormatted })}</CTA>
        </>
      ) : (
        <P>{extraFormatted ? t("puCharged", { extra: extraFormatted }) : t("puPaidAll")}</P>
      )}
      <P>{(rushReturn ? `${t("puRush", { when: rushReturn })} ` : "") + t("puAgain")}</P>
      <Muted>{t("puNote", { url: orderUrl })}</Muted>
    </EmailLayout>
  );
}

CustomerOrderPickedUp.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  invoiceNumber: "PPL-A1B2C3D4",
  runnerFirstName: "Jordan",
  bags: 3,
  lines: [
    { label: "3 bags at $17.99", amount: "$53.97" },
    { label: "1 Comforter at $30.00", amount: "$30.00" },
  ],
  totalFormatted: "$83.97",
  extraFormatted: "$47.99",
} satisfies CustomerOrderPickedUpProps;
