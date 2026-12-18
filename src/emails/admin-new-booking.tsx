import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminNewBookingProps = {
  orderNumber: string;
  customerName: string;
  address: string;
  pickupDate: string;
  windowLabel: string;
  bags: string;
  rush: boolean;
  /** The Rush percent the order was booked at. */
  rushPct?: number;
  totalFormatted: string;
  statusLabel: string;
  adminOrderUrl: string;
};

export default function AdminNewBooking({
  orderNumber,
  customerName,
  address,
  pickupDate,
  windowLabel,
  bags,
  rush,
  rushPct = 100,
  totalFormatted,
  statusLabel,
  adminOrderUrl,
}: AdminNewBookingProps) {
  return (
    <EmailLayout preview={`New booking ${orderNumber}: ${customerName}, ${pickupDate}`} heading="New customer booking" badge="ADMIN">
      <P>A customer booked a pickup.</P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Customer", customerName],
          ["Address", address],
          ["Pickup day", pickupDate],
          ["Window", windowLabel],
          ["Bags", bags],
          ["Rush service", rush ? `Yes (+${rushPct} percent)` : "No"],
          ["Estimated total", totalFormatted],
          ["Status", statusLabel],
        ]}
      />
      <CTA href={adminOrderUrl}>Open the order</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app to every admin email on the Settings page.</Muted>
    </EmailLayout>
  );
}

AdminNewBooking.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  address: "123 Main St, Henderson NV 89052",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  bags: "3 bags",
  rush: true,
  totalFormatted: "$107.94",
  statusLabel: "Pending",
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminNewBookingProps;
