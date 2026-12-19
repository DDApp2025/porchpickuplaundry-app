import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderCanceledProps = {
  firstName: string;
  orderUrl: string;
  orderNumber: string;
  /**
   * "free": canceled before a Linen Concierge accepted (full refund). "no_concierge": no Linen Concierge accepted it by
   * 2 hours before the pickup window, so it was canceled and refunded in full. "late_cancel" and "no_show" keep the fee.
   */
  kind: "free" | "no_concierge" | "late_cancel" | "no_show";
  refundFormatted: string;
  /** The fee kept (late cancel or missed pickup), or null for a free cancel. */
  feeFormatted: string | null;
  locale?: Locale;
};

/** A canceled pickup (or a missed one) with the refund to the customer's card. */
export default function CustomerOrderCanceled({ firstName, orderUrl, orderNumber, kind, refundFormatted, feeFormatted, locale = "en" }: CustomerOrderCanceledProps) {
  const t = translator(locale, "email");
  const heading = kind === "no_show" ? t("lfHeadingNoShow") : t("cnHeading");
  return (
    <EmailLayout preview={t("cnPreview", { refund: refundFormatted })} heading={heading} locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      {kind === "no_concierge" ? (
        <P>{t("cnBodyNoConcierge", { refund: refundFormatted })}</P>
      ) : kind === "free" ? (
        <P>{t("cnBodyFree", { refund: refundFormatted })}</P>
      ) : (
        <>
          <P>{t(kind === "late_cancel" ? "lfBodyLate" : "lfBodyNoShow")}</P>
          <P>{t("cnRefundFee", { fee: feeFormatted ?? "", refund: refundFormatted })}</P>
        </>
      )}
      <Details
        rows={[
          [t("rowOrder"), orderNumber],
          ...(feeFormatted ? [[t(kind === "no_show" ? "lfRowNoShow" : "lfRowLate"), feeFormatted] as [string, string]] : []),
          [t("cnRowRefund"), refundFormatted],
        ]}
      />
      {feeFormatted ? (
        <Callout>
          <P>{t("lfCalloutPaid")}</P>
        </Callout>
      ) : null}
      <Muted>{t("cnRefundTime")}</Muted>
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{kind === "free" || kind === "no_concierge" ? t("questionsReply") : t("lfMistake")}</Muted>
    </EmailLayout>
  );
}

CustomerOrderCanceled.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  orderNumber: "A1B2C3D4",
  kind: "late_cancel",
  refundFormatted: "$59.98",
  feeFormatted: "$10.00",
} satisfies CustomerOrderCanceledProps;
