import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { EmailLayout, Muted, P } from "./components/layout";

export type ApplicationReceivedProps = { firstName: string; locale?: Locale };

export default function ApplicationReceived({ firstName, locale = "en" }: ApplicationReceivedProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("rcvPreview")} heading={t("rcvHeading")} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("rcvBody")}</P>
      <P>{t("rcvMore")}</P>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

ApplicationReceived.PreviewProps = { firstName: "Jordan" } satisfies ApplicationReceivedProps;
