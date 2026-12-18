import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type RunnerTipReceivedProps = {
  firstName: string;
  amount: string;
  orderNumber: string;
  customerFirstName: string;
  orderUrl: string;
  locale?: Locale;
};

/** A customer tipped the Linen Concierge. The whole tip is theirs; it goes to their bank account through Stripe. */
export default function RunnerTipReceived({ firstName, amount, orderNumber, customerFirstName, orderUrl, locale = "en" }: RunnerTipReceivedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("tipRunnerSubject", { amount })} heading={t("tipRunnerHeading", { amount })} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("tipRunnerBody", { customer: customerFirstName, amount, order: orderNumber })}</P>
      <Details
        rows={[
          [t("tipRunnerRowTip"), amount],
          [t("rowOrder"), orderNumber],
        ]}
      />
      <P>{t("tipRunnerAllYours")}</P>
      <CTA href={orderUrl}>{t("tipRunnerCta")}</CTA>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

RunnerTipReceived.PreviewProps = {
  firstName: "Jordan",
  amount: "$5.00",
  orderNumber: "PPL-A1B2C3D4",
  customerFirstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/concierge/order/example",
} satisfies RunnerTipReceivedProps;
