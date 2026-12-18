import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CONTACT_EMAIL } from "../lib/contact";
import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerBookingConfirmationProps = {
  firstName: string;
  orderNumber: string;
  pickupDate: string;
  windowLabel: string;
  bags: string;
  rush: boolean;
  /** The Rush percent the order was booked at (100: double the regular price). */
  rushPct?: number;
  /** For a Rush order, when it comes back, like "by 8 PM on Fri, Dec 18, 2026". */
  rushReturn?: string | null;
  estimatedTotal: string;
  /** Charged at booking: the 2-bag minimum, plus Rush. */
  paidToday: string;
  statusUrl: string;
  ttlMinutes: number;
  state: "pending" | "waiting_for_runners" | "pending_out_of_area";
  /** The order's language. */
  locale?: Locale;
};

const NEXT_STEP = {
  pending: "bkNextPending",
  waiting_for_runners: "bkNextWaiting",
  pending_out_of_area: "bkNextOutOfArea",
} as const satisfies Record<CustomerBookingConfirmationProps["state"], string>;

export default function CustomerBookingConfirmation({
  firstName,
  orderNumber,
  pickupDate,
  windowLabel,
  bags,
  rush,
  rushPct = 100,
  rushReturn,
  estimatedTotal,
  paidToday,
  statusUrl,
  ttlMinutes,
  state,
  locale = "en",
}: CustomerBookingConfirmationProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("bkPreview", { order: orderNumber })} heading={t("bkHeading")} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("bkThanks")}</P>
      <Details
        rows={[
          [t("rowOrder"), orderNumber],
          [t("rowPickupDay"), pickupDate],
          [t("rowPickupWindow"), windowLabel],
          [t("rowBags"), bags],
          [t("rowRushService"), rush ? t("bkRushYes", { pct: rushPct }) : t("no")],
          ...(rush && rushReturn ? [[t("rowEstimatedReturn"), rushReturn] as [string, string]] : []),
          [t("rowEstimatedTotal"), estimatedTotal],
          [t("rowPaidToday"), paidToday],
        ]}
      />
      <Callout>
        <P>{t(NEXT_STEP[state])}</P>
      </Callout>
      <CTA href={statusUrl}>{t("bkCta")}</CTA>
      <Muted>{t("bkLink", { minutes: ttlMinutes })}</Muted>
      <Muted>{t("bkFinal", { paid: paidToday })}</Muted>
      <Muted>{t("bkChange", { email: CONTACT_EMAIL })}</Muted>
    </EmailLayout>
  );
}

CustomerBookingConfirmation.PreviewProps = {
  firstName: "Alex",
  orderNumber: "A1B2C3D4",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  bags: "3 bags",
  rush: false,
  rushReturn: null,
  estimatedTotal: "$53.97",
  paidToday: "$35.98",
  statusUrl: "https://app.porchpickuplaundry.com/auth/verify?token=example",
  ttlMinutes: 30,
  state: "pending",
} satisfies CustomerBookingConfirmationProps;
