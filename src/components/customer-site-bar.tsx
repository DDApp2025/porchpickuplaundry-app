"use client";

import { useT } from "@/i18n/client";

const MARKETING_URL = (process.env.NEXT_PUBLIC_MARKETING_URL || "https://porchpickuplaundry.com").replace(/\/$/, "");

/**
 * Item 19: the app's match for the website's "Become a Linen Concierge" bar. A slim navy bar above the header
 * that sends customers who land here back to porchpickuplaundry.com to book. Shown on public pages, not in the
 * Linen Concierge portal or the admin dashboard.
 */
export function CustomerSiteBar() {
  const t = useT("common");
  return (
    <div className="bg-navy-mid text-cream text-xs sm:text-sm" data-testid="customer-site-bar">
      <div className="mx-auto max-w-6xl px-4 py-1.5 text-center">
        {t("customerBarText")}{" "}
        <a href={MARKETING_URL} className="font-semibold text-gold underline-offset-2 hover:underline">
          {t("customerBarLink")} <span aria-hidden="true">&rarr;</span>
        </a>
      </div>
    </div>
  );
}
