import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminOrderReleasedProps = {
  orderNumber: string;
  customerName: string;
  concierge: string;
  reason: string | null;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  /** How many other Linen Concierges were emailed that it is available again. */
  notified: number;
  /** When it is canceled and refunded in full if nobody accepts it (2 hours before the window). */
  cancelAt: string;
  adminOrderUrl: string;
};

/** A Linen Concierge gave an accepted order back: it is on the Available list again. */
export default function AdminOrderReleased(p: AdminOrderReleasedProps) {
  return (
    <EmailLayout preview={`${p.concierge} gave back order ${p.orderNumber}`} heading="A Linen Concierge gave an order back" badge="ADMIN">
      <P>
        {p.concierge} gave this order back before pickup. It is on the Available list again and {p.notified} other Linen Concierge
        {p.notified === 1 ? " was" : "s were"} emailed.
      </P>
      <Details
        rows={[
          ["Order", p.orderNumber],
          ["Customer", p.customerName],
          ["Given back by", p.concierge],
          ["Reason", p.reason || "(none given)"],
          ["Area", `${p.area} (${p.zip})`],
          ["Pickup day", p.pickupDate],
          ["Window", p.windowLabel],
          ["Canceled and refunded automatically at", p.cancelAt],
        ]}
      />
      <P>
        You are emailed again if nobody accepts it within 12 hours or by 6 PM the evening before pickup. If nobody accepts it by{" "}
        {p.cancelAt}, the app cancels it and refunds the customer in full.
      </P>
      <CTA href={p.adminOrderUrl}>Open the order</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app.</Muted>
    </EmailLayout>
  );
}

AdminOrderReleased.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  concierge: "Jordan Concierge",
  reason: "Car trouble",
  area: "Henderson",
  zip: "89052",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  notified: 4,
  cancelAt: "Dec 18, 6:00 AM",
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminOrderReleasedProps;
