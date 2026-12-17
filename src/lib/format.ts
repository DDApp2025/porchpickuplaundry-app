// Display helpers shared across pages. All dates show in Las Vegas time.

const TZ = "America/Los_Angeles";

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatPhone(value: string | null | undefined): string {
  const d = String(value ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(value ?? "");
}

export function windowLabel(w: string | null | undefined): string {
  return w === "am" ? "AM (8am to 12pm)" : w === "pm" ? "PM (12pm to 8pm)" : "";
}

/** Human label for any order or runner status value. */
export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: "Pending",
    pending_out_of_area: "Outside service area",
    waiting_for_runners: "Waiting for Runners",
    accepted: "Accepted",
    picked_up: "Picked up",
    washing: "Washing",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    completed: "Completed",
    canceled: "Canceled",
    no_show: "No show",
    needs_info: "Needs info",
    approved: "Approved",
    suspended: "Suspended",
    rejected: "Rejected",
    unpaid: "Unpaid",
    paid: "Paid",
    waived: "Waived",
    transferred: "Transferred",
    processing: "Processing",
    failed: "Failed",
  };
  return labels[status] ?? status;
}
