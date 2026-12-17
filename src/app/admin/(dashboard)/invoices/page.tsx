import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { formatDateTime, formatPhone } from "@/lib/format";
import { invoiceNumber } from "@/lib/order-notifications";
import { ageBucket, daysBetween, type AgeBucket } from "@/lib/payouts";
import { formatCents } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";
import { ActionForm } from "@/components/action-form";

export const metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "unpaid", label: "Unpaid" },
  { key: "paid", label: "Paid" },
  { key: "waived", label: "Waived" },
] as const;
const BUCKETS: { key: AgeBucket; label: string }[] = [
  { key: "0-7", label: "0 to 7 days" },
  { key: "8-14", label: "8 to 14 days" },
  { key: "15-30", label: "15 to 30 days" },
  { key: "30+", label: "Over 30 days" },
];

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.filter)?.key ?? "unpaid";

  const supabase = createServiceClient();
  const { data: invoices, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("status", filter)
    .order(filter === "unpaid" ? "created_at" : "updated_at", { ascending: filter === "unpaid" })
    .limit(300);
  const orderIds = (invoices ?? []).map((i) => i.order_id);
  const { data: orders } = orderIds.length
    ? await supabase.from("orders").select("id, name, email, phone, status").in("id", orderIds)
    : { data: [] as { id: string; name: string; email: string | null; phone: string; status: string }[] };
  const orderById = new Map((orders ?? []).map((o) => [o.id, o]));

  const now = new Date();
  const rows = (invoices ?? []).map((i) => {
    const days = daysBetween(new Date(i.created_at), now);
    return { ...i, days, bucket: ageBucket(days), order: orderById.get(i.order_id) };
  });
  const totals = new Map<AgeBucket, { count: number; cents: number }>();
  for (const r of rows) {
    const t = totals.get(r.bucket) ?? { count: 0, cents: 0 };
    totals.set(r.bucket, { count: t.count + 1, cents: t.cents + r.amount_cents });
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl text-navy">Customer invoices</h1>
      <p className="text-sm text-muted">
        Invoices are created when the Linen Concierge confirms the bag count at pickup (or for a late cancel or no show fee). Customers pay by card or US bank
        account (ACH) through Stripe from the link in their email or on their order page, and the invoice is marked paid automatically (a bank payment takes a few business days to clear).
      </p>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/invoices?filter=${f.key}`}
            className={`rounded-full border px-3 py-1 text-sm ${f.key === filter ? "bg-navy text-cream border-navy" : "border-stone bg-white text-navy"}`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {error ? <p className="text-red-800">Could not load invoices: {error.message}</p> : null}

      {filter === "unpaid" ? (
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          {BUCKETS.map((b) => (
            <div key={b.key} className="card">
              <p className="text-xs uppercase tracking-[0.12em] text-muted">{b.label}</p>
              <p className="font-display text-2xl text-navy">{formatCents(totals.get(b.key)?.cents ?? 0)}</p>
              <p className="text-xs text-muted">{totals.get(b.key)?.count ?? 0} invoices</p>
            </div>
          ))}
        </div>
      ) : null}

      {!rows.length ? <div className="card text-muted">No {filter} invoices.</div> : null}

      {(filter === "unpaid" ? BUCKETS.map((b) => b.key) : [null]).map((bucket) => {
        const list = bucket ? rows.filter((r) => r.bucket === bucket) : rows;
        if (!list.length) return null;
        return (
          <section key={bucket ?? "all"} className="space-y-3">
            {bucket ? <h2 className="text-lg text-navy">{BUCKETS.find((b) => b.key === bucket)?.label}</h2> : null}
            <ul className="space-y-3" data-testid={`invoices-${bucket ?? filter}`}>
              {list.map((i) => (
                <li key={i.id} className="card space-y-3" data-testid={`invoice-${i.order_id}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <Link href={`/admin/orders/${i.order_id}`} className="font-medium text-navy underline">
                        {invoiceNumber(i.order_id)}
                      </Link>
                      <p className="text-sm">{i.order?.name ?? "Unknown customer"}</p>
                      <p className="text-xs text-muted">
                        {i.order?.email ?? "No email"} · {formatPhone(i.order?.phone)}
                      </p>
                      <p className="text-xs text-muted mt-1">
                        Issued {formatDateTime(i.created_at)} ({i.days} day{i.days === 1 ? "" : "s"} ago)
                        {i.last_reminder_at ? ` · Last reminder ${formatDateTime(i.last_reminder_at)}` : ""}
                        {i.paid_at
                          ? ` · Paid ${formatDateTime(i.paid_at)} ${i.method === "stripe" ? "through Stripe" : "outside Stripe"}${i.reference ? `, ref ${i.reference}` : ""}`
                          : ""}
                        {i.status === "waived" && i.reference ? ` · ${i.reference}` : ""}
                        {i.status === "unpaid" && i.bank_payment_pending_since ? ` · Bank payment clearing since ${formatDateTime(i.bank_payment_pending_since)}` : ""}
                        {i.status === "unpaid" && !i.bank_payment_pending_since && i.bank_payment_failed_at ? ` · Bank payment failed ${formatDateTime(i.bank_payment_failed_at)}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-display text-xl text-navy">{formatCents(i.amount_cents)}</span>
                      <StatusBadge status={i.status} />
                    </div>
                  </div>
                  {i.status === "unpaid" ? (
                    <div className="grid gap-3 md:grid-cols-[1fr_auto_auto] items-end border-t border-cream-2 pt-3">
                      <ActionForm action="invoice-paid" className="grid gap-2 sm:grid-cols-[1fr_auto] items-end">
                        <input type="hidden" name="invoice_id" value={i.id} />
                        <input type="hidden" name="filter" value={filter} />
                        <label className="block">
                          <span className="field-label">Paid outside Stripe? How (for example: cash, check 1042)</span>
                          <input name="reference" className="field" required />
                        </label>
                        <SubmitButton className="btn btn-outline" pendingLabel="Saving...">
                          Mark paid outside Stripe
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action="invoice-reminder">
                        <input type="hidden" name="invoice_id" value={i.id} />
                        <input type="hidden" name="filter" value={filter} />
                        <SubmitButton className="btn btn-outline" pendingLabel="Sending..." disabled={!i.order?.email || Boolean(i.bank_payment_pending_since)}>
                          Send reminder
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action="invoice-waive" className="flex gap-2 items-end">
                        <input type="hidden" name="invoice_id" value={i.id} />
                        <input type="hidden" name="filter" value={filter} />
                        <input name="reason" className="field" placeholder="Why waive" aria-label="Why waive" />
                        <SubmitButton className="btn btn-outline" pendingLabel="Saving...">
                          Waive
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
