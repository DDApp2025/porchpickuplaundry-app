import { Column, Row, Section, Text } from "@react-email/components";
import { CTA, Callout, EmailLayout, Muted, P, brand } from "./components/layout";

export type CustomerOrderDeliveredInvoiceProps = {
  firstName: string;
  orderUrl: string;
  invoiceNumber: string;
  lines: { label: string; amount: string }[];
  totalFormatted: string;
  zelle: string;
  venmo: string;
};

export default function CustomerOrderDeliveredInvoice({
  firstName,
  orderUrl,
  invoiceNumber,
  lines,
  totalFormatted,
  zelle,
  venmo,
}: CustomerOrderDeliveredInvoiceProps) {
  return (
    <EmailLayout preview={`Delivered. Invoice ${invoiceNumber}: ${totalFormatted}`} heading="Your laundry is delivered">
      <P>Hi {firstName},</P>
      <P>Your clean, folded laundry is at your door. Thank you for choosing Porch Pickup Laundry. Here is your invoice.</P>
      <Section style={{ backgroundColor: brand.cream2, borderRadius: 8, padding: "12px 16px", margin: "0 0 16px" }}>
        <Text style={{ margin: "0 0 8px", fontSize: 13, color: brand.muted }}>Invoice {invoiceNumber}</Text>
        {lines.map((line) => (
          <Row key={line.label}>
            <Column style={{ fontSize: 14, lineHeight: "22px", color: brand.text }}>{line.label}</Column>
            <Column align="right" style={{ fontSize: 14, lineHeight: "22px", color: brand.text }}>
              {line.amount}
            </Column>
          </Row>
        ))}
        <Row style={{ borderTop: `1px solid ${brand.stone}` }}>
          <Column style={{ paddingTop: 8, fontSize: 16, fontWeight: 600, color: brand.navy }}>Total due</Column>
          <Column align="right" style={{ paddingTop: 8, fontSize: 16, fontWeight: 600, color: brand.navy }}>
            {totalFormatted}
          </Column>
        </Row>
      </Section>
      <Callout>
        <P>
          <strong>How to pay:</strong> send {totalFormatted} by Zelle to {zelle} or by Venmo to {venmo}. Please put {invoiceNumber} in the payment note.
        </P>
        <P>Pay Porch Pickup Laundry directly. Please do not pay your Runner, we pay them for you.</P>
      </Callout>
      <CTA href={orderUrl}>View your order</CTA>
      <Muted>Something not right with your laundry? Reply within 48 hours and we will make it right.</Muted>
    </EmailLayout>
  );
}

CustomerOrderDeliveredInvoice.PreviewProps = {
  firstName: "Alex",
  orderUrl: "https://app.porchpickuplaundry.com/order/example",
  invoiceNumber: "PPL-A1B2C3D4",
  lines: [{ label: "3 bags at $35.00", amount: "$105.00" }],
  totalFormatted: "$105.00",
  zelle: "payments@porchpickuplaundry.com",
  venmo: "@PorchPickupLaundry",
} satisfies CustomerOrderDeliveredInvoiceProps;
