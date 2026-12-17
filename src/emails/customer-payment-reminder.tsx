import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerPaymentReminderProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  totalFormatted: string;
  daysOutstanding: number;
};

export default function CustomerPaymentReminder({ firstName, orderUrl, payUrl, invoiceNumber, totalFormatted, daysOutstanding }: CustomerPaymentReminderProps) {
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
        <P>Press the button below to pay securely by card or bank account. Payments are processed by Stripe.</P>
      </Callout>
      <CTA href={payUrl}>Pay {totalFormatted}</CTA>
      <P>
        Order details: <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>Questions about this invoice? Reply to this email.</Muted>
    </EmailLayout>
  );
}

CustomerPaymentReminder.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  totalFormatted: "$105.00",
  daysOutstanding: 5,
} satisfies CustomerPaymentReminderProps;
