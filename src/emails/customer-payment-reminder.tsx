import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerPaymentReminderProps = {
  firstName: string;
  orderUrl: string;
  invoiceNumber: string;
  totalFormatted: string;
  daysOutstanding: number;
  zelle: string;
  venmo: string;
};

export default function CustomerPaymentReminder({
  firstName,
  orderUrl,
  invoiceNumber,
  totalFormatted,
  daysOutstanding,
  zelle,
  venmo,
}: CustomerPaymentReminderProps) {
  return (
    <EmailLayout preview={`Friendly reminder: invoice ${invoiceNumber}`} heading="A friendly payment reminder">
      <P>Hi {firstName},</P>
      <P>
        We have not received payment for your laundry invoice yet. It was sent {daysOutstanding} day{daysOutstanding === 1 ? "" : "s"} ago. If you
        already paid, thank you, and please ignore this email.
      </P>
      <Details
        rows={[
          ["Invoice", invoiceNumber],
          ["Amount due", totalFormatted],
        ]}
      />
      <Callout>
        <P>
          Pay by Zelle to {zelle} or by Venmo to {venmo}. Please put {invoiceNumber} in the payment note so we can match it.
        </P>
      </Callout>
      <CTA href={orderUrl}>View your order</CTA>
      <Muted>Questions about this invoice? Reply to this email.</Muted>
    </EmailLayout>
  );
}

CustomerPaymentReminder.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  invoiceNumber: "PPL-A1B2C3D4",
  totalFormatted: "$105.00",
  daysOutstanding: 5,
  zelle: "payments@porchpickuplaundry.com",
  venmo: "@PorchPickupLaundry",
} satisfies CustomerPaymentReminderProps;
