import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type RunnerOrderAvailableProps = {
  firstName: string;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  bags: number;
  payoutFormatted: string;
  portalUrl: string;
};

export default function RunnerOrderAvailable({ firstName, area, zip, pickupDate, windowLabel, bags, payoutFormatted, portalUrl }: RunnerOrderAvailableProps) {
  return (
    <EmailLayout preview={`New pickup in ${area}: ${payoutFormatted}`} heading="A new pickup is available" badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>A new pickup just came in near you.</P>
      <Details
        rows={[
          ["Area", `${area} (${zip})`],
          ["Pickup day", pickupDate],
          ["Window", windowLabel],
          ["Bags (estimated)", String(bags)],
          ["Your estimated pay", payoutFormatted],
        ]}
      />
      <P>The first Runner to accept gets the order, so open the portal if you want it.</P>
      <CTA href={portalUrl}>See available orders</CTA>
      <Muted>Your pay is 89 percent of the order total and is final once the bags are counted at pickup.</Muted>
    </EmailLayout>
  );
}

RunnerOrderAvailable.PreviewProps = {
  firstName: "Jordan",
  area: "Henderson",
  zip: "89052",
  pickupDate: "Fri, Dec 18, 2026",
  windowLabel: "PM (12pm to 8pm)",
  bags: 3,
  payoutFormatted: "$93.45",
  portalUrl: "https://app.porchpickuplaundry.com/runner",
} satisfies RunnerOrderAvailableProps;
