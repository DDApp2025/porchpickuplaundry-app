import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminOrderUnacceptedProps = {
  orderNumber: string;
  customerName: string;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  rush: boolean;
  openSince: string;
  /** When the order is canceled and refunded in full if still nobody accepts it (2 hours before the window). */
  cancelAt: string;
  adminOrderUrl: string;
};

/** A paid order no Linen Concierge has accepted: 12 hours open, or 6 PM the evening before pickup, whichever came first. */
export default function AdminOrderUnaccepted({
  orderNumber,
  customerName,
  area,
  zip,
  pickupDate,
  windowLabel,
  rush,
  openSince,
  cancelAt,
  adminOrderUrl,
}: AdminOrderUnacceptedProps) {
  return (
    <EmailLayout preview={`No Linen Concierge has accepted order ${orderNumber} yet`} heading="No Linen Concierge has accepted this order" badge="ADMIN">
      <P>This paid order is still open to Linen Concierges and nobody has accepted it yet.</P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Customer", customerName],
          ["Area", `${area} (${zip})`],
          ["Pickup day", pickupDate],
          ["Window", windowLabel],
          ["Rush service", rush ? "Yes" : "No"],
          ["Open to Linen Concierges since", openSince],
          ["Canceled and refunded automatically at", cancelAt],
        ]}
      />
      <P>
        If nobody accepts it by {cancelAt} (2 hours before the pickup window), the app cancels it, refunds the customer in full and
        emails them. You can assign it to a Linen Concierge on the order page, or contact the customer.
      </P>
      <CTA href={adminOrderUrl}>Open the order</CTA>
      <Muted>
        Sent once per order (again only if it is released back to Linen Concierges later), 12 hours after it opened or at 6 PM the
        evening before pickup, whichever comes first, to every admin email on the Settings page.
      </Muted>
    </EmailLayout>
  );
}

AdminOrderUnaccepted.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  area: "Henderson",
  zip: "89052",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  rush: false,
  openSince: "Dec 17, 9:05 AM",
  cancelAt: "Dec 18, 6:00 AM",
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminOrderUnacceptedProps;
