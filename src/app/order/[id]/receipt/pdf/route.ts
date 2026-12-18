import { NextResponse, type NextRequest } from "next/server";
import { getLocaleForOrder } from "@/i18n/server";
import { buildReceipt, buildTipReceipt, resolveReceiptAccess } from "@/lib/receipt";
import { receiptPdf } from "@/lib/receipt-pdf";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Download receipt button: one payment's (or tip's) receipt as a PDF (same access rules as the receipt page). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  const sp = request.nextUrl.searchParams;
  const access = await resolveReceiptAccess(id, {
    session_id: sp.get("session_id") ?? undefined,
    payment: sp.get("payment") ?? undefined,
    tip: sp.get("tip") ?? undefined,
    t: sp.get("t") ?? undefined,
  });
  if (access.kind !== "ok" && access.kind !== "tip") return new NextResponse("Not found", { status: 404 });
  const locale = await getLocaleForOrder(access.order.language);
  // A tip has its own receipt, with the tip as its own line.
  const receipt = access.kind === "tip" ? await buildTipReceipt(access.order, access.tip, locale) : await buildReceipt(access.order, access.payment, locale);
  const bytes = await receiptPdf(receipt, locale);
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="porch-pickup-laundry-receipt-${receipt.orderNumber}-${receipt.paymentId.slice(0, 8)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
