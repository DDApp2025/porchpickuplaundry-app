import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { groupZipsByArea, AREA_NAMES } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { isStripeMock } from "@/lib/stripe";
import { ActionForm } from "@/components/action-form";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const dollars = (cents: number) => (cents / 100).toFixed(2);

function Field({ label, name, defaultValue, hint, prefix }: { label: string; name: string; defaultValue: string; hint?: string; prefix?: string }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <div className="flex items-center gap-2">
        {prefix ? <span className="text-muted">{prefix}</span> : null}
        <input name={name} className="field" defaultValue={defaultValue} inputMode="decimal" />
      </div>
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export default async function SettingsPage() {
  await requireAdmin();
  const s = await getSettings();
  const groups = groupZipsByArea(s.service_area_zips);
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const stripeMode = isStripeMock()
    ? "test fake (STRIPE_MOCK)"
    : key.startsWith("sk_live_")
      ? "live"
      : key.startsWith("sk_test_") || key.startsWith("rk_test_")
        ? "test"
        : key
          ? "configured"
          : "not configured";

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-3xl text-navy">Settings</h1>

      <ActionForm action="settings-save" className="space-y-5">
        <fieldset className="card space-y-4">
          <legend className="sr-only">Pricing</legend>
          <h2 className="text-xl text-navy">Pricing and fees</h2>
          <p className="text-sm text-muted">
            Changes apply to new bookings. Orders already booked keep their price per bag, Rush percent and platform fee percent.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price per bag" name="per_bag" prefix="$" defaultValue={dollars(s.per_bag_cents)} />
            <Field
              label="Platform fee percent"
              name="platform_fee_pct"
              defaultValue={String(s.platform_fee_pct)}
              hint={`The Linen Concierge keeps the rest of each order (now ${100 - s.platform_fee_pct} percent). Default 10.`}
            />
            <Field
              label="Rush extra percent"
              name="rush_pct"
              defaultValue={String(s.rush_pct)}
              hint="Rush adds this percent of the order. 100 means Rush is double the regular price (the default)."
            />
            <Field label="Minimum bags" name="min_bags" defaultValue={String(s.min_bags)} />
            <Field label="Late cancel fee" name="late_cancel_fee" prefix="$" defaultValue={dollars(s.late_cancel_fee_cents)} />
            <Field label="Linen Concierge share of the late cancel fee" name="late_cancel_runner" prefix="$" defaultValue={dollars(s.late_cancel_runner_cents)} />
          </div>
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">Specialty items</legend>
          <h2 className="text-xl text-navy">Specialty item prices</h2>
          <p className="text-sm text-muted">
            Linen Concierges add these at pickup with a count for each. Each item is added to the order total and split like the rest of the order. Changes
            apply to pickups from now on; orders already picked up keep their prices.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Comforter" name="comforter" prefix="$" defaultValue={dollars(s.comforter_cents)} />
            <Field label="Dog bed" name="dog_bed" prefix="$" defaultValue={dollars(s.dog_bed_cents)} />
            <Field label="Large blanket" name="large_blanket" prefix="$" defaultValue={dollars(s.large_blanket_cents)} />
          </div>
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">Launch</legend>
          <h2 className="text-xl text-navy">Launch</h2>
          <Field
            label="Linen Concierges needed to launch"
            name="launch_runner_threshold"
            defaultValue={String(s.launch_runner_threshold)}
            hint={`Launch status right now: ${s.launch_ready ? "launched" : "not launched"}. Until then, the booking form shows the waitlist and takes no payment; when enough are ready it opens and everyone on the waitlist is emailed once.`}
          />
        </fieldset>

        <div className="card space-y-2">
          <h2 className="text-xl text-navy">Payments</h2>
          <p className="text-sm text-muted">
            Customers pay by card through Stripe Checkout, and Linen Concierges are paid through Stripe Connect. Stripe keys are set as environment
            variables on the server (see DEPLOYMENT.md), not here. Stripe mode on this server:{" "}
            <strong data-testid="stripe-mode">{stripeMode}</strong>.
          </p>
        </div>

        <fieldset className="card space-y-4">
          <legend className="sr-only">Service area</legend>
          <h2 className="text-xl text-navy">Service area ZIP codes</h2>
          <p className="text-sm text-muted">
            {s.service_area_zips.length} ZIP codes:{" "}
            {AREA_NAMES.map((a) => `${a} ${groups[a].length}`).join(", ")}. Bookings from other ZIP codes are held as Outside service area.
          </p>
          <label className="block">
            <span className="field-label">ZIP codes (separate with commas, spaces or new lines)</span>
            <textarea name="service_area_zips" rows={6} className="field font-mono text-sm" defaultValue={s.service_area_zips.join(", ")} />
          </label>
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">Admins</legend>
          <h2 className="text-xl text-navy">Admin emails</h2>
          <p className="text-sm text-muted">These people can sign in to this dashboard. You cannot remove yourself.</p>
          <label className="block">
            <span className="field-label">Admin emails (one per line)</span>
            <textarea name="admin_emails" rows={4} className="field font-mono text-sm" defaultValue={s.admin_emails.join("\n")} />
          </label>
        </fieldset>

        <SubmitButton className="btn btn-gold" pendingLabel="Saving...">
          Save settings
        </SubmitButton>
      </ActionForm>
    </div>
  );
}
