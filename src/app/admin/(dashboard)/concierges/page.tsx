import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { StripeStatus } from "@/components/stripe-status";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { formatDateTime, formatPhone, statusLabel } from "@/lib/format";
import { homeZipOf, TRAVEL_MILES_CHOICES } from "@/lib/distance";
import { AREA_NAMES, areaForZip } from "@/lib/service-areas";
import { createServiceClient } from "@/lib/supabase/service";
import { ActionForm } from "@/components/action-form";

export const metadata = { title: "Linen Concierges" };
export const dynamic = "force-dynamic";

const STATUS_FILTERS = ["all", "approved", "pending", "needs_info", "suspended", "rejected"] as const;
/** Item 17: who has added a bank account (Stripe payouts ready) and who is stuck. */
const BANK_FILTERS = ["all", "needed", "added"] as const;
const EDITABLE_STATUSES = ["approved", "suspended", "needs_info", "pending", "rejected"] as const;

export default async function RunnersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; area?: string; q?: string; bank?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const status = STATUS_FILTERS.includes((sp.status ?? "all") as (typeof STATUS_FILTERS)[number]) ? sp.status ?? "all" : "all";
  const area = AREA_NAMES.includes(sp.area as (typeof AREA_NAMES)[number]) ? sp.area : undefined;
  const q = (sp.q ?? "").trim().toLowerCase();
  const bank = BANK_FILTERS.includes((sp.bank ?? "all") as (typeof BANK_FILTERS)[number]) ? sp.bank ?? "all" : "all";

  const supabase = createServiceClient();
  let query = supabase
    .from("runners")
    .select("*") // "*" so the page still loads before the item 17 columns reach the database
    .order("name");
  if (status !== "all") query = query.eq("status", status as (typeof EDITABLE_STATUSES)[number]);
  const { data: runners, error } = await query;

  const list = (runners ?? []).filter((r) => {
    // Area filter: the area of the Linen Concierge's home ZIP.
    const home = homeZipOf(r.home_address);
    if (area && (!home || areaForZip(home) !== area)) return false;
    if (q && !`${r.name} ${r.email} ${r.phone}`.toLowerCase().includes(q)) return false;
    if (bank === "needed" && r.stripe_ready) return false;
    if (bank === "added" && !r.stripe_ready) return false;
    return true;
  });

  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (area) params.set("area", area);
  if (q) params.set("q", q);
  if (bank !== "all") params.set("bank", bank);
  const returnTo = `/admin/concierges${params.toString() ? `?${params}` : ""}`;

  return (
    <div className="space-y-5">
      <h1 className="text-3xl text-navy">Linen Concierges</h1>

      <form className="card grid gap-3 sm:grid-cols-5 items-end" method="get">
        <label className="block">
          <span className="field-label">Status</span>
          <select name="status" className="field" defaultValue={status}>
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "All" : statusLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Home area</span>
          <select name="area" className="field" defaultValue={area ?? ""}>
            <option value="">All areas</option>
            {AREA_NAMES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Bank account</span>
          <select name="bank" className="field" defaultValue={bank}>
            <option value="all">All</option>
            <option value="needed">Bank account needed</option>
            <option value="added">Bank account added</option>
          </select>
        </label>
        <label className="block">
          <span className="field-label">Search</span>
          <input name="q" className="field" defaultValue={q} placeholder="Name, email or phone" />
        </label>
        <button className="btn btn-primary">Filter</button>
      </form>

      {error ? <p className="text-red-800">Could not load Linen Concierges: {error.message}</p> : null}
      {!list.length ? <div className="card text-muted">No Linen Concierges match.</div> : null}

      <ul className="space-y-4" data-testid="runners-list">
        {list.map((r) => {
          const homeZip = homeZipOf(r.home_address);
          const ins = (r.insurance ?? {}) as { expires_on?: string };
          const insExpired = ins.expires_on ? new Date(`${ins.expires_on}T23:59:59`) < new Date() : false;
          return (
            <li key={r.id} className="card space-y-4" data-testid={`runner-${r.email}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-navy text-lg">{r.name}</p>
                  <p className="text-sm text-muted">
                    {r.email} · {formatPhone(r.phone)}
                  </p>
                  <p className="text-xs text-muted mt-1" data-testid="runner-travel">
                    Home ZIP {homeZip ?? "unknown"}
                    {homeZip ? ` (${areaForZip(homeZip)})` : ""} · Travels up to {r.travel_miles} miles
                  </p>
                  <p className="text-xs mt-1 flex flex-wrap items-center gap-1">
                    <span
                      data-testid="bank-status"
                      className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${r.stripe_ready ? "bg-green-50 text-green-900 border-green-300" : "bg-red-50 text-red-900 border-red-300"}`}
                    >
                      {r.stripe_ready ? "Bank account added" : "Bank account needed"}
                    </span>
                    {!r.stripe_ready && r.status === "approved" && r.bank_reminders_sent ? (
                      <span className="text-muted">· {r.bank_reminders_sent} of 2 reminders sent</span>
                    ) : null}
                    <StripeStatus runner={r} />
                    {r.stripe_updated_at ? <span className="text-muted"> · Stripe checked {formatDateTime(r.stripe_updated_at)}</span> : null}
                    {insExpired ? <span className="text-red-800"> · Insurance expired {ins.expires_on}</span> : null}
                    {r.approved_at ? <span className="text-muted"> · Approved {formatDateTime(r.approved_at)}</span> : null}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={r.status} />
                  <Link href={`/admin/applications/${r.id}`} className="text-sm text-navy underline">
                    Application and documents
                  </Link>
                </div>
              </div>

              {r.stripe_account_id ? (
                <ActionForm action="runner-stripe-refresh" className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="runner_id" value={r.id} />
                  <SubmitButton className="btn btn-outline" pendingLabel="Checking...">
                    Refresh from Stripe
                  </SubmitButton>
                  <span className="text-xs text-muted">Stripe account {r.stripe_account_id}</span>
                </ActionForm>
              ) : r.status === "approved" ? (
                <p className="text-xs text-muted">This Linen Concierge has not started Stripe payout setup. They cannot accept orders until they finish it.</p>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                <ActionForm action="runner-status" className="space-y-2">
                  <input type="hidden" name="runner_id" value={r.id} />
                  <input type="hidden" name="return_to" value={returnTo} />
                  <label className="block">
                    <span className="field-label">Status</span>
                    <select name="status" className="field" defaultValue={r.status} aria-label={`Status for ${r.name}`}>
                      {EDITABLE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {statusLabel(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <input name="note" className="field" placeholder="Reason (optional, kept in history)" aria-label="Reason" />
                  <SubmitButton className="btn btn-outline" pendingLabel="Saving...">
                    Save status
                  </SubmitButton>
                </ActionForm>
                <ActionForm action="runner-travel" className="space-y-2">
                  <input type="hidden" name="runner_id" value={r.id} />
                  <input type="hidden" name="return_to" value={returnTo} />
                  <label className="block">
                    <span className="field-label">Travel distance from home</span>
                    <select name="travel_miles" className="field" defaultValue={String(r.travel_miles)} aria-label={`Travel distance for ${r.name}`}>
                      {TRAVEL_MILES_CHOICES.map((m) => (
                        <option key={m} value={m}>
                          {m} miles
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-muted">
                    Measured in a straight line from home ZIP {homeZip ?? "(unknown)"}. Farther pickups still show, labeled Outside your usual area.
                  </p>
                  <SubmitButton className="btn btn-outline" pendingLabel="Saving...">
                    Save distance
                  </SubmitButton>
                </ActionForm>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
