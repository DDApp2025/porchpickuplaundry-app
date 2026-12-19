import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { formatDateTime, formatPhone } from "@/lib/format";
import { homeZipOf } from "@/lib/distance";
import { areaForZip } from "@/lib/service-areas";
import { createServiceClient } from "@/lib/supabase/service";

export const metadata = { title: "Linen Concierge applications" };

const FILTERS = [
  { key: "open", label: "Needs review", statuses: ["pending", "needs_info"] },
  { key: "approved", label: "Approved", statuses: ["approved"] },
  { key: "rejected", label: "Rejected", statuses: ["rejected"] },
  { key: "all", label: "All", statuses: [] },
] as const;

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter = "open" } = await searchParams;
  const active = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];

  const supabase = createServiceClient();
  let query = supabase
    .from("runners")
    .select("id, name, email, phone, status, home_address, travel_miles, created_at, channel")
    .order("created_at", { ascending: true });
  if (active.statuses.length) query = query.in("status", [...active.statuses]);
  const { data: runners, error } = await query;

  return (
    <div>
      <h1 className="text-3xl text-navy mb-4">Linen Concierge applications</h1>
      <div className="flex flex-wrap gap-2 mb-5">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/applications?filter=${f.key}`}
            className={`rounded-full border px-3 py-1 text-sm ${f.key === active.key ? "bg-navy text-cream border-navy" : "border-stone bg-white text-navy"}`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {error ? <p className="text-red-800">Could not load applications: {error.message}</p> : null}

      {!runners?.length ? (
        <div className="card text-muted">No applications here.</div>
      ) : (
        <ul className="space-y-3" data-testid="applications-list">
          {runners.map((r) => {
            const homeZip = homeZipOf(r.home_address);
            return (
              <li key={r.id}>
                <Link href={`/admin/applications/${r.id}`} className="card flex flex-wrap items-center justify-between gap-3 hover:border-gold">
                  <div>
                    <p className="font-medium text-navy">{r.name}</p>
                    <p className="text-sm text-muted">
                      {r.email} · {formatPhone(r.phone)}
                    </p>
                    <p className="text-xs text-muted mt-1">
                      {homeZip ? `${areaForZip(homeZip)} ${homeZip}` : "Home ZIP unknown"} · up to {r.travel_miles} miles · applied {formatDateTime(r.created_at)} · source {r.channel}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
