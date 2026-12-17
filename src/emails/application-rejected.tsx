import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { Callout, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationRejectedProps = { firstName: string; reason?: string | null; locale?: Locale };

export default function ApplicationRejected({ firstName, reason, locale = "en" }: ApplicationRejectedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("rejPreview")} heading={t("rejHeading")} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("rejBody")}</P>
      {reason ? (
        <Callout>
          <P>{reason}</P>
        </Callout>
      ) : null}
      <P>{t("rejAgain")}</P>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

ApplicationRejected.PreviewProps = { firstName: "Jordan", reason: "We need Linen Concierges with a home washer and dryer." } satisfies ApplicationRejectedProps;
