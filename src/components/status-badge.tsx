"use client";

import { useLocale } from "@/i18n/client";
import { statusLabel } from "@/lib/format";

const tone: Record<string, string> = {
  awaiting_payment: "bg-stone text-muted border-stone",
  pending: "bg-gold-light text-navy border-gold",
  needs_info: "bg-gold-light text-navy border-gold",
  waiting_for_runners: "bg-gold-light text-navy border-gold",
  pending_out_of_area: "bg-red-50 text-red-900 border-red-300",
  accepted: "bg-blue-50 text-navy border-navy-mid",
  picked_up: "bg-blue-50 text-navy border-navy-mid",
  washing: "bg-blue-50 text-navy border-navy-mid",
  out_for_delivery: "bg-blue-50 text-navy border-navy-mid",
  delivered: "bg-green-50 text-green-900 border-green-300",
  completed: "bg-green-50 text-green-900 border-green-300",
  approved: "bg-green-50 text-green-900 border-green-300",
  paid: "bg-green-50 text-green-900 border-green-300",
  canceled: "bg-stone text-muted border-stone",
  no_show: "bg-stone text-muted border-stone",
  waived: "bg-stone text-muted border-stone",
  rejected: "bg-red-50 text-red-900 border-red-300",
  suspended: "bg-red-50 text-red-900 border-red-300",
  unpaid: "bg-red-50 text-red-900 border-red-300",
  transferred: "bg-green-50 text-green-900 border-green-300",
  processing: "bg-blue-50 text-navy border-navy-mid",
  failed: "bg-red-50 text-red-900 border-red-300",
};

/** The status in the page's language (always English on the admin dashboard). */
export function StatusBadge({ status }: { status: string }) {
  const locale = useLocale();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone[status] ?? "bg-cream-2 text-navy border-stone"}`}>
      {statusLabel(status, locale)}
    </span>
  );
}
