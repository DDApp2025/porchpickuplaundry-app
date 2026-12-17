import { notFound } from "next/navigation";
import { BrandShell } from "@/components/brand-shell";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { LINK_TTL_MINUTES } from "@/lib/auth/links";
import { formatDate, formatDateTime, windowLabel } from "@/lib/format";
import { firstNameOf, invoiceLines, invoiceNumber } from "@/lib/order-notifications";
import { estimatedReturn } from "@/lib/estimated-return";
import { cancelQuote, orderNumber, type OrderRow } from "@/lib/orders";
import { formatCents } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cancelMyOrder } from "./actions";
import { RequestLinkForm } from "./request-link-form";

export const metadata = { title: "Your order" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STEPS: { status: OrderRow["status"]; label: string }[] = [
  { status: "pending", label: "Request received" },
  { status: "accepted", label: "Runner assigned" },
  { status: "picked_up", label: "Picked up" },
  { status: "washing", label: "Washing and folding" },
  { status: "out_for_delivery", label: "Out for delivery" },
  { status: "delivered", label: "Delivered" },
];
const STEP_INDEX: Record<string, number> = {
  pending: 0,
  pending_out_of_area: 0,
  waiting_for_runners: 0,
  accepted: 1,
  picked_up: 2,
  washing: 3,
  out_for_delivery: 4,
  delivered: 5,
  completed: 5,
};

function maskEmail(email: string | null) {
  if (!email) return null;
  const [user, domain] = email.split("@");
  if (!domain) return null;
  return `${user.slice(0, 1)}${"*".repeat(Math.max(2, user.length - 1))}@${domain}`;
}

function stateMessage(order: OrderRow) {
  switch (order.status) {
    case "waiting_for_runners":
      return "We are onboarding Runners in your area. We will confirm your pickup by email.";
    case "pending_out_of_area":
      return "Your address may be outside our current service area. We will contact you about this pickup.";
    case "pending":
      return "We are matching your pickup with a local Runner.";
    default:
      return null;
  }
}

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; notice?: string; error?: string; paid?: string }>;
}) {
  const { id } = await params;
  const { new: isNew, notice, error, paid } = await searchParams;
  if (!UUID.test(id)) notFound();

  const service = createServiceClient();
  const { data: order } = await service.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isOwner = Boolean(user?.email && order.email && user.email.toLowerCase() === order.email.toLowerCase());
  const { data: isAdmin } = user ? await supabase.rpc("is_admin") : { data: false };
  const canView = isOwner || Boolean(isAdmin);

  if (!canView) {
    return (
      <BrandShell>
        <div className="mx-auto max-w-xl card mt-6" data-testid="order-public">
          <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">Order {orderNumber(order.id)}</p>
          <h1 className="text-3xl text-navy mb-3">{isNew ? "Thanks, we got your request." : "Your pickup"}</h1>
          <p className="text-muted mb-5">
            For your privacy, order details are shown only after you open a sign-in link sent to the email on this order.
          </p>
          <RequestLinkForm orderId={order.id} maskedEmail={maskEmail(order.email)} ttlMinutes={LINK_TTL_MINUTES.customer} />
        </div>
      </BrandShell>
    );
  }

  const settings = await getSettings();
  const [{ data: invoice }, { data: runner }] = await Promise.all([
    service.from("invoices").select("*").eq("order_id", order.id).maybeSingle(),
    order.runner_id ? service.from("runners").select("name").eq("id", order.runner_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const quote = cancelQuote(order, settings);
  const stepIndex = STEP_INDEX[order.status];
  const ended = order.status === "canceled" || order.status === "no_show";
  const ret = estimatedReturn(order);
  const message = stateMessage(order);
  const bags = order.actual_bags ?? order.estimated_bags;

  return (
    <BrandShell>
      <div className="mx-auto max-w-2xl space-y-5" data-testid="order-private">
        <div>
          <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">Order {orderNumber(order.id)}</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl text-navy">Hi {firstNameOf(order.name)}</h1>
            <StatusBadge status={order.status} />
          </div>
        </div>

        {notice === "canceled" ? (
          <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
            Your order is canceled.
          </div>
        ) : null}
        {error ? (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
            {error}
          </div>
        ) : null}
        {paid && invoice ? (
          <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status" data-testid="payment-notice">
            {invoice.status === "paid"
              ? "Thank you, your payment went through."
              : invoice.bank_payment_pending_since
                ? "Thank you. Your bank payment is on its way; bank payments take a few business days to clear."
                : "Thank you. We are confirming your payment with Stripe; reload this page in a minute."}
          </div>
        ) : null}
        {message ? <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm">{message}</div> : null}

        {!ended && stepIndex !== undefined ? (
          <ol className="card space-y-3" aria-label="Order progress">
            {STEPS.map((s, i) => (
              <li key={s.status} className="flex items-center gap-3">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    i <= stepIndex ? "bg-navy text-cream" : "border border-stone text-muted"
                  }`}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className={i <= stepIndex ? "text-navy font-medium" : "text-muted"}>
                  {s.label}
                  {i === 1 && runner ? `: ${firstNameOf(runner.name)}` : ""}
                </span>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="card text-sm space-y-2">
          <div className="flex justify-between gap-4">
            <span className="text-muted">Pickup</span>
            <span className="text-right">
              {formatDate(order.pickup_date)}, {windowLabel(order.window)}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted">Address</span>
            <span className="text-right">
              {order.street}, {order.city} {order.zip}
            </span>
          </div>
          {runner ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">Your Runner</span>
              <span>{firstNameOf(runner.name)}</span>
            </div>
          ) : null}
          {ret ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">Estimated return</span>
              <span data-testid="estimated-return">{ret}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <span className="text-muted">{order.actual_bags ? "Bags" : "Estimated bags"}</span>
            <span>{bags}</span>
          </div>
          {order.rush ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted">Rush service</span>
              <span data-testid="order-rush">Yes (+25 percent)</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <span className="text-muted">{order.actual_bags || ended ? "Total" : "Estimated total"}</span>
            <span className="font-medium">{formatCents(order.total_cents)}</span>
          </div>
        </div>

        {invoice ? (
          <div className="card" data-testid="invoice">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-xl text-navy">Invoice {invoiceNumber(order.id)}</h2>
              <StatusBadge status={invoice.status} />
            </div>
            <ul className="text-sm space-y-1 mb-3">
              {invoiceLines(order).map((l) => (
                <li key={l.label} className="flex justify-between gap-4">
                  <span>{l.label}</span>
                  <span>{l.amount}</span>
                </li>
              ))}
              <li className="flex justify-between gap-4 border-t border-stone pt-2 font-semibold">
                <span>Total</span>
                <span>{formatCents(invoice.amount_cents)}</span>
              </li>
            </ul>
            {invoice.status === "unpaid" && invoice.bank_payment_pending_since ? (
              <p className="rounded-lg bg-cream-2 px-4 py-3 text-sm" data-testid="bank-payment-processing">
                Your bank payment started {formatDateTime(invoice.bank_payment_pending_since)} and is on its way. Bank payments take a few business
                days to clear. We email you if it does not go through.
              </p>
            ) : invoice.status === "unpaid" ? (
              <div className="rounded-lg bg-gold-light border-l-4 border-gold px-4 py-3 text-sm space-y-2">
                {invoice.bank_payment_failed_at ? (
                  <p className="text-red-900" data-testid="bank-payment-failed">
                    Your bank payment did not go through, so nothing was taken from your account. Please pay again.
                  </p>
                ) : null}
                <p>Pay securely by card or US bank account. Payments are processed by Stripe. Please pay Porch Pickup Laundry here, not your Runner.</p>
                {/* Plain link to a route that opens Stripe Checkout (not a server action). */}
                <a className="btn btn-gold" href={`/order/${order.id}/pay`} data-testid="pay-button">
                  Pay {formatCents(invoice.amount_cents)}
                </a>
              </div>
            ) : invoice.status === "paid" ? (
              <p className="text-sm text-green-900" data-testid="invoice-paid">
                Paid {formatDateTime(invoice.paid_at)}. Thank you.
              </p>
            ) : null}
          </div>
        ) : null}

        {isOwner && quote.allowed ? (
          <form action={cancelMyOrder} className="card space-y-3">
            <input type="hidden" name="order_id" value={order.id} />
            <h2 className="text-lg text-navy">Cancel this pickup</h2>
            <p className="text-sm text-muted">
              {quote.feeCents > 0
                ? `A Runner has already accepted this pickup, so canceling now has a ${formatCents(quote.feeCents)} late cancel fee, paid by card or bank account through Stripe.`
                : "You can cancel for free until a Runner accepts your pickup."}
            </p>
            <label className="block">
              <span className="field-label">Reason (optional)</span>
              <input name="reason" className="field" maxLength={300} />
            </label>
            <SubmitButton className="btn btn-outline" pendingLabel="Canceling...">
              {quote.feeCents > 0 ? `Cancel and pay ${formatCents(quote.feeCents)} fee` : "Cancel pickup"}
            </SubmitButton>
          </form>
        ) : null}
      </div>
    </BrandShell>
  );
}
