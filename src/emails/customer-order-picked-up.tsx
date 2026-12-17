import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderPickedUpProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  runnerFirstName: string;
  bags: number;
  /** Invoice line items (bags, delivery fee, specialty items, rush). */
  lines: { label: string; amount: string }[];
  totalFormatted: string;
  /** For a Rush order, when it comes back, like "today by 8 PM". */
  rushReturn?: string | null;
  /** The order's language. */
  locale?: Locale;
};

export default function CustomerOrderPickedUp({ firstName, orderUrl, payUrl, invoiceNumber, runnerFirstName, bags, lines, totalFormatted, rushReturn, locale = "en" }: CustomerOrderPickedUpProps) {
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
      <P>{t("puFinal")}</P>
      <CTA href={payUrl}>{t("payAmount", { amount: totalFormatted })}</CTA>
      <P>{(rushReturn ? `${t("puRush", { when: rushReturn })} ` : "") + t("puAgain")}</P>
      <Muted>{t("puNote", { url: orderUrl })}</Muted>
    </EmailLayout>
  );
}

CustomerOrderPickedUp.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  runnerFirstName: "Jordan",
  bags: 3,
  lines: [
    { label: "3 bags at $35.00", amount: "$105.00" },
    { label: "1 Comforter at $30.00", amount: "$30.00" },
  ],
  totalFormatted: "$135.00",
} satisfies CustomerOrderPickedUpProps;
