import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { env } from "@/lib/env";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card text-center mt-8">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">404</p>
        <h1 className="text-3xl text-navy mb-3">We could not find that page</h1>
        <p className="text-muted mb-6">The link may be old or mistyped. Here are some places to go instead.</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/" className="btn btn-primary">
            Go to the home page
          </Link>
          <a href={`${env.marketingUrl}/#get-started`} className="btn btn-outline">
            Schedule a pickup
          </a>
        </div>
      </div>
    </BrandShell>
  );
}
