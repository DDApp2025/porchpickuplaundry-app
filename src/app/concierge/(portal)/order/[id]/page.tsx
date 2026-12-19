import { combineTransfers } from "@/lib/stripe-logic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { getLocale } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { requireRunner } from "@/lib/auth/session";
import { formatDate, formatDateTime, formatPhone, statusLabel, windowLabel } from "@/lib/format";
import { RUNNER_NEXT_STEP } from "@/lib/orders";
import { formatCents, invoiceLineItems, MAX_SPECIALTY_COUNT, orderRunnerPct, SPECIALTY_KINDS, type SpecialtyKind } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { rushRunnerLine } from "@/lib/rush";
import { createServiceClient } from "@/lib/supabase/service";
import { PostForm } from "@/components/action-form";

export async function generateMetadata() {
  const t = translator(await getLocale(), "runner");
  return { title: t("metaOrder") };
}

/** Translation keys for each specialty item kind (visible label and the input's aria-label). */
const SPECIALTY_TEXT: Record<SpecialtyKind, { label: "specialtyComforter" | "specialtyDogBed" | "specialtyLargeBlanket"; aria: "ariaComforter" | "ariaDogBed" | "ariaLargeBlanket" }> = {
  comforter: { label: "specialtyComforter", aria: "ariaComforter" },
  dog_bed: { label: "specialtyDogBed", aria: "ariaDogBed" },
  large_blanket: { label: "specialtyLargeBlanket", aria: "ariaLargeBlanket" },
};

/** Translation key for each next-step button (labels in RUNNER_NEXT_STEP are English). */
/** History labels for events that are not status changes. */
const EVENT_LABEL: Record<string, "eventNote" | "eventIssue" | "eventBagCount"> = {
  note: "eventNote",
  issue_reported: "eventIssue",
  bag_count_adjusted: "eventBagCount",
};

/** The note claim_order writes on accept (the old wording is still on orders accepted before the rename). */
const ACCEPT_NOTES = new Set(["Accepted by Linen Concierge", "Accepted by Runner"]);

