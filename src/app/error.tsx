"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BrandShell } from "@/components/brand-shell";
import { useT } from "@/i18n/client";
import { CONTACT_EMAIL } from "@/lib/contact";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT("auth");
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card text-center mt-8" role="alert">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">{t("errorLabel")}</p>
        <h1 className="text-3xl text-navy mb-3">{t("errorHeading")}</h1>
        <p className="text-muted mb-6">{t("errorBody", { email: CONTACT_EMAIL })}</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button type="button" onClick={() => reset()} className="btn btn-primary">
            {t("tryAgain")}
          </button>
          <Link href="/" className="btn btn-outline">
            {t("goHome")}
          </Link>
        </div>
        {error.digest ? <p className="mt-6 text-xs text-muted">{t("errorReference", { digest: error.digest })}</p> : null}
      </div>
    </BrandShell>
  );
}
