import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { acceptAction, advanceAction, noShowAction, releaseAction } from "@/app/concierge/(portal)/order/[id]/actions";

const ACTIONS: Record<string, (formData: FormData) => Promise<string>> = {
  accept: acceptAction,
  advance: advanceAction,
  release: releaseAction,
  "no-show": noShowAction,
};

/**
 * Runs a Linen Concierge order action posted as a plain HTML form (<PostForm endpoint="/concierge/act">) and sends
 * the browser to the resulting page with a 303. Same reason as /admin/act: in production builds, server
 * actions driven by the Next.js client router sometimes never finished in the browser, which left the
 * Linen Concierge's status buttons stuck. Each action checks requireApprovedRunner() itself.
 */
export async function POST(request: NextRequest) {
  const own = new Set([request.nextUrl.origin, env.appUrl]);
  const origin = request.headers.get("origin") ?? originOf(request.headers.get("referer"));
  const t = await getT("runner");
  if (!origin || !own.has(origin)) return new NextResponse(t("forbidden"), { status: 403 });

  const formData = await request.formData();
  const run = ACTIONS[String(formData.get("_action") ?? "")];
  if (!run) return new NextResponse(t("unknownAction"), { status: 400 });

  const target = await run(formData);
  const safe = target.startsWith("/concierge") ? target : "/concierge";
  return NextResponse.redirect(new URL(safe, request.nextUrl.origin), 303);
}

function originOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
