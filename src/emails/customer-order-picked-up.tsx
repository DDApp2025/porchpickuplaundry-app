import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderPickedUpProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  runnerFirstName: string;
  bags: number;
  /** Invoice line items (bags, delivery fee, specialty items, rush). */
  lines: { label: string; amount: string }[];
  totalFormatted: string;
  /** For a Rush order, when it comes back, like "today by 8 PM". */
  rushReturn?: string | null;
};

export default function CustomerOrderPickedUp({ firstName, orderUrl, payUrl, invoiceNumber, runnerFirstName, bags, lines, totalFormatted, rushReturn }: CustomerOrderPickedUpProps) {
  return (
    <EmailLayout preview={`Your laundry is picked up. Total ${totalFormatted}`} heading="We have your laundry">
      <P>Hi {firstName},</P>
      <P>{runnerFirstName} picked up your laundry and will wash and fold it with fragrance-free detergent.</P>
      <Details
        rows={[
          ["Bags picked up", String(bags)],
          ["Invoice", invoiceNumber],
          ...lines.map((l) => [l.label, l.amount] as [string, string]),
          ["Total", totalFormatted],
          ...(rushReturn ? [["Estimated return", rushReturn] as [string, string]] : []),
        ]}
      />
      <P>Your total is final now that the bags are counted. You can pay securely by card or bank account with Stripe using the button below, any time before or after delivery.</P>
      <CTA href={payUrl}>Pay {totalFormatted}</CTA>
      <P>{rushReturn ? `This is a Rush order, so it comes back ${rushReturn}. ` : ""}We will email you again when your laundry is on its way back.</P>
      <Muted>
        Payments are processed by Stripe. Please pay Porch Pickup Laundry through this link, not your Runner. If the bag count looks wrong, reply to
        this email before paying and we will sort it out. Order details: {orderUrl}
      </Muted>
    </EmailLayout>
  );
}

CustomerOrderPickedUp.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  runnerFirstName: "Jordan",
  bags: 3,
  lines: [
    { label: "3 bags at $35.00", amount: "$105.00" },
    { label: "1 Comforter at $30.00", amount: "$30.00" },
  ],
  totalFormatted: "$135.00",
} satisfies CustomerOrderPickedUpProps;
