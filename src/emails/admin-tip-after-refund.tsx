import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminTipAfterRefundProps = {
  orderNumber: string;
  customerName: string;
  tipFormatted: string;
  /** True when the tip was already sent to the Linen Concierge's Stripe account. */
  tipSent: boolean;
  adminOrderUrl: string;
};

/** An order was refunded in full after the customer tipped. The tip is never pulled back automatically. */
export default function AdminTipAfterRefund({ orderNumber, customerName, tipFormatted, tipSent, adminOrderUrl }: AdminTipAfterRefundProps) {
  return (
    <EmailLayout preview={`Order ${orderNumber} refunded in full after a ${tipFormatted} tip`} heading="Refunded in full after a tip" badge="ADMIN">
      <P>
        Order {orderNumber} was refunded in full after the customer tipped {tipFormatted}. The tip was not pulled back: it {tipSent ? "was already sent to" : "is still owed to"} the
        Linen Concierge. Decide whether to keep it there or reverse it in the Stripe dashboard.
      </P>
      <Details
        rows={[
          ["Order", orderNumber],
          ["Customer", customerName],
          ["Tip", tipFormatted],
          ["Tip sent to the Linen Concierge", tipSent ? "Yes" : "Not yet"],
        ]}
      />
      <CTA href={adminOrderUrl}>Open the order</CTA>
      <Muted>Sent automatically by the Porch Pickup Laundry app.</Muted>
    </EmailLayout>
  );
}

AdminTipAfterRefund.PreviewProps = {
  orderNumber: "A1B2C3D4",
  customerName: "Alex Customer",
  tipFormatted: "$5.00",
  tipSent: true,
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminTipAfterRefundProps;
