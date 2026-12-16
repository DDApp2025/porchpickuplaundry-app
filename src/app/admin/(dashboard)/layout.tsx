import { BrandShell, NavLink } from "@/components/brand-shell";
import { requireAdmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <BrandShell
      badge="ADMIN"
      homeHref="/admin"
      nav={
        <>
          <NavLink href="/admin">Home</NavLink>
          <NavLink href="/admin/applications">Applications</NavLink>
          <NavLink href="/admin/runners">Runners</NavLink>
          <NavLink href="/admin/orders">Orders</NavLink>
          <NavLink href="/admin/payouts">Payouts</NavLink>
          <NavLink href="/admin/invoices">Invoices</NavLink>
          <NavLink href="/admin/settings">Settings</NavLink>
          <form action="/auth/signout" method="post">
            <button className="rounded-full px-3 py-1.5 text-cream/70 hover:bg-navy-mid whitespace-nowrap">Sign out</button>
          </form>
        </>
      }
    >
      {children}
    </BrandShell>
  );
}
