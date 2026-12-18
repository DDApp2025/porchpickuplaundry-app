"use client";

import Link from "next/link";
import { useT } from "@/i18n/client";

/**
 * Top right of the public pages (Robert, 2026-12-18): "Linen Concierge sign in" (the Linen Concierge sign-in page)
 * and "My order" (customers: enter your email, get a link, see your orders). Small enough to fit on a phone.
 */
export function SiteLinks() {
  const t = useT("common");
  return (
    <nav aria-label={t("siteLinksLabel")} className="flex items-center gap-1 text-xs sm:text-sm" data-testid="site-links">
      <Link href="/my-orders" className="rounded-full px-2.5 py-1.5 min-h-[36px] flex items-center text-cream/90 hover:bg-navy-mid hover:text-cream whitespace-nowrap" data-testid="site-link-my-order">
        {t("navMyOrder")}
      </Link>
      <Link href="/concierge/login" className="rounded-full px-2.5 py-1.5 min-h-[36px] flex items-center text-cream/90 hover:bg-navy-mid hover:text-cream whitespace-nowrap" data-testid="site-link-concierge">
        {t("navConciergeSignIn")}
      </Link>
    </nav>
  );
}
