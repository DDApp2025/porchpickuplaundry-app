import { redirect } from "next/navigation";
import { consumeLoginLink } from "@/lib/auth/links";
import { BrandShell } from "@/components/brand-shell";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Sign in" };

// The link opens this page and the person presses a button to finish signing in. Email link scanners
// open links automatically, so using the single-use token on page load could burn it before the person clicks.
async function finishSignIn(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const result = await consumeLoginLink(token);
  if (result.ok) redirect(result.redirectTo);
  redirect(`/auth/verify?error=${encodeURIComponent(result.message)}`);
}

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  return (
    <BrandShell>
      <div className="mx-auto max-w-md card mt-10 text-center">
        <h1 className="text-2xl text-navy mb-3">Sign in</h1>
        {error ? (
          <>
            <p className="text-muted mb-5" role="alert">
              {error}
            </p>
            <div className="flex flex-col gap-2">
              <a className="btn btn-outline" href="/runner/login">
                Runner sign in
              </a>
              <a className="btn btn-outline" href="/admin/login">
                Admin sign in
              </a>
            </div>
          </>
        ) : token ? (
          <form action={finishSignIn}>
            <input type="hidden" name="token" value={token} />
            <p className="text-muted mb-5">Press the button to finish signing in.</p>
            <SubmitButton className="btn btn-primary w-full" pendingLabel="Signing in...">
              Continue
            </SubmitButton>
          </form>
        ) : (
          <p className="text-muted">This sign-in link is missing its code. Please request a new link.</p>
        )}
      </div>
    </BrandShell>
  );
}
