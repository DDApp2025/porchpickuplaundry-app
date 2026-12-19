import { formatDateTime } from "@/lib/format";
import { createServiceClient } from "@/lib/supabase/service";

export const metadata = { title: "Waitlist" };
export const dynamic = "force-dynamic";

const REASONS: Record<string, string> = { not_open: "Booking not open yet", out_of_area: "Outside the service area" };

/** Everyone on the waitlist, newest first, with the advertising source they came from (src/lib/channel.ts). */
export default async function WaitlistPage() {
  const supabase = createServiceClient();
  const { data: rows, error } = await supabase
    .from("waitlist")
    .select("id, name, email, zip, language, source, channel, created_at, notified_at")
    .order("created_at", { ascending: false })
    .limit(500);

  return (
    <div className="space-y-4">
      <h1 className="text-3xl text-navy">Waitlist</h1>
      {error ? <p className="text-red-800">Could not load the waitlist: {error.message}</p> : null}
      {!rows?.length ? (
        <div className="card text-muted">Nobody is on the waitlist yet.</div>
      ) : (
        <ul className="space-y-3" data-testid="waitlist-list">
          {rows.map((w) => (
            <li key={w.id} className="card" data-testid="waitlist-entry">
              <p className="font-medium text-navy">{w.name || "(no name)"}</p>
              <p className="text-sm text-muted">
                {w.email} · ZIP {w.zip} · {w.language === "es" ? "Spanish" : "English"}
              </p>
              <p className="text-xs text-muted mt-1">
                {REASONS[w.source] ?? w.source} · signed up {formatDateTime(w.created_at)}
                {w.notified_at ? ` · opening email sent ${formatDateTime(w.notified_at)}` : ""}
              </p>
              <p className="text-sm mt-1">
                Source: <span data-testid="waitlist-source">{w.channel}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
