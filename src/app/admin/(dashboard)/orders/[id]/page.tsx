import { EXTRA_CHARGE_RETRIES, netPaid } from "@/lib/payments";
import { combineTransfers } from "@/lib/stripe-logic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate, formatDateTime, formatPhone, statusLabel, windowLabel } from "@/lib/format";
import { invoiceNumber } from "@/lib/order-notifications";
import { isRushLate } from "@/lib/rush";
import { formatCents, invoiceLineItems, orderRushPct } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";
import { homeZipOf, isWithin, milesBetweenZips } from "@/lib/distance";
import type { Database } from "@/lib/supabase/database.types";
import { ActionForm } from "@/components/action-form";

export const metadata = { title: "Order" };
export const dynamic = "force-dynamic";

type OrderStatus = Database["public"]["Enums"]["order_status"];
const STATUSES: OrderStatus[] = [
  // Not awaiting_payment: only a booking that has not been paid is in it, never a manual target.
  "pending", "pending_out_of_area", "waiting_for_runners", "accepted", "picked_up", "washing",
  "out_for_delivery", "delivered", "completed", "canceled", "no_show",
];

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 border-b border-cream-2 last:border-0 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium">{value === "" || value === null || value === undefined ? <span className="text-muted">None</span> : value}</span>
    </div>
  );
}

