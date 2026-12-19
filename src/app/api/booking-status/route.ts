import { NextResponse, type NextRequest } from "next/server";
import { corsHeaders } from "@/lib/cors";
import { bookingOpenNow } from "@/lib/launch";

// Whether the booking form takes paid bookings right now (Robert, 2026-12-19). The porchpickuplaundry.com form
// asks before it is filled: when booking is not open yet it shows the waitlist (name, email, ZIP) instead.
//   200 { open: true }    enough Linen Concierges are ready: the normal paid booking form
//   200 { open: false }   not open yet: the waitlist, no payment taken
// Only the yes or no is answered (not how many Linen Concierges there are). /api/bookings checks again on submit.

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function GET(request: NextRequest) {
  const headers = { ...corsHeaders(request.headers.get("origin")), "Cache-Control": "no-store" };
  try {
    const { open } = await bookingOpenNow();
    return NextResponse.json({ open }, { status: 200, headers });
  } catch (e) {
    console.error("[booking-status]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "unavailable" }, { status: 500, headers });
  }
}
