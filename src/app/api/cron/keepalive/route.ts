import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/cron";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

/**
 * Daily Vercel Cron job (vercel.json). Makes one small database read so the free Supabase project sees
 * activity and is not paused after a quiet week.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const supabase = createServiceClient();
  const { error } = await supabase.from("settings").select("key").limit(1);
  if (error) {
    console.error("[cron:keepalive] database read failed", error.message);
    return NextResponse.json({ ok: false, error: "Database read failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
