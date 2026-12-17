import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { requireRunner } from "@/lib/auth/session";
import { formatDate, formatDateTime, formatPhone, statusLabel, windowLabel } from "@/lib/format";
import { RUNNER_NEXT_STEP } from "@/lib/orders";
import { formatCents, invoiceLineItems, MAX_SPECIALTY_COUNT, SPECIALTY_KINDS } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { runnerSharePct } from "@/lib/runner-pitch";
import { rushRunnerLine } from "@/lib/rush";
import { createServiceClient } from "@/lib/supabase/service";
import { PostForm } from "@/components/action-form";

export const metadata = { title: "Order" };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 border-b border-cream-2 last:border-0 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

export default async function RunnerOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const { runner } = await requireRunner();
  const { id } = await params;
  const { notice, error } = await searchParams;

  const service = createServiceClient();
  const { data: o } = await service.from("orders").select("*").eq("id", id).eq("runner_id", runner.id).maybeSingle();
  if (!o) notFound();
  const [{ data: events }, { data: invoice }, { data: transfer }] = await Promise.all([
    service.from("order_events").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    service.from("invoices").select("status").eq("order_id", id).maybeSingle(),
    service.from("transfers").select("status").eq("order_id", id).maybeSingle(),
  ]);

  const step = RUNNER_NEXT_STEP[o.status];
  const settings = step?.to === "picked_up" ? await getSettings() : null;
  const canAct = runner.status === "approved";
  const address = `${o.street}, ${o.city}, ${o.state} ${o.zip}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  const bags = o.actual_bags ?? o.estimated_bags;
  const earns = (o.status === "canceled" || o.status === "no_show") && o.late_cancel_fee_cents === 0 ? 0 : o.runner_payout_cents;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/runner/my-orders" className="text-sm text-navy hover:underline">
        Back to my orders
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl text-navy">{o.name}</h1>
        <span data-testid="order-status">
          <StatusBadge status={o.status} />
        </span>
        {o.rush ? (
          <span className="rounded-full bg-gold px-2 py-0.5 text-[0.65rem] font-semibold tracking-[0.12em] text-white" data-testid="rush-badge">
            RUSH
          </span>
        ) : null}
      </div>
      {o.rush && !["delivered", "completed", "canceled", "no_show"].includes(o.status) ? (
        <p className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm">
          <strong className="block text-navy" data-testid="rush-deadline">{rushRunnerLine(o.pickup_date, new Date())}</strong>
          Rush order: the customer paid 25 percent extra for same-day service. Please do it first.
        </p>
      ) : null}
      {notice ? (
        <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          {error}
        </div>
      ) : null}

      {step && canAct ? (
        <PostForm endpoint="/runner/act" action="advance" className="card space-y-3" testId="next-step">
          <input type="hidden" name="order_id" value={o.id} />
          <input type="hidden" name="to" value={step.to} />
          {step.to === "picked_up" ? (
            <label className="block">
              <span className="field-label">How many bags did you pick up?</span>
              <input
                className="field"
                type="number"
                name="actual_bags"
                min={1}
                max={30}
                step={1}
                inputMode="numeric"
                required
                defaultValue={o.estimated_bags}
              />
              <span className="mt-1 block text-xs text-muted">The customer is charged for this count.</span>
            </label>
          ) : null}
          {step.to === "picked_up" && settings ? (
            <fieldset className="space-y-2" data-testid="specialty-items">
              <legend className="field-label">Specialty items (leave 0 if none)</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {SPECIALTY_KINDS.map((k) => (
                  <label key={k.kind} className="block">
                    <span className="block text-sm">
                      {k.plural} <span className="text-muted">({formatCents(settings[k.settingKey])} each)</span>
                    </span>
                    <input
                      className="field"
                      type="number"
                      name={`specialty_${k.kind}`}
                      min={0}
                      max={MAX_SPECIALTY_COUNT}
                      step={1}
                      inputMode="numeric"
                      defaultValue={0}
                      aria-label={`Number of ${k.plural.toLowerCase()}`}
                    />
                  </label>
                ))}
              </div>
              <span className="block text-xs text-muted">Each item is added to the customer&apos;s total, and you get {runnerSharePct(settings)} percent of it.</span>
            </fieldset>
          ) : null}
          <SubmitButton className="btn btn-primary w-full" pendingLabel="Saving...">
            {step.label}
          </SubmitButton>
        </PostForm>
      ) : null}

      <div className="card">
        <h2 className="text-lg text-navy mb-2">Customer</h2>
        <Row label="Name">{o.name}</Row>
        <Row label="Phone">
          <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} className="text-navy underline">
            {formatPhone(o.phone)}
          </a>
        </Row>
        <Row label="Address">
          <a href={mapsUrl} target="_blank" rel="noreferrer" className="text-navy underline">
            {address}
          </a>
        </Row>
        <Row label="Pickup">
          {formatDate(o.pickup_date)}, {windowLabel(o.window)}
        </Row>
        {o.order_details ? (
          <div className="mt-3 rounded-lg bg-cream-2 px-3 py-2 text-sm">
            <p className="text-muted text-xs mb-1">Customer notes</p>
            <p className="whitespace-pre-wrap">{o.order_details}</p>
          </div>
        ) : null}
      </div>

      <div className="card">
        <h2 className="text-lg text-navy mb-2">Pay</h2>
        <Row label={o.actual_bags ? "Bags picked up" : "Estimated bags"}>{bags}</Row>
        {invoiceLineItems(o).map((l) => (
          <Row key={l.label} label={l.label}>
            {formatCents(l.cents)}
          </Row>
        ))}
        <Row label={o.actual_bags ? "Order total" : "Estimated order total"}>{formatCents(o.total_cents)}</Row>
        <Row label="You earn">
          <span data-testid="order-earns">{formatCents(earns)}</span>
        </Row>
        {invoice ? (
          <Row label="Customer payment">
            <span data-testid="order-customer-paid">{invoice.status === "paid" ? "Paid" : invoice.status === "waived" ? "Waived" : "Not paid yet"}</span>
          </Row>
        ) : null}
        {earns > 0 ? (
          <Row label="Your Stripe transfer">
            <span data-testid="order-transfer-status">
              {transfer?.status === "transferred" ? "Sent" : transfer ? "Waiting" : "After delivery, once the customer pays"}
            </span>
          </Row>
        ) : null}
      </div>

      {o.status === "accepted" && canAct ? (
        <div className="card space-y-4">
          <h2 className="text-lg text-navy">Something wrong?</h2>
          <PostForm endpoint="/runner/act" action="release" className="space-y-2">
            <input type="hidden" name="order_id" value={o.id} />
            <label className="block">
              <span className="field-label">Give this order back (optional reason)</span>
              <input className="field" name="reason" placeholder="For example: car trouble" />
            </label>
            <SubmitButton className="btn btn-outline" pendingLabel="Releasing...">
              Release order
            </SubmitButton>
            <p className="text-xs text-muted">It goes back to the Available list for another Runner. No fee.</p>
          </PostForm>
          <PostForm endpoint="/runner/act" action="no-show" className="space-y-2">
            <input type="hidden" name="order_id" value={o.id} />
            <label className="block">
              <span className="field-label">Customer not there or laundry not out (optional note)</span>
              <input className="field" name="note" placeholder="For example: knocked and called twice" />
            </label>
            <SubmitButton className="btn btn-danger" pendingLabel="Reporting...">
              Customer not there
            </SubmitButton>
            <p className="text-xs text-muted">The customer is charged the late cancel fee and you get your share.</p>
          </PostForm>
        </div>
      ) : null}

      <div className="card">
        <h2 className="text-lg text-navy mb-2">History</h2>
        {events?.length ? (
          <ul className="text-sm space-y-2">
            {events.map((e) => (
              <li key={e.id}>
                <span className="text-muted">{formatDateTime(e.created_at)}</span>{" "}
                {e.to_status ? statusLabel(e.to_status) : e.event_type.replace(/_/g, " ")}
                {e.note ? <span className="block text-muted">{e.note}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No history yet.</p>
        )}
      </div>
    </div>
  );
}
