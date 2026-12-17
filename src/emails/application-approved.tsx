import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, Callout, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationApprovedProps = { firstName: string; signInUrl: string; ttlMinutes: number; runnerLoginUrl: string; locale?: Locale };

export default function ApplicationApproved({ firstName, signInUrl, ttlMinutes, runnerLoginUrl, locale = "en" }: ApplicationApprovedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("aprPreview")} heading={t("aprHeading")} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("aprBody")}</P>
      <CTA href={signInUrl}>{t("aprCta")}</CTA>
      <Callout>
        <P>{t("aprLink", { minutes: ttlMinutes, url: runnerLoginUrl })}</P>
      </Callout>
      <P>{t("aprStripe")}</P>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

ApplicationApproved.PreviewProps = {
  firstName: "Jordan",
  signInUrl: "https://app.porchpickuplaundry.com/auth/verify?token=example",
  ttlMinutes: 15,
  runnerLoginUrl: "https://app.porchpickuplaundry.com/concierge/login",
} satisfies ApplicationApprovedProps;
