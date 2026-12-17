import { BankAccountBanner } from "@/components/bank-account-banner";
import { requireRunner } from "@/lib/auth/session";
import { RunnerShell } from "../runner-shell";

export const dynamic = "force-dynamic";

/**
 * Every Linen Concierge portal page. Until the bank account is added, the banner sits on top of each page (item 17).
 * The "Get ready to earn" screen (/concierge/get-ready) is outside this layout, so its one button stands alone.
 */
export default async function RunnerLayout({ children }: { children: React.ReactNode }) {
  const { runner } = await requireRunner();
  return (
    <RunnerShell>
      <BankAccountBanner runner={runner} />
      {children}
    </RunnerShell>
  );
}
