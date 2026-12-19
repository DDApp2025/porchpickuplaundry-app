import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminLaunchStatusProps = {
  /** true: enough Linen Concierges are ready, paid booking is open. false: back to the waitlist. */
  open: boolean;
  readyCount: number;
  threshold: number;
  /** Opening only: how many people on the waitlist were emailed that pickups have started. */
  waitlistEmailed: number | null;
  adminUrl: string;
};

/** Paid booking opened (enough Linen Concierges ready with live payouts) or went back to the waitlist. */
export default function AdminLaunchStatus({ open, readyCount, threshold, waitlistEmailed, adminUrl }: AdminLaunchStatusProps) {
  return (
    <EmailLayout
      preview={open ? "Booking is open: customers can book and pay" : "Booking is back on the waitlist"}
      heading={open ? "Booking is open" : "Booking is back on the waitlist"}
      badge="ADMIN"
    >
      {open ? (
        <P>
          Enough Linen Concierges are approved with live payouts, so the booking form now takes paid bookings. Everyone on the waitlist
          whose ZIP code we serve is emailed once that pickups have started (a long list finishes within 15 minutes).
        </P>
      ) : (
        <P>
          Fewer Linen Concierges than needed are approved with live payouts, so the booking form shows the waitlist again and takes no
          payment. Orders already paid carry on as usual.
        </P>
      )}
      <Details
        rows={[
          ["Ready Linen Concierges", String(readyCount)],
          ["Needed before bookings open", String(threshold)],
          ...(waitlistEmailed !== null ? [["Waitlist emails sent so far", String(waitlistEmailed)] as [string, string]] : []),
        ]}
      />
      <CTA href={adminUrl}>Open the admin dashboard</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app when booking opens or closes.</Muted>
    </EmailLayout>
  );
}

AdminLaunchStatus.PreviewProps = {
  open: true,
  readyCount: 3,
  threshold: 3,
  waitlistEmailed: 12,
  adminUrl: "https://app.porchpickuplaundry.com/admin",
} satisfies AdminLaunchStatusProps;
