import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import type { Receipt } from "@/lib/receipt";

const NAVY = rgb(0x1a / 255, 0x27 / 255, 0x44 / 255);
const GOLD = rgb(0xb8 / 255, 0x94 / 255, 0x2a / 255);
const MUTED = rgb(0.42, 0.42, 0.42);

/** The standard PDF fonts cover Latin-1 (Spanish included); anything else becomes "?". */
function safe(text: string): string {
  return text.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
}

/** One payment's receipt as a one-page Letter PDF, in navy and gold like porchpickuplaundry.com. */
export async function receiptPdf(r: Receipt, locale: Locale): Promise<Uint8Array> {
  const t = translator(locale, "order");
  const te = translator(locale, "email");
  const doc = await PDFDocument.create();
  doc.setTitle(`${t("receiptPdfTitle")} ${r.orderNumber}`);
  doc.setAuthor("Porch Pickup Laundry");
  const page = doc.addPage([612, 792]);
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const left = 56;
  const right = 556;
  let y = 792;

  page.drawRectangle({ x: 0, y: 792 - 96, width: 612, height: 96, color: NAVY });
  page.drawText("Porch Pickup Laundry", { x: left, y: 792 - 52, size: 24, font: serif, color: rgb(0.98, 0.97, 0.95) });
  page.drawText(safe(t("receiptPdfTitle").toUpperCase()), { x: left, y: 792 - 76, size: 10, font: bold, color: GOLD });
  y = 792 - 140;

  const text = (s: string, x: number, size = 11, font: PDFFont = sans, color = NAVY) => page.drawText(safe(s), { x, y, size, font, color });
  const rightText = (s: string, size = 11, font: PDFFont = sans) => {
    const w = font.widthOfTextAtSize(safe(s), size);
    page.drawText(safe(s), { x: right - w, y, size, font, color: NAVY });
  };

  text(t("receiptTitle"), left, 20, serif);
  rightText(r.amount, 20, bold);
  y -= 30;
  const rows: [string, string][] = [
    [t("receiptOrder"), `${r.orderNumber} (${r.invoiceNumber})`],
    [t("receiptDate"), r.paidAt],
    ...(r.card ? [[t("receiptPaidWith"), r.card] as [string, string]] : []),
    [te("rcRowFor"), r.kindLabel],
    [t("receiptPickup"), r.pickup],
    [t("receiptCustomer"), r.customerName],
    [t("address"), r.address],
  ];
  for (const [label, value] of rows) {
    text(label, left, 10, sans, MUTED);
    text(value, left + 120, 11);
    y -= 18;
  }
  y -= 10;
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: GOLD });
  y -= 22;
  for (const l of r.lines) {
    text(l.label, left, 11, l.strong ? bold : sans);
    rightText(l.amount, 11, l.strong ? bold : sans);
    y -= 18;
  }
  if (r.refunded) {
    y -= 4;
    text(r.refunded, left, 11, sans, MUTED);
    y -= 18;
  }
  y -= 10;
  // Wraps a paragraph at the page width.
  const paragraph = (value: string, size: number, gap: number) => {
    let line = "";
    for (const w of safe(value).split(" ")) {
      const next = line ? `${line} ${w}` : w;
      if (sans.widthOfTextAtSize(next, size) > right - left && line) {
        text(line, left, size, sans, MUTED);
        y -= size + 4;
        line = w;
      } else line = next;
    }
    if (line) {
      text(line, left, size, sans, MUTED);
      y -= gap;
    }
  };
  if (r.backLine) paragraph(r.backLine, 10, 20);
  if (r.note) paragraph(r.note, 10, 20);
  if (r.bagDef) paragraph(r.bagDef, 10, 20);
  y = 70;
  paragraph(te("footer"), 7.5, 12);
  return doc.save();
}
