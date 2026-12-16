import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";

export const metadata = { title: "Application received" };

export default function ThanksPage() {
  return (
    <BrandShell badge="RUNNER">
      <div className="mx-auto max-w-xl card text-center mt-6">
        <h1 className="text-3xl text-navy mb-3">Application received</h1>
        <p className="text-muted mb-2">Thank you. We sent a confirmation to your email.</p>
        <p className="text-muted mb-6">
          We review every application by hand and usually reply within 2 business days. If we approve you, the email will
          include a link to sign in to the Runner portal.
        </p>
        <Link href="/" className="btn btn-outline">
          Back to home
        </Link>
      </div>
    </BrandShell>
  );
}
