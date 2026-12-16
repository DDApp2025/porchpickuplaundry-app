import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderPickedUpProps = {
  firstName: string;
  orderUrl: string;
  runnerFirstName: string;
  bags: number;
  totalFormatted: string;
};

export default function CustomerOrderPickedUp({ firstName, orderUrl, runnerFirstName, bags, totalFormatted }: CustomerOrderPickedUpProps) {
  return (
    <EmailLayout preview="Your laundry is picked up" heading="We have your laundry">
      <P>Hi {firstName},</P>
      <P>{runnerFirstName} picked up your laundry and will wash and fold it with fragrance-free detergent.</P>
      <Details
        rows={[
          ["Bags picked up", String(bags)],
          ["Estimated total", totalFormatted],
        ]}
      />
      <P>We will email you again when your laundry is on its way back. You pay after delivery, not now.</P>
      <CTA href={orderUrl}>View your order</CTA>
      <Muted>If the bag count looks wrong, reply to this email and we will sort it out.</Muted>
    </EmailLayout>
  );
}

CustomerOrderPickedUp.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  runnerFirstName: "Jordan",
  bags: 3,
  totalFormatted: "$105.00",
} satisfies CustomerOrderPickedUpProps;
