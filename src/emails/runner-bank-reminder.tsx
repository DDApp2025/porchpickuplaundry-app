import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, EmailLayout, Muted, P } from "./components/layout";

export type RunnerBankReminderProps = { firstName: string; loginUrl: string; locale?: Locale };

/** Item 17: sent 24 hours and 72 hours after approval while the Linen Concierge's bank account is still missing. */
export default function RunnerBankReminder({ firstName, loginUrl, locale = "en" }: RunnerBankReminderProps) {
  const t = translator(locale, "email");
  const r = translator(locale, "runner");
  return (
    <EmailLayout preview={t("brPreview")} heading={t("brHeading")} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("brBody")}</P>
      <CTA href={loginUrl}>{t("brCta")}</CTA>
      <P>{r("bankHaveReady")}</P>
      <Muted>{t("brSignIn", { url: loginUrl })}</Muted>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

RunnerBankReminder.PreviewProps = {
  firstName: "Jordan",
  loginUrl: "https://app.porchpickuplaundry.com/concierge/login",
} satisfies RunnerBankReminderProps;
