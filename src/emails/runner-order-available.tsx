import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type RunnerOrderAvailableProps = {
  firstName: string;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  bags: number;
  rush: boolean;
  /** Runner's share of the order total, in percent. */
  runnerPct: number;
  payoutFormatted: string;
  portalUrl: string;
};

export default function RunnerOrderAvailable({ firstName, area, zip, pickupDate, windowLabel, bags, rush, runnerPct, payoutFormatted, portalUrl }: RunnerOrderAvailableProps) {
  return (
    <EmailLayout preview={`New ${rush ? "RUSH " : ""}pickup in ${area}: ${payoutFormatted}`} heading={rush ? "A new Rush pickup is available" : "A new pickup is available"} badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>A new pickup just came in near you.</P>
      <Details
        rows={[
          ["Area", `${area} (${zip})`],
          ["Pickup day", pickupDate],
          ["Window", windowLabel],
          ["Bags (estimated)", String(bags)],
          ["Rush service", rush ? "Yes, the customer paid 25 percent extra for priority" : "No"],
          ["Your estimated pay", payoutFormatted],
        ]}
      />
      <P>The first Runner to accept gets the order, so open the portal if you want it.</P>
      <CTA href={portalUrl}>See available orders</CTA>
      <Muted>
        Your pay is {runnerPct} percent of the order total{rush ? ", including the rush fee" : ""}. It is final once the bags are counted at pickup, and goes up if
        you add specialty items (comforters, dog beds, large blankets) at pickup.
      </Muted>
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
  rush: true,
  runnerPct: 89,
  payoutFormatted: "$116.81",
  portalUrl: "https://app.porchpickuplaundry.com/runner",
} satisfies RunnerOrderAvailableProps;
