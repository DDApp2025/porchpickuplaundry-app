import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Claims the right to send a notice of `kind` for `key` (for example an email address) when none was sent in the
 * last `everyMs`. True means send now; the claim is recorded first (an insert, or a conditional update of the
 * last send time), so two requests at once cannot both send. A storage error lets the notice through.
 */
export async function claimNotice(kind: string, key: string, everyMs: number, now = new Date()): Promise<boolean> {
  const supabase = createServiceClient();
  const k = key.trim().toLowerCase().slice(0, 300);
  const { error } = await supabase.from("notice_throttle").insert({ kind, key: k, sent_at: now.toISOString() });
  if (!error) return true;
  if (error.code !== "23505") {
    console.error(`[throttle] ${kind}:`, error.message);
    return true;
  }
  const { data } = await supabase
    .from("notice_throttle")
    .update({ sent_at: now.toISOString() })
    .eq("kind", kind)
    .eq("key", k)
    .lt("sent_at", new Date(now.getTime() - everyMs).toISOString())
    .select("kind")
    .maybeSingle();
  return Boolean(data);
}