export default async function AdminOrderDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = createServiceClient();

  const { data: o } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  if (!o) notFound();

  const [{ data: events }, { data: invoice }, { data: runner }, { data: approvedRunners }, { data: transferParts }] = await Promise.all([
    supabase.from("order_events").select("*").eq("order_id", id).order("created_at", { ascending: true }),
    supabase.from("invoices").select("*").eq("order_id", id).maybeSingle(),
    o.runner_id ? supabase.from("runners").select("id, name, email, phone").eq("id", o.runner_id).maybeSingle() : Promise.resolve({ data: null }),
    // Only Linen Concierges who finished Stripe payout setup can take orders.
    supabase.from("runners").select("id, name, travel_miles, home_address").eq("status", "approved").eq("stripe_ready", true).order("name"),
    supabase.from("transfers").select("status, amount_cents, stripe_transfer_id, failure_reason, transferred_at, updated_at").eq("order_id", id).order("part"),
  ]);
  // An order's share can go out in parts (one per customer charge); shown as one line.
  const transfer = combineTransfers(transferParts);
  const { data: payments } = await supabase.from("payments").select("*").eq("order_id", id).order("created_at");
  const collected = netPaid(payments ?? []);
  // A tip: its own charge and its own transfer, 100% to the Linen Concierge, never platform income.
  const { data: tip } = await supabase.from("tips").select("*").eq("order_id", id).maybeSingle();
  const balanceDue = invoice?.status === "unpaid" && (payments ?? []).length ? Math.max(0, invoice.amount_cents - collected) : 0;

  const actorIds = Array.from(new Set((events ?? []).map((e) => e.actor_id).filter((v): v is string => Boolean(v))));
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, email, role").in("id", actorIds)
    : { data: [] as { id: string; email: string; role: string }[] };
  const actorLabel = new Map((actors ?? []).map((a) => [a.id, `${a.email} (${a.role})`]));

  const canAssign = ["pending", "pending_out_of_area", "waiting_for_runners", "accepted"].includes(o.status);
  const canCancel = !["canceled", "no_show", "completed"].includes(o.status);
  // Nearest first: miles from each Linen Concierge's home ZIP to the order's ZIP (unknown distances last).
  const sortedRunners = (approvedRunners ?? [])
    .map((r) => ({ ...r, miles: milesBetweenZips(homeZipOf(r.home_address), o.zip) }))
    .sort((a, b) => (a.miles ?? Number.POSITIVE_INFINITY) - (b.miles ?? Number.POSITIVE_INFINITY) || a.name.localeCompare(b.name));

  return (
    <div className="space-y-5">
      <Link href="/admin/orders" className="text-sm text-navy hover:underline">
        Back to orders
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl text-navy">Order {invoiceNumber(o.id)}</h1>
        <StatusBadge status={o.status} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card">
          <h2 className="text-lg text-navy mb-2">Customer and pickup</h2>
          <Row label="Name" value={o.name} />
          <Row label="Phone" value={formatPhone(o.phone)} />
          <Row label="Email" value={o.email ?? ""} />
          <Row label="Address" value={`${o.street}, ${o.city}, ${o.state} ${o.zip}`} />
          <Row label="Pickup" value={`${formatDate(o.pickup_date)}, ${windowLabel(o.window)}`} />
          <Row label="Rush service" value={o.rush ? `Yes (+${orderRushPct(o)} percent), due back by 8 PM on ${formatDate(o.pickup_date)}${isRushLate(o, new Date()) ? ". LATE: not delivered by 8 PM" : ""}` : "No"} />
          <Row label="Details" value={o.order_details ?? ""} />
          <Row label="Booked" value={formatDateTime(o.created_at)} />
          <Row label="Booked from" value={o.source} />
          <Row label="Source" value={o.channel} />
        </div>
        <div className="card">
          <h2 className="text-lg text-navy mb-2">Price</h2>
          <Row label="Bags" value={o.actual_bags ? `${o.actual_bags} picked up (estimated ${o.estimated_bags})` : `${o.estimated_bags} estimated`} />
          {o.total_cents > 0
            ? invoiceLineItems(o).map((l) => <Row key={l.label} label={l.label} value={formatCents(l.cents)} />)
            : null}
          <Row label="Total" value={formatCents(o.total_cents)} />
          <Row label="Platform share" value={formatCents(o.platform_fee_cents)} />
          <Row label="Linen Concierge share" value={formatCents(o.runner_payout_cents)} />
          <Row
            label="Invoice"
            value={
              invoice ? (
                <span>
                  <StatusBadge status={invoice.status} /> {formatCents(invoice.amount_cents)}
                  {invoice.paid_at ? ` paid ${formatDateTime(invoice.paid_at)} ${invoice.method === "stripe" ? "through Stripe" : "outside Stripe"}` : ""}
                  {invoice.status === "unpaid" && invoice.bank_payment_pending_since ? `, bank payment clearing since ${formatDateTime(invoice.bank_payment_pending_since)}` : ""}
                </span>
              ) : (
                "Not issued yet"
              )
            }
          />
          {balanceDue > 0 ? (
            <Row
              label="Unpaid balance"
              value={
                <span className="text-red-800" data-testid="admin-balance-due">
                  {formatCents(balanceDue)} due ({formatCents(collected)} collected so far). Card retries: {o.extra_charge_retries} of {EXTRA_CHARGE_RETRIES}
                  {o.extra_charge_last_attempt_at ? `, last try ${formatDateTime(o.extra_charge_last_attempt_at)}` : ""}. The customer cannot book again until it is paid.
                </span>
              }
            />
          ) : null}
          <Row
            label="Card payments"
            value={
              payments?.length ? (
                <ul className="space-y-1" data-testid="admin-payments">
                  {payments.map((p) => (
                    <li key={p.id}>
                      {formatCents(p.amount_cents)} {p.kind.replace("_", " ")}: {p.status}
                      {p.paid_at ? ` ${formatDateTime(p.paid_at)}` : ""}
                      {p.card_last4 ? `, card ending ${p.card_last4}` : ""}
                      {p.refunded_cents > 0 ? `, refunded ${formatCents(p.refunded_cents)}` : ""}
                      {p.failure_message ? <span className="block text-xs text-red-800">{p.failure_message}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                "None"
              )
            }
          />
          <Row
            label="Tip (100% to the Linen Concierge)"
            value={
              tip ? (
                <span data-testid="admin-tip">
                  {formatCents(tip.amount_cents)} {tip.status}
                  {tip.paid_at ? ` ${formatDateTime(tip.paid_at)}` : ""}
                  {tip.card_last4 ? `, card ending ${tip.card_last4}` : ""}
                  {tip.status === "succeeded" ? `. Transfer: ${tip.transfer_status === "transferred" ? `sent ${tip.stripe_transfer_id ?? ""}` : tip.transfer_status}` : ""}
                  <span className="block text-xs text-muted">Not platform income.</span>
                  {tip.failure_message && tip.status !== "succeeded" ? <span className="block text-xs text-red-800">{tip.failure_message}</span> : null}
                  {tip.transfer_failure && tip.transfer_status !== "transferred" ? <span className="block text-xs text-red-800">{tip.transfer_failure}</span> : null}
                  {tip.refunded_cents > 0 ? (
                    tip.transfer_status === "transferred" ? (
                      <span className="block mt-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-xs text-red-900" data-testid="admin-tip-refunded-after-sent">
                        {formatCents(tip.refunded_cents)} of the tip was refunded to the customer at Stripe after the tip was sent to the Linen Concierge. It was not
                        pulled back. Decide in the Stripe dashboard whether to reverse the tip transfer.
                      </span>
                    ) : (
                      <span className="block text-xs text-muted" data-testid="admin-tip-refunded">
                        {formatCents(tip.refunded_cents)} refunded to the customer at Stripe{tip.transfer_status === "canceled" ? ", so the tip was not sent" : ""}.
                      </span>
                    )
                  ) : null}
                  {tip.reversed_cents > 0 ? <span className="block text-xs text-red-800">{formatCents(tip.reversed_cents)} of the tip transfer was reversed at Stripe.</span> : null}
                  {tip.refund_flagged_at ? (
                    <span className="block mt-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-xs text-red-900" data-testid="admin-tip-refund-flag">
                      The order was refunded in full on {formatDateTime(tip.refund_flagged_at)} after this tip. The tip was not pulled back from the Linen Concierge. Decide in the Stripe
                      dashboard whether to reverse it.
                    </span>
                  ) : null}
                </span>
              ) : (
                "None"
              )
            }
          />
          <Row
            label="Linen Concierge payout"
            value={
              transfer ? (
                <span data-testid="order-transfer">
                  <StatusBadge status={transfer.status} />
                  {transfer.stripe_transfer_id ? ` ${transfer.stripe_transfer_id}` : ""}
                  {transfer.failure_reason && transfer.status !== "transferred" ? <span className="block text-xs text-red-800">{transfer.failure_reason}</span> : null}
                </span>
              ) : (
                "Not sent yet (after delivery and payment)"
              )
            }
          />
        </div>
        <div className="card">
          <h2 className="text-lg text-navy mb-2">Linen Concierge</h2>
          {runner ? (
            <>
              <Row label="Name" value={runner.name} />
              <Row label="Phone" value={formatPhone(runner.phone)} />
              <Row label="Email" value={runner.email} />
              <Row label="Accepted" value={formatDateTime(o.accepted_at)} />
              <Row label="Picked up" value={formatDateTime(o.picked_up_at)} />
              <Row label="Delivered" value={formatDateTime(o.delivered_at)} />
            </>
          ) : (
            <p className="text-sm text-muted">No Linen Concierge yet.</p>
          )}
          {o.canceled_at ? <p className="text-sm text-muted mt-2">Canceled {formatDateTime(o.canceled_at)}: {o.canceled_reason}</p> : null}
        </div>
        <div className="card">
          <h2 className="text-lg text-navy mb-2">History</h2>
          {events?.length ? (
            <ol className="text-sm space-y-2" data-testid="audit-trail">
              {events.map((e) => (
                <li key={e.id} className="border-l-2 border-gold pl-3">
                  <span className="text-muted">{formatDateTime(e.created_at)}</span>{" "}
                  {e.event_type === "status_change" ? (
                    <span>
                      {e.from_status ? statusLabel(e.from_status) : "New"} to <strong>{e.to_status ? statusLabel(e.to_status) : ""}</strong>
                    </span>
                  ) : (
                    <span className="font-medium">{e.event_type.replace(/_/g, " ")}</span>
                  )}
                  {e.note ? <span className="block text-muted">{e.note}</span> : null}
                  <span className="block text-xs text-muted">By {e.actor_id ? actorLabel.get(e.actor_id) ?? "a user" : "the system"}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No history yet.</p>
          )}
        </div>
      </div>

      <div className="card space-y-6">
        <h2 className="text-lg text-navy">Admin actions</h2>

        <ActionForm action="order-note" className="space-y-2">
          <input type="hidden" name="order_id" value={o.id} />
          <label className="block">
            <span className="field-label">Add a note</span>
            <textarea name="note" rows={2} className="field" placeholder="Visible to admins only" />
          </label>
          <SubmitButton className="btn btn-outline" pendingLabel="Saving...">
            Add note
          </SubmitButton>
        </ActionForm>

        {o.status === "delivered" || o.status === "completed" ? (
          <ActionForm action="order-resend-delivered" className="space-y-2">
            <input type="hidden" name="order_id" value={o.id} />
            <p className="text-sm text-muted">Sends the customer the &quot;your laundry is back&quot; email again, with its Add a tip button.</p>
            <SubmitButton className="btn btn-outline" pendingLabel="Sending...">
              Resend &quot;your laundry is back&quot; email
            </SubmitButton>
          </ActionForm>
        ) : null}

        {canAssign ? (
          <div className="grid gap-4 md:grid-cols-2">
            <ActionForm action="order-assign" className="space-y-2">
              <input type="hidden" name="order_id" value={o.id} />
              <label className="block">
                <span className="field-label">Assign to a Linen Concierge (only Linen Concierges set up with Stripe are listed)</span>
                <select name="runner_id" className="field" defaultValue="">
                  <option value="">Choose a Linen Concierge</option>
                  {sortedRunners.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.miles === null ? " (distance unknown)" : ` (${r.miles} mi${isWithin(r.miles, r.travel_miles) ? ", within their distance" : ""})`}
                    </option>
                  ))}
                </select>
              </label>
              <SubmitButton className="btn btn-outline" pendingLabel="Assigning...">
                Assign Linen Concierge
              </SubmitButton>
            </ActionForm>
            {o.status === "accepted" ? (
              <ActionForm action="order-unassign" className="space-y-2">
                <input type="hidden" name="order_id" value={o.id} />
                <p className="field-label">Remove the Linen Concierge</p>
                <p className="text-sm text-muted">The order goes back to the pending pool for any Linen Concierge to accept.</p>
                <SubmitButton className="btn btn-outline" pendingLabel="Removing...">
                  Remove Linen Concierge
                </SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        ) : null}

        <ActionForm action="order-status" className="space-y-2">
          <input type="hidden" name="order_id" value={o.id} />
          <label className="block">
            <span className="field-label">Correct the status (no email is sent to the customer, except the refund notice when it is set to canceled or no show)</span>
            <select name="status" className="field" defaultValue={o.status}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <input name="note" className="field" placeholder="Why (kept in history)" aria-label="Why" />
          <SubmitButton className="btn btn-outline" pendingLabel="Saving...">
            Save status
          </SubmitButton>
        </ActionForm>

        {canCancel ? (
          <ActionForm action="order-cancel" className="space-y-2">
            <input type="hidden" name="order_id" value={o.id} />
            <label className="block">
              <span className="field-label">Cancel this order (no fee is charged when an admin cancels)</span>
              <input name="reason" className="field" placeholder="Reason (kept in history)" />
            </label>
            <SubmitButton className="btn btn-danger" pendingLabel="Canceling...">
              Cancel order
            </SubmitButton>
          </ActionForm>
        ) : null}
      </div>
    </div>
  );
}
