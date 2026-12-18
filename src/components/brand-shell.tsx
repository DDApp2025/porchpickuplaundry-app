import Link from "next/link";
import { CustomerSiteBar } from "@/components/customer-site-bar";
import { LanguageSwitch } from "@/components/language-switch";
import { ShellFooterLinks } from "@/components/shell-footer";
import { SiteLinks } from "@/components/site-links";

/**
 * Page frame shared by every area of the app: navy header with the wordmark, cream page, small footer.
 * badge shows a small gold label next to the wordmark (for example CONCIERGE or ADMIN).
 * customerBar shows the slim "Book a pickup at porchpickuplaundry.com" bar on top (public pages; defaults to
 * languageSwitch, so the admin dashboard has none; the Linen Concierge portal turns it off).
 * hero renders full width between the header and the page content.
 * languageSwitch shows English | Español in the header (every public page; the admin dashboard turns it off).
 * siteLinks shows "My order" and "Linen Concierge sign in" at the top right (the home page and the My order page).
 */
export function BrandShell({
  children,
  badge,
  nav,
  hero,
  homeHref = "/",
  languageSwitch = true,
  customerBar = languageSwitch,
  siteLinks = false,
}: {
  children: React.ReactNode;
  badge?: string;
  nav?: React.ReactNode;
  hero?: React.ReactNode;
  homeHref?: string;
  languageSwitch?: boolean;
  customerBar?: boolean;
  siteLinks?: boolean;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      {customerBar ? <CustomerSiteBar /> : null}
      <header className="bg-navy text-cream">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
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
          {siteLinks ? (
            <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 ml-auto">
              <SiteLinks />
              {languageSwitch ? <LanguageSwitch /> : null}
            </div>
          ) : languageSwitch ? (
            <LanguageSwitch />
          ) : null}
          {nav ? <nav className="flex items-center gap-1 sm:gap-3 text-sm overflow-x-auto w-full sm:w-auto">{nav}</nav> : null}
        </div>
      </header>
      {hero}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
      <footer className="border-t border-stone bg-cream-2">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted flex flex-wrap gap-x-4 gap-y-1">
          <ShellFooterLinks />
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
