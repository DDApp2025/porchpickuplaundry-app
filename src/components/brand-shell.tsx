import Link from "next/link";

/**
 * Page frame shared by every area of the app: navy header with the wordmark, cream page, small footer.
 * badge shows a small gold label next to the wordmark (for example RUNNER or ADMIN).
 * hero renders full width between the header and the page content.
 */
export function BrandShell({
  children,
  badge,
  nav,
  hero,
  homeHref = "/",
}: {
  children: React.ReactNode;
  badge?: string;
  nav?: React.ReactNode;
  hero?: React.ReactNode;
  homeHref?: string;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-navy text-cream">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between gap-3">
          <Link href={homeHref} className="flex items-center gap-2 shrink-0">
            <span className="font-display text-lg sm:text-xl tracking-wide">Porch Pickup Laundry</span>
            {badge ? (
              <span
                className="rounded-full bg-gold px-2 py-0.5 text-[0.65rem] font-semibold tracking-[0.12em] text-white"
                data-testid="area-badge"
              >
                {badge}
              </span>
            ) : null}
          </Link>
          {nav ? <nav className="flex items-center gap-1 sm:gap-3 text-sm overflow-x-auto">{nav}</nav> : null}
        </div>
      </header>
      {hero}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
      <footer className="border-t border-stone bg-cream-2">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted flex flex-wrap gap-x-4 gap-y-1">
          <span>Porch Pickup Laundry, Las Vegas NV</span>
          <Link href="/terms" className="hover:underline">
            Terms
          </Link>
          <Link href="/privacy" className="hover:underline">
            Privacy
          </Link>
          <Link href="/runner-agreement" className="hover:underline">
            Runner Agreement
          </Link>
          <Link href="/liability" className="hover:underline">
            Liability
          </Link>
        </div>
      </footer>
    </div>
  );
}

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-full px-3 py-1.5 text-cream/90 hover:bg-navy-mid whitespace-nowrap">
      {children}
    </Link>
  );
}
