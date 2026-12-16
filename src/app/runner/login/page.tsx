import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { EmailLoginForm } from "@/components/email-login-form";
import { LINK_TTL_MINUTES } from "@/lib/auth/links";
import { requestRunnerLink } from "@/lib/auth/request-link";

export const metadata = { title: "Runner sign in" };

export default async function RunnerLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <BrandShell badge="RUNNER">
      <div className="mx-auto max-w-md card mt-8">
        <h1 className="text-2xl text-navy mb-2">Runner sign in</h1>
        <p className="text-sm text-muted mb-5">Enter the email you applied with. We will email you a one-time sign-in link.</p>
        {error === "not-runner" ? (
          <p className="mb-4 rounded-lg border border-gold bg-gold-light px-3 py-2 text-sm" role="alert">
            That account is not set up as a Runner. Sign in with the email you used on your Runner application.
          </p>
        ) : null}
        <EmailLoginForm action={requestRunnerLink} ttlMinutes={LINK_TTL_MINUTES.runner} />
        <p className="mt-6 text-sm text-muted">
          Not a Runner yet?{" "}
          <Link href="/apply" className="text-navy underline">
            Apply here
          </Link>
          .
        </p>
      </div>
    </BrandShell>
  );
}
