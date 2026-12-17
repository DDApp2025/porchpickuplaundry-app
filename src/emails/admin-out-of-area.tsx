import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminOutOfAreaProps = {
  orderNumber: string;
  customerName: string;
  street: string;
  city: string;
  zip: string;
  pickupDate: string;
  adminOrderUrl: string;
};

export default function AdminOutOfArea({ orderNumber, customerName, street, city, zip, pickupDate, adminOrderUrl }: AdminOutOfAreaProps) {
  return (
    <EmailLayout preview={`Booking outside the service area: ZIP ${zip}`} heading="Booking outside the service area" badge="ADMIN">
      <P>A customer booked a pickup at a ZIP code that is not in the service area list. Linen Concierges cannot see this order until you act on it.</P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Customer", customerName],
          ["Address", `${street}, ${city} ${zip}`],
          ["Pickup day", pickupDate],
        ]}
      />
      <P>Either add the ZIP code on the Settings page and release the order, or contact the customer and cancel it.</P>
      <CTA href={adminOrderUrl}>Open the order</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app.</Muted>
    </EmailLayout>
  );
}

AdminOutOfArea.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  street: "500 Remote Rd",
  city: "Pahrump",
  zip: "89048",
  pickupDate: "Fri, Dec 18, 2026",
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminOutOfAreaProps;
