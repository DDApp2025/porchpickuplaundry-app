import { Details, EmailLayout, Muted, P } from "./components/layout";

export type RunnerWeeklyPayoutSentProps = {
  firstName: string;
  periodLabel: string;
  amountFormatted: string;
  methodLabel: string;
  reference: string;
  orderCount: number;
};

export default function RunnerWeeklyPayoutSent({ firstName, periodLabel, amountFormatted, methodLabel, reference, orderCount }: RunnerWeeklyPayoutSentProps) {
  return (
    <EmailLayout preview={`Your payout of ${amountFormatted} is on its way`} heading="Your weekly payout is sent" badge="RUNNER">
      <P>Hi {firstName},</P>
      <P>We sent your pay for last week. Thank you for the great work.</P>
      <Details
        rows={[
          ["Week", periodLabel],
          ["Orders", String(orderCount)],
          ["Amount", amountFormatted],
          ["Sent by", methodLabel],
          ["Reference", reference || "None"],
        ]}
      />
      <Muted>You can see every order in this payout on the Earnings page of the Runner portal. If something looks off, reply to this email.</Muted>
    </EmailLayout>
  );
}

RunnerWeeklyPayoutSent.PreviewProps = {
  firstName: "Jordan",
  periodLabel: "Sun, Dec 6 to Sat, Dec 12, 2026",
  amountFormatted: "$436.10",
  methodLabel: "Zelle",
  reference: "ZL-88213",
  orderCount: 5,
} satisfies RunnerWeeklyPayoutSentProps;
