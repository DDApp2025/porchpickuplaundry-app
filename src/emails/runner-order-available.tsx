import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type RunnerOrderAvailableProps = {
  firstName: string;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  bags: number;
  rush: boolean;
  /** For a Rush order, when it must be back, like "by 8 PM on Fri, Dec 18, 2026". */
  rushReturn?: string | null;
  /** Linen Concierge's share of the order total, in percent. */
  runnerPct: number;
  payoutFormatted: string;
  portalUrl: string;
  /** The Linen Concierge's language. */
  locale?: Locale;
};

export default function RunnerOrderAvailable({ firstName, area, zip, pickupDate, windowLabel, bags, rush, rushReturn, runnerPct, payoutFormatted, portalUrl, locale = "en" }: RunnerOrderAvailableProps) {
  const t = translator(locale, "email");
  const when = rushReturn ?? t("raSameDay");
  return (
    <EmailLayout
      preview={t(rush ? "raPreviewRush" : "raPreview", { area, pay: payoutFormatted })}
      heading={t(rush ? "raHeadingRush" : "raHeading")}
      badge="CONCIERGE"
      locale={locale}
    >
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("raIntro")}</P>
      <Details
        rows={[
          [t("raRowArea"), `${area} (${zip})`],
          [t("rowPickupDay"), pickupDate],
          [t("raRowWindow"), windowLabel],
          [t("raRowBags"), String(bags)],
          [t("rowRushService"), rush ? t("raRushYes", { when }) : t("no")],
          [t("raRowPay"), payoutFormatted],
        ]}
      />
      <Muted>{t("bagDefConcierge")}</Muted>
      {rush ? <P>{t("raRushOnly", { when })}</P> : null}
      <P>{t("raFirst")}</P>
      <CTA href={portalUrl}>{t("raCta")}</CTA>
      <Muted>{t(rush ? "raPayNoteRush" : "raPayNote", { pct: runnerPct })}</Muted>
    </EmailLayout>
  );
}

RunnerOrderAvailable.PreviewProps = {
  firstName: "Jordan",
  area: "Henderson",
  zip: "89052",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  bags: 3,
  rush: true,
  rushReturn: "by 8 PM on Fri, Dec 18, 2026",
  runnerPct: 90,
  payoutFormatted: "$97.15",
  portalUrl: "https://app.porchpickuplaundry.com/concierge",
} satisfies RunnerOrderAvailableProps;