const STEP_TEXT: Record<string, "stepPickedUp" | "stepWashing" | "stepOutForDelivery" | "stepDelivered"> = {
  picked_up: "stepPickedUp",
  washing: "stepWashing",
  out_for_delivery: "stepOutForDelivery",
  delivered: "stepDelivered",
};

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
  const { userId, runner } = await requireRunner();
  const { id } = await params;
  const { notice, error } = await searchParams;
  const locale = await getLocale();
  const t = translator(locale, "runner");

  const service = createServiceClient();
  const { data: o } = await service.from("orders").select("*").eq("id", id).eq("runner_id", runner.id).maybeSingle();
  if (!o) notFound();
  const [{ data: events }, { data: invoice }, { data: transferParts }] = await Promise.all([
    service.from("order_events").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    service.from("invoices").select("status, amount_cents").eq("order_id", id).maybeSingle(),
    service.from("transfers").select("status, amount_cents, stripe_transfer_id, failure_reason, transferred_at, updated_at").eq("order_id", id).order("part"),
  ]);
  const transfer = combineTransfers(transferParts);
  // The extra charge at pickup was declined and the balance is still open.
  const { data: failedExtra } = await service.from("payments").select("amount_cents").eq("order_id", id).eq("kind", "pickup_extra").eq("status", "failed").order("created_at", { ascending: false }).limit(1);
  const declined = invoice?.status === "unpaid" && failedExtra?.length ? failedExtra[0].amount_cents : 0;
  // A tip from the customer: 100% theirs, its own line (never part of the order's pay).
  const { data: tip } = await service.from("tips").select("amount_cents, refunded_cents, transfer_status").eq("order_id", id).eq("runner_id", runner.id).eq("status", "succeeded").maybeSingle();

  const step = RUNNER_NEXT_STEP[o.status];
  const settings = step?.to === "picked_up" || declined ? await getSettings() : null;
  const canAct = runner.status === "approved";
  const address = `${o.street}, ${o.city}, ${o.state} ${o.zip}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  const bags = o.actual_bags ?? o.estimated_bags;
  const earns = (o.status === "canceled" || o.status === "no_show") && o.late_cancel_fee_cents === 0 ? 0 : o.runner_payout_cents;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/concierge/my-orders" className="text-sm text-navy hover:underline">
        {t("backToMyOrders")}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl text-navy">{o.name}</h1>
        <span data-testid="order-status">
          <StatusBadge status={o.status} />
        </span>
        {o.rush ? (
          <span className="rounded-full bg-gold px-2 py-0.5 text-[0.65rem] font-semibold tracking-[0.12em] text-white" data-testid="rush-badge">
            {t("rushBadge")}
          </span>
        ) : null}
      </div>
      {o.rush && !["delivered", "completed", "canceled", "no_show"].includes(o.status) ? (
        <p className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm">
          <strong className="block text-navy" data-testid="rush-deadline">{rushRunnerLine(o.pickup_date, new Date(), locale)}</strong>
          {t("rushOrderNote")}
        </p>
      ) : null}
      {declined ? (
        <div className="rounded-lg border-2 border-red-400 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert" data-testid="charge-declined">
          {t("chargeFailed", { amount: formatCents(declined), pct: settings ? orderRunnerPct(o, settings) : 100 - (o.platform_fee_pct ?? 10) })}
        </div>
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
        <PostForm endpoint="/concierge/act" action="advance" className="card space-y-3" testId="next-step">
          <input type="hidden" name="order_id" value={o.id} />
          <input type="hidden" name="to" value={step.to} />
          {step.to === "picked_up" ? (
            <label className="block">
              <span className="field-label">{t("bagsQuestion")}</span>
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
              <span className="mt-1 block text-xs text-muted">{t("bagsCharged")}</span>
              <span className="mt-1 block text-xs text-muted" data-testid="bag-definition">
                {translator(await getLocale(), "common")("bagDefConcierge")}
              </span>
            </label>
          ) : null}
          {step.to === "picked_up" && settings ? (
            <fieldset className="space-y-2" data-testid="specialty-items">
              <legend className="field-label">{t("specialtyLegend")}</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {SPECIALTY_KINDS.map((k) => (
                  <label key={k.kind} className="block">
                    <span className="block text-sm">
                      {t(SPECIALTY_TEXT[k.kind].label)} <span className="text-muted">{t("eachPrice", { price: formatCents(settings[k.settingKey]) })}</span>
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
                      aria-label={t(SPECIALTY_TEXT[k.kind].aria)}
                    />
                  </label>
                ))}
              </div>
              <span className="block text-xs text-muted">{t("specialtyShare", { pct: orderRunnerPct(o, settings) })}</span>
            </fieldset>
          ) : null}
          <SubmitButton className="btn btn-primary w-full" pendingLabel={t("saving")}>
            {STEP_TEXT[step.to] ? t(STEP_TEXT[step.to]) : step.label}
          </SubmitButton>
        </PostForm>
      ) : null}

      <div className="card">
        <h2 className="text-lg text-navy mb-2">{t("customerTitle")}</h2>
        <Row label={t("rowName")}>{o.name}</Row>
        <Row label={t("rowPhone")}>
          <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} className="text-navy underline">
            {formatPhone(o.phone)}
          </a>
        </Row>
        <Row label={t("rowAddress")}>
          <a href={mapsUrl} target="_blank" rel="noreferrer" className="text-navy underline">
            {address}
          </a>
        </Row>
        <Row label={t("rowPickup")}>
          {formatDate(o.pickup_date, locale)}, {windowLabel(o.window, locale)}
        </Row>
        {o.order_details ? (
          <div className="mt-3 rounded-lg bg-cream-2 px-3 py-2 text-sm">
            <p className="text-muted text-xs mb-1">{t("customerNotes")}</p>
            <p className="whitespace-pre-wrap">{o.order_details}</p>
          </div>
        ) : null}
      </div>

      <div className="card">
        <h2 className="text-lg text-navy mb-2">{t("payTitle")}</h2>
        <Row label={o.actual_bags ? t("bagsPickedUp") : t("estimatedBags")}>{bags}</Row>
        {invoiceLineItems(o, locale).map((l) => (
          <Row key={l.label} label={l.label}>
            {formatCents(l.cents)}
          </Row>
        ))}
        <Row label={o.actual_bags ? t("orderTotal") : t("estimatedOrderTotal")}>{formatCents(o.total_cents)}</Row>
        <Row label={t("youEarn")}>
          <span data-testid="order-earns">{formatCents(earns)}</span>
        </Row>
        {invoice ? (
          <Row label={t("customerPayment")}>
            <span data-testid="order-customer-paid">{invoice.status === "paid" || invoice.status === "waived" ? statusLabel(invoice.status, locale) : t("notPaidYet")}</span>
          </Row>
        ) : null}
        {earns > 0 ? (
          <Row label={t("yourTransfer")}>
            <span data-testid="order-transfer-status">
              {transfer?.status === "transferred"
                ? transfer.amount_cents < o.runner_payout_cents
                  ? t("transferPartSent", { sent: formatCents(transfer.amount_cents), rest: formatCents(o.runner_payout_cents - transfer.amount_cents) })
                  : t("transferSent")
                : transfer
                  ? t("transferPending")
                  : t("transferAfterDelivery")}
            </span>
          </Row>
        ) : null}
        {tip ? (
          <Row label={t("tipLine")}>
            <span data-testid="order-tip">
              {formatCents(tip.amount_cents - tip.refunded_cents)},{" "}
              {tip.transfer_status === "transferred"
                ? t("tipTransferSent")
                : tip.transfer_status === "canceled"
                  ? t("tipRefundedToCustomer")
                  : tip.transfer_status === "processing"
                    ? t("tipTransferSending")
                    : t("tipTransferWaiting")}
            </span>
          </Row>
        ) : null}
      </div>

      {o.status === "accepted" && canAct ? (
        <div className="card space-y-4">
          <h2 className="text-lg text-navy">{t("somethingWrong")}</h2>
          <PostForm endpoint="/concierge/act" action="release" className="space-y-2">
            <input type="hidden" name="order_id" value={o.id} />
            <label className="block">
              <span className="field-label">{t("releaseLabel")}</span>
              <input className="field" name="reason" placeholder={t("releasePlaceholder")} />
            </label>
            <SubmitButton className="btn btn-outline" pendingLabel={t("releasing")}>
              {t("releaseOrder")}
            </SubmitButton>
            <p className="text-xs text-muted">{t("releaseHint")}</p>
          </PostForm>
          <PostForm endpoint="/concierge/act" action="no-show" className="space-y-2">
            <input type="hidden" name="order_id" value={o.id} />
            <label className="block">
              <span className="field-label">{t("noShowLabel")}</span>
              <input className="field" name="note" placeholder={t("noShowPlaceholder")} />
            </label>
            <SubmitButton className="btn btn-danger" pendingLabel={t("reporting")}>
              {t("customerNotThere")}
            </SubmitButton>
            <p className="text-xs text-muted">{t("noShowHint")}</p>
          </PostForm>
        </div>
      ) : null}

      <div className="card">
        <h2 className="text-lg text-navy mb-2">{t("historyTitle")}</h2>
        {events?.length ? (
          <ul className="text-sm space-y-2">
            {events.map((e) => (
              <li key={e.id}>
                <span className="text-muted">{formatDateTime(e.created_at, locale)}</span>{" "}
                {e.to_status ? statusLabel(e.to_status, locale) : t(EVENT_LABEL[e.event_type] ?? "eventNote")}
                {/* Only the Linen Concierge's own notes: system and admin notes are internal (payment ids, Stripe wording).
                    The note the accept function writes is their own event too, but it only repeats "Accepted". */}
                {e.note && e.actor_id === userId && !ACCEPT_NOTES.has(e.note) ? <span className="block text-muted">{e.note}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("noHistory")}</p>
        )}
      </div>
    </div>
  );
}
