import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerBookingPaymentReminderProps = {
  firstName: string;
  orderNumber: string;
  pickupDate: string;
  windowLabel: string;
  amountFormatted: string;
  payUrl: string;
  locale?: Locale;
};

/** One reminder, 1 hour after a booking whose card payment never went through: finish booking with the Pay link. */
export default function CustomerBookingPaymentReminder({ firstName, orderNumber, pickupDate, windowLabel, amountFormatted, payUrl, locale = "en" }: CustomerBookingPaymentReminderProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("fbPreview")} heading={t("fbHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("fbBody", { amount: amountFormatted })}</P>
      <Details
        rows={[
          [t("fbRowOrder"), orderNumber],
          [t("fbRowPickup"), `${pickupDate}, ${windowLabel}`],
          [t("fbRowAmount"), amountFormatted],
        ]}
      />
      <CTA href={payUrl}>{t("fbButton", { amount: amountFormatted })}</CTA>
      <Muted>{t("fbNote")}</Muted>
    </EmailLayout>
  );
}

CustomerBookingPaymentReminder.PreviewProps = {
  firstName: "Alex",
  orderNumber: "A1B2C3D4",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  amountFormatted: "$35.98",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
} satisfies CustomerBookingPaymentReminderProps;
