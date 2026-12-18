import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerBalanceBeforeBookingProps = {
  firstName: string;
  orderNumber: string;
  orderUrl: string;
  payUrl: string;
  amountFormatted: string;
  locale?: Locale;
};

/** Someone tried to book with this email while an earlier order of it has an unpaid balance: the Pay link. */
export default function CustomerBalanceBeforeBooking({ firstName, orderNumber, orderUrl, payUrl, amountFormatted, locale = "en" }: CustomerBalanceBeforeBookingProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("bbPreview", { amount: amountFormatted })} heading={t("bbHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("bbBody")}</P>
      <Details
        rows={[
          [t("bbRowOrder"), orderNumber],
          [t("rowAmountDue"), amountFormatted],
        ]}
      />
      <CTA href={payUrl}>{t("payAmount", { amount: amountFormatted })}</CTA>
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("bbNotYou")}</Muted>
    </EmailLayout>
  );
}

CustomerBalanceBeforeBooking.PreviewProps = {
  firstName: "Alex",
  orderNumber: "A1B2C3D4",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  amountFormatted: "$34.99",
} satisfies CustomerBalanceBeforeBookingProps;
