import { BrandShell, NavLink } from "@/components/brand-shell";
import { getT } from "@/i18n/server";

/** The Runner portal's header and menu, shared by the portal pages and the "Get ready to earn" screen. */
export async function RunnerShell({ children }: { children: React.ReactNode }) {
  const t = await getT("runner");
  const common = await getT("common");
  return (
    <BrandShell
      badge={common("badgeRunner")}
      homeHref="/runner"
      nav={
        <>
          <NavLink href="/runner">{t("navAvailable")}</NavLink>
          <NavLink href="/runner/my-orders">{t("navMyOrders")}</NavLink>
          <NavLink href="/runner/earnings">{t("navEarnings")}</NavLink>
          <NavLink href="/runner/profile">{t("navProfile")}</NavLink>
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
