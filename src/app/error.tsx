"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BrandShell } from "@/components/brand-shell";
import { CONTACT_EMAIL } from "@/lib/contact";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card text-center mt-8" role="alert">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">Something went wrong</p>
        <h1 className="text-3xl text-navy mb-3">Sorry, that did not work</h1>
        <p className="text-muted mb-6">
          Something went wrong on our side. Please try again. If it keeps happening, email us at {CONTACT_EMAIL} and we will help.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button type="button" onClick={() => reset()} className="btn btn-primary">
            Try again
          </button>
          <Link href="/" className="btn btn-outline">
            Go to the home page
          </Link>
        </div>
        {error.digest ? <p className="mt-6 text-xs text-muted">Error reference: {error.digest}</p> : null}
      </div>
    </BrandShell>
  );
}
