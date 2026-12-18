import { Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminOutOfAreaProps = {
  customerName: string;
  email: string | null;
  phone: string;
  street: string;
  city: string;
  zip: string;
  pickupDate: string;
};

/**
 * Someone tried to book a pickup at a ZIP code outside the service area. Nothing was charged and no order was
 * created (they were offered the waitlist); this tells the admins where demand is.
 */
export default function AdminOutOfArea({ customerName, email, phone, street, city, zip, pickupDate }: AdminOutOfAreaProps) {
  return (
    <EmailLayout preview={`Booking attempt outside the service area: ZIP ${zip}`} heading="Booking attempt outside the service area" badge="ADMIN">
      <P>
        Someone tried to book a pickup at a ZIP code that is not in the service area list. No order was created and nothing was charged. They
        were told we do not serve their area yet and offered the waitlist.
      </P>
      <Details
        rows={[
          ["Name", customerName],
          ["ZIP", zip],
          ["Email", email ?? "Not given"],
          ["Phone", phone],
          ["Address", `${street}, ${city} ${zip}`],
          ["Pickup day asked for", pickupDate],
        ]}
      />
      <P>If you want to serve this ZIP, add it on the Settings page.</P>
      <Muted>Sent automatically by the Porch Pickup Laundry app.</Muted>
    </EmailLayout>
  );
}

AdminOutOfArea.PreviewProps = {
  customerName: "Alex Customer",
  email: "alex@example.com",
  phone: "(702) 555-0142",
  street: "500 Remote Rd",
  city: "Pahrump",
  zip: "89048",
  pickupDate: "Fri, Dec 18, 2026",
} satisfies AdminOutOfAreaProps;
