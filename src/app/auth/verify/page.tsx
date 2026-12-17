import { redirect } from "next/navigation";
import { consumeLoginLink } from "@/lib/auth/links";
import { BrandShell } from "@/components/brand-shell";
import { SubmitButton } from "@/components/submit-button";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("auth");
  return { title: t("signIn") };
}

// consumeLoginLink returns English text. The page passes a short code in the address instead and shows
// the matching message in the visitor's language.
const ERROR_KEYS = {
  invalid: "linkInvalid",
  expired: "linkExpired",
  used: "linkUsed",
  lookup: "linkLookupFailed",
  error: "linkSignInFailed",
} as const;
type ErrorCode = keyof typeof ERROR_KEYS;

function errorCode(result: { reason: string; message: string }): ErrorCode {
  if (result.reason === "error") return result.message.startsWith("Something went wrong") ? "lookup" : "error";
  return Object.hasOwn(ERROR_KEYS, result.reason) ? (result.reason as ErrorCode) : "invalid";
}

// The link opens this page and the person presses a button to finish signing in. Email link scanners
// open links automatically, so using the single-use token on page load could burn it before the person clicks.
async function finishSignIn(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const result = await consumeLoginLink(token);
  if (result.ok) redirect(result.redirectTo);
  redirect(`/auth/verify?error=${errorCode(result)}`);
}

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  const t = await getT("auth");
  const errorKey = error ? (Object.hasOwn(ERROR_KEYS, error) ? ERROR_KEYS[error as ErrorCode] : "linkInvalid") : null;

  return (
    <BrandShell>
      <div className="mx-auto max-w-md card mt-10 text-center">
        <h1 className="text-2xl text-navy mb-3">{t("signIn")}</h1>
        {errorKey ? (
          <>
            <p className="text-muted mb-5" role="alert">
              {t(errorKey)}
            </p>
            <div className="flex flex-col gap-2">
              <a className="btn btn-outline" href="/concierge/login">
                {t("runnerSignIn")}
              </a>
              <a className="btn btn-outline" href="/admin/login">
                {t("adminSignIn")}
              </a>
            </div>
          </>
        ) : token ? (
          <form action={finishSignIn}>
            <input type="hidden" name="token" value={token} />
            <p className="text-muted mb-5">{t("pressButton")}</p>
            <SubmitButton className="btn btn-primary w-full" pendingLabel={t("signingIn")}>
              {t("continue")}
            </SubmitButton>
          </form>
        ) : (
          <p className="text-muted">{t("missingCode")}</p>
        )}
      </div>
    </BrandShell>
  );
}
