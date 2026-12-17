import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminRushLateProps = {
  orderNumber: string;
  customerName: string;
  customerContact: string;
  area: string;
  zip: string;
  pickupDate: string;
  statusLabel: string;
  runnerName: string;
  adminOrderUrl: string;
};

export default function AdminRushLate({ orderNumber, customerName, customerContact, area, zip, pickupDate, statusLabel, runnerName, adminOrderUrl }: AdminRushLateProps) {
  return (
    <EmailLayout preview={`Rush order ${orderNumber} is late: not delivered by 8 PM`} heading="A Rush order is late" badge="ADMIN">
      <P>This Rush order was due back by 8 PM on its pickup day and is not marked delivered.</P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Customer", `${customerName} (${customerContact})`],
          ["Area", `${area} (${zip})`],
          ["Pickup day", pickupDate],
          ["Status", statusLabel],
          ["Linen Concierge", runnerName],
        ]}
      />
      <P>Check with the Linen Concierge, and let the customer know when to expect the laundry.</P>
      <CTA href={adminOrderUrl}>Open the order</CTA>
      <Muted>Sent once per order to every admin email on the Settings page.</Muted>
    </EmailLayout>
  );
}

AdminRushLate.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  customerContact: "alex@example.com",
  area: "Henderson",
  zip: "89052",
  pickupDate: "Fri, Dec 18, 2026",
  statusLabel: "Washing",
  runnerName: "Jordan Linen Concierge",
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminRushLateProps;
