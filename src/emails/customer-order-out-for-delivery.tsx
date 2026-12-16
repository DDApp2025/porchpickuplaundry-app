import { CTA, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderOutForDeliveryProps = {
  firstName: string;
  orderUrl: string;
  runnerFirstName: string;
};

export default function CustomerOrderOutForDelivery({ firstName, orderUrl, runnerFirstName }: CustomerOrderOutForDeliveryProps) {
  return (
    <EmailLayout preview="Your clean laundry is on its way" heading="Your laundry is on its way back">
      <P>Hi {firstName},</P>
      <P>{runnerFirstName} is bringing your clean, folded laundry back now. We will leave it on your porch or by your front door.</P>
      <CTA href={orderUrl}>View your order</CTA>
      <Muted>You will get an invoice by email once it is delivered.</Muted>
    </EmailLayout>
  );
}

CustomerOrderOutForDelivery.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  runnerFirstName: "Jordan",
} satisfies CustomerOrderOutForDeliveryProps;
