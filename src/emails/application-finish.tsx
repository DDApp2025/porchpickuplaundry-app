import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, EmailLayout, Muted, P } from "./components/layout";

export type ApplicationFinishProps = { firstName: string; finishUrl: string; reminder?: boolean; locale?: Locale };

/** Step 1 of the application is saved: the applicant's own link to step 2. Also used for the two reminders. */
export default function ApplicationFinish({ firstName, finishUrl, reminder = false, locale = "en" }: ApplicationFinishProps) {
  const t = translator(locale, "email");
  return (
    <EmailLayout preview={t(reminder ? "finReminderPreview" : "finPreview")} heading={t(reminder ? "finReminderHeading" : "finHeading")} badge="CONCIERGE" locale={locale}>
      <P>{t("hi", { name: firstName })}</P>
      <P>{t(reminder ? "finReminderBody" : "finBody")}</P>
      <P>{t("finNeed")}</P>
      <CTA href={finishUrl}>{t("finCta")}</CTA>
      <P>{t("finLater")}</P>
      <Muted>{t("questionsReply")}</Muted>
    </EmailLayout>
  );
}

ApplicationFinish.PreviewProps = {
  firstName: "Jordan",
  finishUrl: "https://app.porchpickuplaundry.com/apply/finish?r=example&c=example",
} satisfies ApplicationFinishProps;
