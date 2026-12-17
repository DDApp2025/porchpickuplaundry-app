import "server-only";
import { NextResponse } from "next/server";

/** Escapes text for HTML. */
export function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** A plain HTML page for the Stripe test fake (STRIPE_MOCK=1 only). Not part of the real app. */
export function mockPage(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font-family:system-ui,Arial,sans-serif;background:#f6f9fc;color:#1a1f36;margin:0;padding:32px 16px}
main{max-width:440px;margin:0 auto;background:#fff;border:1px solid #e3e8ee;border-radius:12px;padding:24px}
.tag{display:inline-block;background:#ffde92;color:#5a3d00;border-radius:4px;font-size:12px;padding:2px 6px;margin-bottom:12px}
h1{font-size:20px;margin:0 0 12px}.amount{font-size:32px;font-weight:600;margin:8px 0 16px}
button{background:#635bff;color:#fff;border:0;border-radius:6px;padding:12px 18px;font-size:16px;width:100%;cursor:pointer}
a{color:#635bff}p{line-height:1.5}
</style></head><body><main><span class="tag">TEST MODE: mock Stripe, no real payment</span>${body}</main></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export function notFound() {
  return new NextResponse("Not found", { status: 404 });
}
