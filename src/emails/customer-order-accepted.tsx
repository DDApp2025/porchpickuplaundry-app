import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerOrderAcceptedProps = {
  firstName: string;
  orderUrl: string;
  runnerFirstName: string;
  pickupDate: string;
  windowLabel: string;
};

export default function CustomerOrderAccepted({ firstName, orderUrl, runnerFirstName, pickupDate, windowLabel }: CustomerOrderAcceptedProps) {
  return (
    <EmailLayout preview={`${runnerFirstName} will pick up your laundry`} heading="Your pickup is confirmed">
      <P>Hi {firstName},</P>
      <P>Good news: {runnerFirstName}, a local Porch Pickup Laundry Runner, accepted your pickup.</P>
      <Details
        rows={[
          ["Pickup day", pickupDate],
          ["Pickup window", windowLabel],
          ["Your Runner", runnerFirstName],
        ]}
      />
      <Callout>
        <P>Please leave your bags on the porch or by the front door before your pickup window starts. Tie them closed and keep delicates in a separate bag.</P>
      </Callout>
      <CTA href={orderUrl}>View your order</CTA>
      <Muted>Plans changed? You can cancel from your order page. A $10 fee applies once a Runner has accepted.</Muted>
    </EmailLayout>
  );
}

CustomerOrderAccepted.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  runnerFirstName: "Jordan",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "AM (8am to 12pm)",
} satisfies CustomerOrderAcceptedProps;
