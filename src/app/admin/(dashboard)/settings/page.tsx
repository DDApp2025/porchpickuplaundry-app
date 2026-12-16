import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { groupZipsByArea, AREA_NAMES } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { saveSettingsAction } from "./actions";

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

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const s = await getSettings();
  const groups = groupZipsByArea(s.service_area_zips);

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-3xl text-navy">Settings</h1>
      {sp.notice ? <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">{sp.notice}</div> : null}
      {sp.error ? <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">{sp.error}</div> : null}

      <form action={saveSettingsAction} className="space-y-5">
        <fieldset className="card space-y-4">
          <legend className="sr-only">Pricing</legend>
          <h2 className="text-xl text-navy">Pricing and fees</h2>
          <p className="text-sm text-muted">Changes apply to new bookings. Orders already booked keep their price per bag.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price per bag" name="per_bag" prefix="$" defaultValue={dollars(s.per_bag_cents)} />
            <Field label="Platform fee percent" name="platform_fee_pct" defaultValue={String(s.platform_fee_pct)} hint="The Runner keeps the rest of each order." />
            <Field label="Minimum bags" name="min_bags" defaultValue={String(s.min_bags)} />
            <Field label="Under minimum delivery fee" name="under_minimum_fee" prefix="$" defaultValue={dollars(s.under_minimum_fee_cents)} />
            <Field label="Late cancel fee" name="late_cancel_fee" prefix="$" defaultValue={dollars(s.late_cancel_fee_cents)} />
            <Field label="Runner share of the late cancel fee" name="late_cancel_runner" prefix="$" defaultValue={dollars(s.late_cancel_runner_cents)} />
          </div>
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">Launch</legend>
          <h2 className="text-xl text-navy">Launch</h2>
          <Field
            label="Runners needed to launch"
            name="launch_runner_threshold"
            defaultValue={String(s.launch_runner_threshold)}
            hint={`Launch status right now: ${s.launch_ready ? "launched" : "not launched"}. Until then, new bookings wait as Waiting for Runners.`}
          />
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">Payment instructions</legend>
          <h2 className="text-xl text-navy">Where customers pay</h2>
          <p className="text-sm text-muted">Shown on every invoice and payment reminder email.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">Zelle email or phone</span>
              <input name="payment_zelle" className="field" defaultValue={s.payment_zelle} />
            </label>
            <label className="block">
              <span className="field-label">Venmo username</span>
              <input name="payment_venmo" className="field" defaultValue={s.payment_venmo} />
            </label>
          </div>
        </fieldset>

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
      </form>
    </div>
  );
}
