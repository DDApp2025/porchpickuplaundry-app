import { BrandShell, NavLink } from "@/components/brand-shell";
import { cookies } from "next/headers";
import { FlashBanner } from "@/components/flash";
import { decodeFlash, FLASH_COOKIE } from "@/lib/flash";
import { requireAdmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const flash = decodeFlash((await cookies()).get(FLASH_COOKIE)?.value);
  return (
    <BrandShell
      badge="ADMIN"
      languageSwitch={false}
      homeHref="/admin"
      nav={
        <>
          <NavLink href="/admin">Home</NavLink>
          <NavLink href="/admin/applications">Applications</NavLink>
          <NavLink href="/admin/concierges">Linen Concierges</NavLink>
          <NavLink href="/admin/orders">Orders</NavLink>
          <NavLink href="/admin/payouts">Payouts</NavLink>
          <NavLink href="/admin/invoices">Invoices</NavLink>
          <NavLink href="/admin/waitlist">Waitlist</NavLink>
          <NavLink href="/admin/sources">Sources</NavLink>
          <NavLink href="/admin/settings">Settings</NavLink>
          <form action="/auth/signout" method="post">
            <button className="rounded-full px-3 py-1.5 text-cream/70 hover:bg-navy-mid whitespace-nowrap">Sign out</button>
          </form>
        </>
      }
    >
      <FlashBanner initial={flash} />
      {children}
    </BrandShell>
  );
}
