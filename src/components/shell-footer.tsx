"use client";

import Link from "next/link";
import { useT } from "@/i18n/client";

export function ShellFooterLinks() {
  const t = useT("common");
  return (
    <>
      <span>{t("footerPlace")}</span>
      <Link href="/terms" className="hover:underline">
        {t("terms")}
      </Link>
      <Link href="/privacy" className="hover:underline">
        {t("privacy")}
      </Link>
      <Link href="/concierge-agreement" className="hover:underline">
        {t("runnerAgreement")}
      </Link>
      <Link href="/liability" className="hover:underline">
        {t("liability")}
      </Link>
    </>
  );
}
