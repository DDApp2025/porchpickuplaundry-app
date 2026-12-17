import { BrandShell } from "@/components/brand-shell";
import { EmailLoginForm } from "@/components/email-login-form";
import { LINK_TTL_MINUTES } from "@/lib/auth/links";
import { requestAdminLink } from "@/lib/auth/request-link";

export const metadata = { title: "Admin sign in" };

export default function AdminLoginPage() {
  return (
    <BrandShell badge="ADMIN" languageSwitch={false}>
      <div className="mx-auto max-w-md card mt-8">
        <h1 className="text-2xl text-navy mb-2">Admin sign in</h1>
        <p className="text-sm text-muted mb-5">We will email you a one-time sign-in link. After you sign in, this device stays signed in for 30 days.</p>
        <EmailLoginForm action={requestAdminLink} ttlMinutes={LINK_TTL_MINUTES.admin} />
      </div>
    </BrandShell>
  );
}
