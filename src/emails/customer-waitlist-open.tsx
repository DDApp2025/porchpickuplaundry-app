import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, EmailLayout, Muted, P } from "./components/layout";

export type CustomerWaitlistOpenProps = {
  firstName: string;
  /** Price per bag, formatted ("$17.99"), read from the settings when the email is sent. */
  perBag: string;
  bookUrl: string;
  locale?: Locale;
};

/** Sent once to each person on the waitlist when pickups start in their area. */
export default function CustomerWaitlistOpen({ firstName, perBag, bookUrl, locale = "en" }: CustomerWaitlistOpenProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("wlOpenPreview")} heading={t("wlOpenHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("wlOpenBody")}</P>
      <P>{`${t("wlOpenPrice", { price: perBag })} ${t("bagDef")}`}</P>
      <CTA href={bookUrl}>{t("wlOpenButton")}</CTA>
      <Muted>{t("wlOpenWhy")}</Muted>
    </EmailLayout>
  );
}

CustomerWaitlistOpen.PreviewProps = {
  firstName: "Alex",
  perBag: "$17.99",
  bookUrl: "https://porchpickuplaundry.com/#get-started",
} satisfies CustomerWaitlistOpenProps;
