import { Column, Row, Section, Text } from "@react-email/components";
import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, EmailLayout, Muted, P, brand } from "./components/layout";

export type CustomerOrderDeliveredInvoiceProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  lines: { label: string; amount: string }[];
  totalFormatted: string;
  /** True when the invoice is already paid (customers can pay from pickup on). */
  paid: boolean;
  /** The order's language. */
  locale?: Locale;
};

export default function CustomerOrderDeliveredInvoice({ firstName, orderUrl, payUrl, invoiceNumber, lines, totalFormatted, paid, locale = "en" }: CustomerOrderDeliveredInvoiceProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout
      preview={paid ? t("dlPreviewPaid", { invoice: invoiceNumber }) : t("dlPreview", { invoice: invoiceNumber, total: totalFormatted })}
      heading={t("dlHeading")}
      locale={locale}
    >
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("dlBody")}</P>
      <Section style={{ backgroundColor: brand.cream2, borderRadius: 8, padding: "12px 16px", margin: "0 0 16px" }}>
        <Text style={{ margin: "0 0 8px", fontSize: 13, color: brand.muted }}>{t("dlInvoice", { invoice: invoiceNumber })}</Text>
        {lines.map((line) => (
          <Row key={line.label}>
            <Column style={{ fontSize: 14, lineHeight: "22px", color: brand.text }}>{line.label}</Column>
            <Column align="right" style={{ fontSize: 14, lineHeight: "22px", color: brand.text }}>
              {line.amount}
            </Column>
          </Row>
        ))}
        <Row style={{ borderTop: `1px solid ${brand.stone}` }}>
          <Column style={{ paddingTop: 8, fontSize: 16, fontWeight: 600, color: brand.navy }}>{paid ? t("dlTotalPaid") : t("dlTotalDue")}</Column>
          <Column align="right" style={{ paddingTop: 8, fontSize: 16, fontWeight: 600, color: brand.navy }}>
            {totalFormatted}
          </Column>
        </Row>
      </Section>
      {paid ? (
        <Callout>
          <P>
            <strong>{t("dlPaidStrong")}</strong> {t("dlPaidBody")}
          </P>
        </Callout>
      ) : (
        <>
          <Callout>
            <P>
              <strong>{t("dlHowStrong")}</strong> {t("dlHowBody", { total: totalFormatted })}
            </P>
            <P>{t("dlDontPayRunner")}</P>
          </Callout>
          <CTA href={payUrl}>{t("payAmount", { amount: totalFormatted })}</CTA>
        </>
      )}
      <P>
        {t("orderDetails")} <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>{t("dlWrong")}</Muted>
    </EmailLayout>
  );
}

CustomerOrderDeliveredInvoice.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  lines: [{ label: "3 bags at $34.99", amount: "$104.97" }],
  totalFormatted: "$104.97",
  paid: false,
} satisfies CustomerOrderDeliveredInvoiceProps;
