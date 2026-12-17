import { CTA, Details, EmailLayout, Muted, P } from "./components/layout";

export type RunnerOrderAvailableProps = {
  firstName: string;
  area: string;
  zip: string;
  pickupDate: string;
  windowLabel: string;
  bags: number;
  rush: boolean;
  /** For a Rush order, when it must be back, like "by 8 PM on Fri, Dec 18, 2026". */
  rushReturn?: string | null;
  /** Runner's share of the order total, in percent. */
  runnerPct: number;
  payoutFormatted: string;
  portalUrl: string;
};

export default function RunnerOrderAvailable({ firstName, area, zip, pickupDate, windowLabel, bags, rush, rushReturn, runnerPct, payoutFormatted, portalUrl }: RunnerOrderAvailableProps) {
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
          ["Rush service", rush ? `Yes, same day. Pick up in the morning window and return ${rushReturn ?? "by 8 PM the same day"}.` : "No"],
          ["Your estimated pay", payoutFormatted],
        ]}
      />
      {rush ? <P>Only accept this Rush order if you can return it {rushReturn ?? "by 8 PM the same day"}.</P> : null}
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
  windowLabel: "AM (8am to 12pm)",
  bags: 3,
  rush: true,
  rushReturn: "by 8 PM on Fri, Dec 18, 2026",
  runnerPct: 86,
  payoutFormatted: "$116.81",
  portalUrl: "https://app.porchpickuplaundry.com/runner",
} satisfies RunnerOrderAvailableProps;
