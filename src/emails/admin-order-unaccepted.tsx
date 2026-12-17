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
  hours: number;
  adminOrderUrl: string;
};

export default function AdminOrderUnaccepted({
  orderNumber,
  customerName,
  area,
  zip,
  pickupDate,
  windowLabel,
  rush,
  openSince,
  hours,
  adminOrderUrl,
}: AdminOrderUnacceptedProps) {
  return (
    <EmailLayout preview={`No Linen Concierge has accepted order ${orderNumber} in ${hours} hours`} heading="No Linen Concierge has accepted this order" badge="ADMIN">
      <P>This order has been open to Linen Concierges for {hours} hours and no Linen Concierge has accepted it yet.</P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Customer", customerName],
          ["Area", `${area} (${zip})`],
          ["Pickup day", pickupDate],
          ["Window", windowLabel],
          ["Rush service", rush ? "Yes" : "No"],
          ["Open to Linen Concierges since", openSince],
        ]}
      />
      <P>You can assign it to a Linen Concierge on the order page, or contact the customer.</P>
      <CTA href={adminOrderUrl}>Open the order</CTA>
      <Muted>Sent once per order (again only if it is released back to Linen Concierges later) to every admin email on the Settings page.</Muted>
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
  openSince: "Thu, Dec 17, 2026, 9:05 AM",
  hours: 2,
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminOrderUnacceptedProps;
