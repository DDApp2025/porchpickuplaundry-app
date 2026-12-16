import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { env } from "@/lib/env";

export default function Home() {
  return (
    <BrandShell>
      <section className="mx-auto max-w-2xl text-center py-10">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-3">Porch Pickup Laundry</p>
        <h1 className="text-4xl sm:text-5xl text-navy mb-4">Wash and fold, picked up from your porch.</h1>
        <p className="text-muted text-lg mb-8">
          Book a pickup on our main site. Local Runners pick up your laundry, wash and fold it, and bring it back.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <a className="btn btn-primary" href={`${env.marketingUrl}/#get-started`}>
            Schedule a pickup
          </a>
          <Link className="btn btn-gold" href="/apply">
            Become a Runner
          </Link>
        </div>
        <div className="mt-10 text-sm text-muted flex justify-center gap-5">
          <Link href="/runner/login" className="hover:underline">
            Runner sign in
          </Link>
          <Link href="/admin/login" className="hover:underline">
            Admin sign in
          </Link>
        </div>
      </section>
    </BrandShell>
  );
}
