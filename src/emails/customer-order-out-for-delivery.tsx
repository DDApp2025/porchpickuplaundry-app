import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderOutForDeliveryProps = {
  firstName: string;
  orderUrl: string;
  runnerFirstName: string;
  /** The order's language. */
  locale?: Locale;
};

export default function CustomerOrderOutForDelivery({ firstName, orderUrl, runnerFirstName, locale = "en" }: CustomerOrderOutForDeliveryProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("ofdPreview")} heading={t("ofdHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("ofdBody", { runner: runnerFirstName })}</P>
      <CTA href={orderUrl}>{t("viewOrder")}</CTA>
      <Muted>{t("ofdAgain")}</Muted>
    </EmailLayout>
  );
}

CustomerOrderOutForDelivery.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  runnerFirstName: "Jordan",
} satisfies CustomerOrderOutForDeliveryProps;
