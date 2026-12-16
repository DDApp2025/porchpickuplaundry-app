import { BrandShell, NavLink } from "@/components/brand-shell";
import { requireRunner } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function RunnerLayout({ children }: { children: React.ReactNode }) {
  await requireRunner();
  return (
    <BrandShell
      badge="RUNNER"
      homeHref="/runner"
      nav={
        <>
          <NavLink href="/runner">Available</NavLink>
          <NavLink href="/runner/my-orders">My orders</NavLink>
          <NavLink href="/runner/earnings">Earnings</NavLink>
          <NavLink href="/runner/profile">Profile</NavLink>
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
