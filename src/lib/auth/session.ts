import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";

export type RunnerRow = Database["public"]["Tables"]["runners"]["Row"];

/** The signed-in Supabase user, or null. */
export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/**
 * Requires a signed-in admin (email in settings.admin_emails or profile role admin).
 * Use at the top of every admin page and server action: middleware guards pages, but server actions
 * must check on their own.
 */
export async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) redirect("/");
  return { user, profileId: user.id, email: user.email ?? "" };
}

/**
 * Requires a signed-in Linen Concierge. Returns the runners row (any status) so pages can show the right
 * message to suspended or not-yet-approved Linen Concierges. Use requireApprovedRunner for actions.
 */
export async function requireRunner(): Promise<{ userId: string; runner: RunnerRow }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/concierge/login");

  const service = createServiceClient();
  const { data: runner } = await service.from("runners").select("*").eq("profile_id", user.id).maybeSingle();
  if (!runner) redirect("/concierge/login?error=not-concierge");
  return { userId: user.id, runner };
}

export async function requireApprovedRunner() {
  const result = await requireRunner();
  if (result.runner.status !== "approved") redirect("/concierge");
  return result;
}
