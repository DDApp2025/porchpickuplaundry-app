import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerLateFeeProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  /** "late_cancel": the customer canceled after a Linen Concierge accepted. "no_show": the Linen Concierge found no laundry out. */
  kind: "late_cancel" | "no_show";
  feeFormatted: string;
  /** The order's language. */
  locale?: Locale;
};

export default function CustomerLateFee({ firstName, orderUrl, payUrl, invoiceNumber, kind, feeFormatted, locale = "en" }: CustomerLateFeeProps) {
  const t = translator(locale, "email");
  const lateCancel = kind === "late_cancel";
  return (
    <EmailLayout
      preview={t(lateCancel ? "lfPreviewLate" : "lfPreviewNoShow", { fee: feeFormatted })}
      heading={t(lateCancel ? "lfHeadingLate" : "lfHeadingNoShow")}
      locale={locale}
    >
      <P>{t("hi", { name: firstName })}</P>
      <P>{t(lateCancel ? "lfBodyLate" : "lfBodyNoShow")}</P>
      <Details
        rows={[
          [t("rowInvoice"), invoiceNumber],
          [t(lateCancel ? "lfRowLate" : "lfRowNoShow"), feeFormatted],
        ]}
      />
      <Callout>
        <P>{t("lfCallout")}</P>
      </Callout>
      <CTA href={payUrl}>{t("payAmount", { amount: feeFormatted })}</CTA>
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("lfMistake")}</Muted>
    </EmailLayout>
  );
}

CustomerLateFee.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  kind: "late_cancel",
  feeFormatted: "$10.00",
} satisfies CustomerLateFeeProps;
