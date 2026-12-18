import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type AdminTipAfterRefundProps = {
  orderNumber: string;
  customerName: string;
  tipFormatted: string;
  /** True when the tip was already sent (or is being sent) to the Linen Concierge's Stripe account. */
  tipSent: boolean;
  /** order_refunded: the order was refunded in full after a tip. tip_refunded: the tip's own charge was refunded after it was sent. */
  reason?: "order_refunded" | "tip_refunded";
  adminOrderUrl: string;
};

/** A refund after a tip. The tip is never pulled back from the Linen Concierge automatically. */
export default function AdminTipAfterRefund({ orderNumber, customerName, tipFormatted, tipSent, reason = "order_refunded", adminOrderUrl }: AdminTipAfterRefundProps) {
  const tipRefunded = reason === "tip_refunded";
  return (
    <EmailLayout
      preview={tipRefunded ? `Order ${orderNumber}: the ${tipFormatted} tip was refunded after it was sent` : `Order ${orderNumber} refunded in full after a ${tipFormatted} tip`}
      heading={tipRefunded ? "Tip refunded after it was sent" : "Refunded in full after a tip"}
      badge="ADMIN"
    >
      {tipRefunded ? (
        <P>
          The {tipFormatted} tip on order {orderNumber} was refunded to the customer in the Stripe dashboard, but it had already been sent to the Linen Concierge. The
          platform has now paid the tip twice. The tip was not pulled back from the Linen Concierge. Decide whether to reverse the tip transfer in the Stripe dashboard.
        </P>
      ) : (
        <P>
          Order {orderNumber} was refunded in full after the customer tipped {tipFormatted}. The tip was not pulled back: it {tipSent ? "was already sent to" : "is still owed to"}{" "}
          the Linen Concierge. Decide whether to keep it there or reverse it in the Stripe dashboard.
        </P>
      )}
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
  reason: "order_refunded",
  adminOrderUrl: "https://app.porchpickuplaundry.com/admin/orders/example",
} satisfies AdminTipAfterRefundProps;
