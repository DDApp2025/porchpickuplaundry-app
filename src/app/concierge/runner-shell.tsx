import { BrandShell, NavLink } from "@/components/brand-shell";
import { getT } from "@/i18n/server";

/** The Linen Concierge portal's header and menu, shared by the portal pages and the "Get ready to earn" screen. */
export async function RunnerShell({ children }: { children: React.ReactNode }) {
  const t = await getT("runner");
  const common = await getT("common");
  return (
    <BrandShell
      customerBar={false}
      badge={common("badgeRunner")}
      homeHref="/concierge"
      nav={
        <>
          <NavLink href="/concierge">{t("navAvailable")}</NavLink>
          <NavLink href="/concierge/my-orders">{t("navMyOrders")}</NavLink>
          <NavLink href="/concierge/earnings">{t("navEarnings")}</NavLink>
          <NavLink href="/concierge/profile">{t("navProfile")}</NavLink>
          <form action="/auth/signout" method="post">
            <button className="rounded-full px-3 py-1.5 text-cream/70 hover:bg-navy-mid whitespace-nowrap">{t("signOut")}</button>
          </form>
        </>
      }
    >
      {children}
    </BrandShell>
  );
}
