import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerBankPaymentFailedProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  totalFormatted: string;
};

/** Sent when a US bank account (ACH) payment made through Stripe Checkout fails to clear. */
export default function CustomerBankPaymentFailed({ firstName, orderUrl, payUrl, invoiceNumber, totalFormatted }: CustomerBankPaymentFailedProps) {
  return (
    <EmailLayout preview={`Your bank payment for invoice ${invoiceNumber} did not go through`} heading="Your bank payment did not go through">
      <P>Hi {firstName},</P>
      <P>
        Your bank let us know that the payment from your bank account for this invoice did not go through, so the invoice is still open. Nothing
        was taken from your account. This can happen if the account details were wrong or the balance was too low.
      </P>
      <Details
        rows={[
          ["Invoice", invoiceNumber],
          ["Amount due", totalFormatted],
        ]}
      />
      <Callout>
        <P>Press the button below to pay again by card or bank account. Payments are processed by Stripe.</P>
      </Callout>
      <CTA href={payUrl}>Pay {totalFormatted}</CTA>
      <P>
        Order details: <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>Questions about this invoice? Reply to this email.</Muted>
    </EmailLayout>
  );
}

CustomerBankPaymentFailed.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-1A2B3C4D",
  totalFormatted: "$70.00",
} satisfies CustomerBankPaymentFailedProps;
