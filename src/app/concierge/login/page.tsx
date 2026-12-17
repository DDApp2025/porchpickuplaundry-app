import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { EmailLoginForm } from "@/components/email-login-form";
import { getT } from "@/i18n/server";
import { LINK_TTL_MINUTES } from "@/lib/auth/links";
import { requestRunnerLink } from "@/lib/auth/request-link";

export async function generateMetadata() {
  const t = await getT("auth");
  return { title: t("runnerSignIn") };
}

export default async function RunnerLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const t = await getT("auth");
  return (
    <BrandShell badge="CONCIERGE" customerBar={false}>
      <div className="mx-auto max-w-md card mt-8">
        <h1 className="text-2xl text-navy mb-2">{t("runnerSignIn")}</h1>
        <p className="text-sm text-muted mb-5">{t("runnerIntro")}</p>
        {error === "not-concierge" ? (
          <p className="mb-4 rounded-lg border border-gold bg-gold-light px-3 py-2 text-sm" role="alert">
            {t("notRunner")}
          </p>
        ) : null}
        <EmailLoginForm action={requestRunnerLink} ttlMinutes={LINK_TTL_MINUTES.runner} />
        <p className="mt-6 text-sm text-muted">
          {t("notRunnerYet")}{" "}
          <Link href="/apply" className="text-navy underline">
            {t("applyHere")}
          </Link>
          .
        </p>
      </div>
    </BrandShell>
  );
}
