import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderAcceptedProps = {
  firstName: string;
  orderUrl: string;
  runnerFirstName: string;
  pickupDate: string;
  windowLabel: string;
  /** The order's language. */
  locale?: Locale;
};

export default function CustomerOrderAccepted({ firstName, orderUrl, runnerFirstName, pickupDate, windowLabel, locale = "en" }: CustomerOrderAcceptedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("accPreview", { runner: runnerFirstName })} heading={t("accHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("accBody", { runner: runnerFirstName })}</P>
      <Details
        rows={[
          [t("rowPickupDay"), pickupDate],
          [t("rowPickupWindow"), windowLabel],
          [t("accRowRunner"), runnerFirstName],
        ]}
      />
      <Callout>
        <P>{t("accCallout")}</P>
      </Callout>
      <CTA href={orderUrl}>{t("viewOrder")}</CTA>
      <Muted>{t("accCancel")}</Muted>
    </EmailLayout>
  );
}

CustomerOrderAccepted.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  runnerFirstName: "Jordan",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
} satisfies CustomerOrderAcceptedProps;
