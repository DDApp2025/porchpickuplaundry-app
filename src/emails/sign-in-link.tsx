import type { Locale } from "../i18n/config";
import { translator } from "../i18n/translate";
import { CTA, EmailLayout, Muted, P } from "./components/layout";

/** Admin sign-in links leave locale out, so they stay English. */
export type SignInLinkProps = { url: string; ttlMinutes: number; area: "Concierge" | "Admin" | "Customer"; locale?: Locale };

export default function SignInLink({ url, ttlMinutes, area, locale = "en" }: SignInLinkProps) {
  const t = translator(locale, "email");
  const badge = area === "Concierge" ? "CONCIERGE" : area === "Admin" ? "ADMIN" : undefined;
  return (
    <EmailLayout preview={t("siHeading")} heading={t("siHeading")} badge={badge} locale={locale}>
      <P>{t("siBody", { minutes: ttlMinutes })}</P>
      <CTA href={url}>{t("siCta")}</CTA>
      <Muted>{t("siIgnore")}</Muted>
      <Muted>{t("siCopy", { url })}</Muted>
    </EmailLayout>
  );
}

SignInLink.PreviewProps = { url: "https://app.porchpickuplaundry.com/auth/verify?token=example", ttlMinutes: 15, area: "Concierge" } satisfies SignInLinkProps;
