import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOverpaymentRefundProps = {
  firstName: string;
  orderNumber: string;
  orderUrl: string;
  refundFormatted: string;
  owedFormatted: string;
  locale?: Locale;
};

/** More was paid than the order owes (for example the Pay link and the daily card retry both went through): the extra is refunded. */
export default function CustomerOverpaymentRefund({ firstName, orderNumber, orderUrl, refundFormatted, owedFormatted, locale = "en" }: CustomerOverpaymentRefundProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("orPreview", { amount: refundFormatted })} heading={t("orHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("orBody", { amount: refundFormatted })}</P>
      <Details
        rows={[
          [t("orRowOrder"), orderNumber],
          [t("orRowOwed"), owedFormatted],
          [t("orRowRefund"), refundFormatted],
        ]}
      />
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("cnRefundTime")}</Muted>
    </EmailLayout>
  );
}

CustomerOverpaymentRefund.PreviewProps = {
  firstName: "Alex",
  orderNumber: "A1B2C3D4",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  refundFormatted: "$34.99",
  owedFormatted: "$104.97",
} satisfies CustomerOverpaymentRefundProps;
