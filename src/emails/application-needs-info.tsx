import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { Callout, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationNeedsInfoProps = { firstName: string; note: string; locale?: Locale };

export default function ApplicationNeedsInfo({ firstName, note, locale = "en" }: ApplicationNeedsInfoProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t("niHeading")} heading={t("niHeading")} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t("niBody")}</P>
      <Callout>
        <P>{note}</P>
      </Callout>
      <P>{t("niReply")}</P>
      <Muted>{t("niThanks")}</Muted>
    </EmailLayout>
  );
}

ApplicationNeedsInfo.PreviewProps = { firstName: "Jordan", note: "Your insurance card photo is blurry. Please send a clearer photo." } satisfies ApplicationNeedsInfoProps;
