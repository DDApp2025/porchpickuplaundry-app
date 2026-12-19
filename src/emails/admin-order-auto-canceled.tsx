import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminOrderAutoCanceledProps = {
  orderNumber: string;
  customerName: string;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  paidFormatted: string;
  refundedFormatted: string;
  /** True when the refund did not go through in full: refund the rest in the Stripe dashboard. */
  refundShort: boolean;
  adminOrderUrl: string;
};

/** A paid order nobody accepted by 2 hours before its window: canceled and refunded automatically. */
export default function AdminOrderAutoCanceled(p: AdminOrderAutoCanceledProps) {
  return (
    <EmailLayout preview={`Order ${p.orderNumber} canceled: no Linen Concierge accepted it`} heading="Order canceled: no Linen Concierge" badge="ADMIN">
      <P>Nobody accepted this paid order by 2 hours before its pickup window, so the app canceled it and refunded the customer.</P>
      <Details
        rows={[
          ["Order", p.orderNumber],
          ["Customer", p.customerName],
          ["Area", `${p.area} (${p.zip})`],
          ["Pickup day", p.pickupDate],
          ["Window", p.windowLabel],
          ["Paid", p.paidFormatted],
          ["Refunded", p.refundedFormatted],
        ]}
      />
      {p.refundShort ? (
        <P>
          The refund did not go through in full. Refund the rest in the Stripe dashboard. The customer was not told about a refund that
          did not happen.
        </P>
      ) : (
        <P>The customer was emailed that the pickup is canceled and refunded in full.</P>
      )}
      <CTA href={p.adminOrderUrl}>Open the order</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app.</Muted>
    </EmailLayout>
  );
}

AdminOrderAutoCanceled.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  area: "Henderson",
  zip: "89052",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
  paidFormatted: "$35.98",
  refundedFormatted: "$35.98",
  refundShort: false,
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminOrderAutoCanceledProps;
