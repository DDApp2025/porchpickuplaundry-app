import { CTA, Callout, Details, EmailLayout, Muted, P } from "./components/layout";

export type CustomerLateFeeProps = {
  firstName: string;
  orderUrl: string;
  payUrl: string;
  invoiceNumber: string;
  /** "late_cancel": the customer canceled after a Runner accepted. "no_show": the Runner found no laundry out. */
  kind: "late_cancel" | "no_show";
  feeFormatted: string;
};

export default function CustomerLateFee({ firstName, orderUrl, payUrl, invoiceNumber, kind, feeFormatted }: CustomerLateFeeProps) {
  const lateCancel = kind === "late_cancel";
  return (
    <EmailLayout
      preview={`${lateCancel ? "Late cancel" : "Missed pickup"} fee: ${feeFormatted}`}
      heading={lateCancel ? "Your pickup is canceled" : "We missed your pickup"}
    >
      <P>Hi {firstName},</P>
      <P>
        {lateCancel
          ? "Your pickup is canceled. A Runner had already accepted it and set time aside, so a late cancel fee applies."
          : "Your Runner came for your pickup but could not find your laundry or reach you, so the order is closed with a missed pickup fee."}
      </P>
      <Details
        rows={[
          ["Invoice", invoiceNumber],
          [lateCancel ? "Late cancel fee" : "Missed pickup fee", feeFormatted],
        ]}
      />
      <Callout>
        <P>Most of this fee goes to your Runner for their time. Press the button below to pay securely by card or bank account. Payments are processed by Stripe.</P>
      </Callout>
      <CTA href={payUrl}>Pay {feeFormatted}</CTA>
      <P>
        Order details: <a href={orderUrl}>{orderUrl}</a>
      </P>
      <Muted>Think this is a mistake? Reply to this email and we will look into it.</Muted>
    </EmailLayout>
  );
}

CustomerLateFee.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  payUrl: "https://app.porchpickuplaundry.com/order/example/pay",
  invoiceNumber: "PPL-A1B2C3D4",
  kind: "late_cancel",
  feeFormatted: "$10.00",
} satisfies CustomerLateFeeProps;
