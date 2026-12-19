import { defaultRange, sourceReport, type SourceCounts } from "@/lib/sources";

export const metadata = { title: "Sources" };
export const dynamic = "force-dynamic";

const COLUMNS: { key: keyof SourceCounts; label: string }[] = [
  { key: "waitlist", label: "Waitlist sign-ups" },
  { key: "applications", label: "Applications" },
  { key: "approved", label: "Approved Linen Concierges" },
  { key: "firstOrders", label: "First orders" },
  { key: "orders", label: "Total orders" },
];

const isDate = (v: string | undefined): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/**
 * Which advertising channels work (LAUNCH_PLAN.md section 13 B 4). Each link Robert posts carries ?src=tag; the tag
 * is stored on waitlist sign-ups, applications and orders (src/lib/channel.ts). A visit with no tag is "direct".
 */
export default async function SourcesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const q = await searchParams;
  const def = defaultRange();
  let from = isDate(q.from) ? q.from : def.from;
  let to = isDate(q.to) ? q.to : def.to;
  if (from > to) [from, to] = [to, from];
  const rows = await sourceReport({ from, to });

  return (
    <div className="space-y-5">
      <h1 className="text-3xl text-navy">Sources</h1>
      <p className="text-sm text-muted max-w-3xl">
        Which advertising links bring people in. Put a tag on each link you post, for example porchpickuplaundry.com/?src=nextdoor or
        app.porchpickuplaundry.com/apply?src=craigslist. The tag is kept for the whole visit, through the Stripe payment page. A visit with
        no tag is counted as direct. Orders count only once paid; a first order is a customer&apos;s first paid order. Dates are Las Vegas
        dates.
      </p>
      <form method="get" className="flex flex-wrap items-end gap-3" data-testid="sources-range">
        <label className="block">
          <span className="field-label">From</span>
          <input className="field" type="date" name="from" defaultValue={from} />
        </label>
        <label className="block">
          <span className="field-label">To</span>
          <input className="field" type="date" name="to" defaultValue={to} />
        </label>
        <button className="btn btn-primary">Show</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm" data-testid="sources-table">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-2 pr-4">Source</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="py-2 pr-4">
                  {c.label}
                  <span className="block text-xs font-normal">
                    {from} to {to} / all time
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.channel} className="border-t border-stone" data-testid={`source-${r.channel}`}>
                <td className="py-2 pr-4 font-medium text-navy">{r.channel}</td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="py-2 pr-4" data-testid={`source-${r.channel}-${c.key}`}>
                    <span data-testid="range">{r.range[c.key]}</span> / <span className="text-muted" data-testid="all">{r.allTime[c.key]}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
