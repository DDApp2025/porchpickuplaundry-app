import { NextResponse } from "next/server";
import { bookingOpenNow } from "@/lib/launch";
import { publicFacts } from "@/lib/public-facts";
import { getSettings } from "@/lib/settings";

// Public service facts for search engines and AI assistants (LAUNCH_PLAN.md section 14, Robert 2026-12-19).
// porchpickuplaundry.com bakes these into its plain facts page, llms.txt and JSON-LD (scripts/build-facts.mjs
// in that repo, run daily), so a price changed in admin Settings reaches them. Only public facts are answered:
// prices, the Linen Concierge share, the served ZIP codes and whether booking is open. No counts, no secrets,
// no personal data.

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=300",
  };
  try {
    const settings = await getSettings();
    const { open } = await bookingOpenNow();
    return NextResponse.json(publicFacts(settings, open), { status: 200, headers });
  } catch (e) {
    console.error("[public-facts]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "unavailable" }, { status: 500, headers: { ...headers, "Cache-Control": "no-store" } });
  }
}
